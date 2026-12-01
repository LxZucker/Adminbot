/**
 * Lógica do modo AUTO do bot admin ZuckerBots.
 * /autoon e /autooff controlam o atendimento automático no PV.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as adminApi from "./adminApi.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STATE_PATH = path.resolve(
  __dirname,
  "../../../database/dono/adminAutoState.json"
);
const COOLDOWNS_PATH = path.resolve(
  __dirname,
  "../../../database/dono/adminAutoCooldowns.json"
);
const PENDING_PAYMENTS_PATH = path.resolve(
  __dirname,
  "../../../database/dono/adminPendingPayments.json"
);

const WELCOME_COOLDOWN_MS = 2 * 60 * 60 * 1000; // 2 horas
const COMMAND_COOLDOWN_MS = 2000; // 2 segundos entre comandos
const PIX_KEY = "13998070090";
const SITE_URL = "https://zucker-bots.vercel.app";
const PRICE_7_DAYS = 13;
const PRICE_30_DAYS = 30;

function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJson(filePath, fallback = {}) {
  try {
    ensureDir(filePath);
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  ensureDir(filePath);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

export function isAutoOn() {
  const state = readJson(STATE_PATH, { enabled: false });
  return Boolean(state.enabled);
}

export function setAutoOn(enabled) {
  writeJson(STATE_PATH, {
    enabled: Boolean(enabled),
    updatedAt: new Date().toISOString()
  });
}

function getCooldown(phone) {
  const all = readJson(COOLDOWNS_PATH, {});
  return Number(all[phone] || 0);
}

function setCooldown(phone, ts = Date.now()) {
  const all = readJson(COOLDOWNS_PATH, {});
  all[phone] = ts;
  // Limpa entradas antigas (> 48h)
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  for (const k of Object.keys(all)) {
    if (all[k] < cutoff) delete all[k];
  }
  writeJson(COOLDOWNS_PATH, all);
}

function getCommandCooldown(phone) {
  const all = readJson(COOLDOWNS_PATH, {});
  return Number(all[`cmd_${phone}`] || 0);
}

function setCommandCooldown(phone) {
  const all = readJson(COOLDOWNS_PATH, {});
  all[`cmd_${phone}`] = Date.now();
  writeJson(COOLDOWNS_PATH, all);
}

function canSendWelcome(phone) {
  const last = getCooldown(phone);
  return Date.now() - last >= WELCOME_COOLDOWN_MS;
}

function canRunCommand(phone) {
  const last = getCommandCooldown(phone);
  return Date.now() - last >= COMMAND_COOLDOWN_MS;
}

function digitsOnly(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  // Pega a parte antes do @ e antes de : (device)
  const user = raw.includes("@") ? raw.split("@")[0] : raw;
  return user.split(":")[0].replace(/\D/g, "");
}

/**
 * Extrai o número REAL do WhatsApp da mensagem.
 * Com o sistema de LID, o remoteJid pode ser um ID interno (ex: 9067...),
 * enquanto o telefone vem em remoteJidAlt / senderPn / participantPn.
 */
function extractPhoneFromMessage(from, info = null) {
  const candidates = [
    info?.key?.remoteJidAlt,
    info?.key?.senderPn,
    info?.key?.participantPn,
    info?.key?.participantAlt,
    info?.senderPn,
    info?.participantAlt,
    info?.participant,
    info?.key?.participant,
    info?.key?.remoteJid,
    from
  ];

  const numbers = [];
  for (const c of candidates) {
    if (c == null) continue;
    const s = String(c);
    // Ignora LID puro — não é telefone
    if (/@lid$/i.test(s)) continue;
    const d = digitsOnly(s);
    if (d.length >= 10 && d.length <= 15) numbers.push(d);
  }

  if (!numbers.length) {
    // Último recurso: dígitos do from mesmo (pode ser LID, mas é o que temos)
    const fallback = digitsOnly(from);
    return fallback.length >= 10 ? fallback : "";
  }

  // Prefere número que já tem DDI 55 (Brasil)
  const with55 = numbers.find((n) => n.startsWith("55") && (n.length === 12 || n.length === 13));
  if (with55) return with55;

  // Prefere 10/11 dígitos (DDD + número BR sem DDI)
  const localBr = numbers.find((n) => n.length === 10 || n.length === 11);
  if (localBr) return localBr;

  // Prefere @s.whatsapp.net implícito (já filtramos @lid)
  return numbers[0];
}

function normalizePhone(jidOrNumber) {
  let d = digitsOnly(jidOrNumber);
  if (d.length > 15) d = d.slice(0, 15);
  return d;
}

/** Número completo pra exibir/link (sempre com DDI 55 quando for BR). */
function phoneForLink(phoneDigits) {
  let d = String(phoneDigits || "").replace(/\D/g, "");
  if (!d) return "";

  // Já tem 55
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return d;

  // DDD + número (10 ou 11) → coloca 55
  if (d.length === 10 || d.length === 11) return "55" + d;

  // 12/13 dígitos sem 55: pode ser lixo/LID — não inventa 55
  // mas se começar com 55 truncado ok
  if (d.startsWith("55")) return d;

  // Se tiver 12-13 e parecer BR (terceiro dígito de DDD válido), ainda assim
  // só adiciona 55 se for claramente local (não é o caso aqui)
  return d;
}

function waMeLink(phoneDigits) {
  const d = phoneForLink(phoneDigits);
  // Só gera link se parecer telefone de verdade (com DDI)
  if (!d || d.length < 12) return d ? `https://wa.me/${d}` : "";
  return `https://wa.me/${d}`;
}

function getDisplayName(info, socket) {
  try {
    const pushName = info.pushName || info.notify || "";
    if (pushName) return pushName;
  } catch {}
  return "amigo(a)";
}

/**
 * Processa mensagens privadas quando o auto está ligado.
 * Retorna true se a mensagem foi tratada (não deve seguir o fluxo normal de comandos do painel).
 */
export async function processAdminAutoPV(socket, info, from, text, panel) {
  if (!isAutoOn()) return false;
  if (info.key.fromMe) return false;
  if (from.endsWith("@g.us")) return false;

  // Usa o telefone real (não o LID interno do WhatsApp)
  const phone = extractPhoneFromMessage(from, info);
  if (!phone || phone.length < 10) return false;

  const body = String(text || "").trim();
  const lower = body.toLowerCase();
  const prefix = String(panel?.commandPrefix || "#").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Aceita tanto o prefixo do site quanto / direto nos comandos especiais
  const isSpecialCommand =
    /^(?:\/|\#)?(renovar|suporte|participar|admin|suspender|banir|clientes|desvincular|validade|autoon|autooff)\b/i.test(
      lower
    );

  // Cooldown de comando
  if (isSpecialCommand && !canRunCommand(phone)) {
    return true; // ignora spam
  }
  if (isSpecialCommand) setCommandCooldown(phone);

  // === COMANDOS DO DONO (sempre, mesmo com auto off em teoria, mas aqui só quando auto on ou explicitamente) ===
  // Na verdade os comandos admin devem funcionar sempre para o dono; o index.js chama separado.

  // Verifica se é cliente
  let clientAccounts = [];
  try {
    clientAccounts = await adminApi.findAccountsByOwnerNumber(phone);
  } catch (err) {
    console.error("[AdminAuto] Erro ao consultar contas:", err.message);
    // Continua como não-cliente se a API falhar
  }

  const isClient = clientAccounts.length > 0;
  const displayName = getDisplayName(info, socket);

  // --- Comandos especiais ---

  // /Participar (não-cliente)
  if (/^(?:\/|\#)?participar(?:\s|$)/i.test(body)) {
    await socket.sendMessage(from, {
      text:
        `Para participar do projeto *ZuckerBots* acesse:\n\n` +
        `${SITE_URL}\n\n` +
        `Cadastre uma conta e aguarde a ativação. Assim que você se cadastrar eu recebo o aviso e finalizo o processo.`
    });

    // Notifica o dono
    try {
      const ownerJid = panel.ownerNumber
        ? `${String(panel.ownerNumber).replace(/\D/g, "")}@s.whatsapp.net`
        : null;
      if (ownerJid) {
        const link = waMeLink(phone);
        await socket.sendMessage(ownerJid, {
          text:
            `*Possível novo cliente*\n` +
            `Nome: ${displayName}\n` +
            `Número: ${phoneForLink(phone)}\n` +
            (link ? `Chat: ${link}\n` : "") +
            `Horário: ${new Date().toLocaleString("pt-BR")}`
        });
      }
    } catch (e) {
      console.error("[AdminAuto] Falha ao notificar dono:", e.message);
    }
    return true;
  }

  // /Suporte
  if (/^(?:\/|\#)?suporte(?:\s|$)/i.test(body)) {
    const msg = body.replace(/^(?:\/|\#)?suporte\s*/i, "").trim() || "(sem mensagem)";
    try {
      const ownerJid = panel.ownerNumber
        ? `${String(panel.ownerNumber).replace(/\D/g, "")}@s.whatsapp.net`
        : null;
      if (ownerJid) {
        const link = waMeLink(phone);
        const contas =
          isClient && clientAccounts.length
            ? clientAccounts
                .map((a) => a.account_name || a.username || a.user_id)
                .join(", ")
            : null;

        const ticket = isClient
          ? `*Ticket de suporte (cliente)*\n` +
            `Nome: ${displayName}\n` +
            `Número: ${phoneForLink(phone)}\n` +
            (link ? `Chat: ${link}\n` : "") +
            (contas ? `Contas: ${contas}\n` : "") +
            `Mensagem:\n${msg}`
          : `*Ticket de suporte (não-cliente)*\n` +
            `Nome: ${displayName}\n` +
            `Número: ${phoneForLink(phone)}\n` +
            (link ? `Chat: ${link}\n` : "") +
            `Mensagem:\n${msg}`;

        await socket.sendMessage(ownerJid, { text: ticket });
      }
      await socket.sendMessage(from, {
        text: "Seu pedido de suporte foi enviado. Em breve o responsável responderá."
      });
    } catch (e) {
      console.error("[AdminAuto] Erro no suporte:", e.message);
      await socket.sendMessage(from, {
        text: "Não foi possível abrir o ticket no momento. Tente novamente mais tarde."
      });
    }
    return true;
  }

  // /Renovar (só cliente)
  if (/^(?:\/|\#)?renovar(?:\s|$)/i.test(body)) {
    if (!isClient) {
      await socket.sendMessage(from, {
        text: "Este comando é exclusivo para clientes do projeto ZuckerBots. Use /Participar para se cadastrar."
      });
      return true;
    }

    // Formato: /Renovar 7  ou /Renovar 30
    const daysMatch = body.match(/(?:\/|\#)?renovar\s+(\d+)/i);
    const days = daysMatch ? Number(daysMatch[1]) : null;

    if (days !== 7 && days !== 30) {
      await socket.sendMessage(from, {
        text:
          `*Renovação de validade*\n\n` +
          `Valores:\n` +
          `• 7 dias (semanal) — *R$ ${PRICE_7_DAYS}*\n` +
          `• 30 dias (mensal) — *R$ ${PRICE_30_DAYS}*\n\n` +
          `Use:\n` +
          `/Renovar 7\n` +
          `ou\n` +
          `/Renovar 30\n\n` +
          `Depois envie o *PDF do comprovante* do Pix.`
      });
      return true;
    }

    const price = days === 7 ? PRICE_7_DAYS : PRICE_30_DAYS;
    // Marca pendência de pagamento
    const pending = readJson(PENDING_PAYMENTS_PATH, {});
    pending[phone] = {
      days,
      price,
      accounts: clientAccounts.map((a) => ({
        user_id: a.user_id || a.id,
        name: a.account_name || a.username
      })),
      requestedAt: new Date().toISOString()
    };
    writeJson(PENDING_PAYMENTS_PATH, pending);

    await socket.sendMessage(from, {
      text:
        `Renovação de *${days} dias* — R$ ${price}\n\n` +
        `Chave Pix (aleatória/celular):\n` +
        `*${PIX_KEY}*\n\n` +
        `Após o pagamento, envie o *PDF do comprovante* nesta conversa.\n` +
        `Assim que o PDF chegar, a validade é creditada automaticamente.\n\n` +
        `_Qualquer tentativa de burlar resulta em ban permanente._`
    });
    return true;
  }

  // Recebimento de PDF (comprovante) quando há pendência
  const hasDocument =
    info.message?.documentMessage ||
    info.message?.documentWithCaptionMessage ||
    (info.message?.messageContextInfo && false);

  if (hasDocument || (info.message?.documentMessage)) {
    const pending = readJson(PENDING_PAYMENTS_PATH, {});
    const pend = pending[phone];
    if (pend && pend.days) {
      // Tenta adicionar validade em todas as contas do número
      let successCount = 0;
      const errors = [];
      for (const acc of pend.accounts || []) {
        try {
          await adminApi.setValidity(acc.user_id, pend.days, "paid");
          successCount++;
        } catch (e) {
          errors.push(`${acc.name || acc.user_id}: ${e.message}`);
        }
      }

      delete pending[phone];
      writeJson(PENDING_PAYMENTS_PATH, pending);

      if (successCount > 0) {
        await socket.sendMessage(from, {
          text:
            `Pagamento recebido! ✅\n` +
            `Foram adicionados *${pend.days} dias* de validade em ${successCount} conta(s).\n` +
            `Obrigado por continuar no projeto ZuckerBots.`
        });
        // Avisa o dono
        try {
          const ownerJid = panel.ownerNumber
            ? `${String(panel.ownerNumber).replace(/\D/g, "")}@s.whatsapp.net`
            : null;
          if (ownerJid) {
            const link = waMeLink(phone);
            await socket.sendMessage(ownerJid, {
              text:
                `*Renovação automática*\n` +
                `Número: ${phoneForLink(phone)}\n` +
                (link ? `Chat: ${link}\n` : "") +
                `Dias: ${pend.days}\n` +
                `Contas atualizadas: ${successCount}\n` +
                (errors.length ? `Erros: ${errors.join("; ")}` : "")
            });
          }
        } catch {}
      } else {
        await socket.sendMessage(from, {
          text:
            `Recebi o comprovante, porém ocorreu um erro ao creditar a validade.\n` +
            `O responsável já foi notificado. Erros: ${errors.join("; ") || "desconhecido"}`
        });
      }
      return true;
    }
  }

  // Mensagem de boas-vindas (apenas se passou o cooldown de 2h)
  if (!canSendWelcome(phone)) {
    // Já mandou recentemente; deixa o fluxo normal (comandos do painel) se houver
    return false;
  }

  setCooldown(phone);

  if (isClient) {
    if (clientAccounts.length > 1) {
      const lista = clientAccounts
        .map(
          (a, i) =>
            `${i + 1}. ${a.account_name || a.username || a.user_id || "Conta"}` +
            (a.valid_until
              ? ` (válido até ${new Date(a.valid_until).toLocaleDateString("pt-BR")})`
              : "")
        )
        .join("\n");

      await socket.sendMessage(from, {
        text:
          `Olá, essas são suas contas.\n\n` +
          `${lista}\n\n` +
          `Obrigado por participar do projeto ZuckerBots\n\n` +
          `Comandos disponíveis:\n` +
          `/Renovar ;(número de dias, apenas 7 ou 30)\n` +
          `/Suporte ;(o que deseja)`
      });
    } else {
      const nomeConta =
        clientAccounts[0]?.account_name ||
        clientAccounts[0]?.username ||
        displayName;
      await socket.sendMessage(from, {
        text:
          `Olá ${nomeConta}\n` +
          `Obrigado por fazer parte do projeto ZuckerBots\n\n` +
          `Comandos disponíveis\n` +
          `/Renovar ;(número de dias, apenas 7 ou 30) comprar mais validade\n` +
          `/Suporte ;(o que deseja)`
      });
    }
  } else {
    await socket.sendMessage(from, {
      text:
        `Olá ${displayName}, vi que você ainda não participa do projeto ZuckerBots. Caso tenha interesse basta usar um desses comandos\n\n` +
        `/Participar\n` +
        `/Suporte ;(mensagem)`
    });
  }

  return true; // tratou a mensagem de boas-vindas
}

/**
 * Comandos administrativos exclusivos do dono.
 * Devem ser chamados apenas quando o remetente for o owner.
 */
export async function processAdminCommands(socket, info, from, text, panel) {
  const body = String(text || "").trim();
  const lower = body.toLowerCase();

  // /autoon e /autooff
  if (/^(?:\/|\#)?autoon(?:\s|$)/i.test(body)) {
    setAutoOn(true);
    await socket.sendMessage(from, {
      text: "✅ Modo automático *LIGADO*.\nO bot agora responde PVs de clientes e interessados."
    });
    return true;
  }

  if (/^(?:\/|\#)?autooff(?:\s|$)/i.test(body)) {
    setAutoOn(false);
    await socket.sendMessage(from, {
      text: "🛑 Modo automático *DESLIGADO*."
    });
    return true;
  }

  // /admin — lista comandos
  if (/^(?:\/|\#)?admin(?:\s|$)/i.test(body)) {
    await socket.sendMessage(from, {
      text:
        `*Comandos administrativos*\n\n` +
        `*/admin*\nLista estes comandos\n\n` +
        `*/suspender* :nome ;minutos ;motivo\nSuspende a conta. Ex: /suspender :(nome) ;(minutos) ;(motivo)\n\n` +
        `*/banir* :nome\nExclui a conta permanentemente\n\n` +
        `*/clientes*\nLista usuários, validade e status online\n\n` +
        `*/desvincular* :nome\nForça a desconexão do bot da conta\n\n` +
        `*/validade* :nome ;dias\nAdiciona dias de validade\n\n` +
        `*/autoon* / */autooff*\nLiga/desliga o atendimento automático no PV\n\n` +
        `_Somente o dono pode usar. Outras pessoas não recebem resposta._`
    });
    return true;
  }

  // /clientes
  if (/^(?:\/|\#)?clientes(?:\s|$)/i.test(body)) {
    try {
      const accounts = await adminApi.listAccounts();
      if (!accounts.length) {
        await socket.sendMessage(from, { text: "Nenhuma conta encontrada." });
        return true;
      }

      // Limita a mensagem para não estourar
      const lines = accounts.slice(0, 40).map((a, i) => {
        const name = a.account_name || a.username || a.user_id || "?";
        const valid = a.valid_until
          ? new Date(a.valid_until).toLocaleDateString("pt-BR")
          : "sem validade";
        const status = a.suspended
          ? "SUSPENSO"
          : a.validity_expired
            ? "EXPIRADO"
            : "OK";
        const online = a.whatsapp_connected || a.online ? "🟢" : "⚫";
        return `${i + 1}. ${online} ${name} | ${valid} | ${status}`;
      });

      await socket.sendMessage(from, {
        text:
          `*Clientes* (${accounts.length} total, mostrando até 40)\n\n` +
          lines.join("\n")
      });
    } catch (e) {
      await socket.sendMessage(from, {
        text: `Erro ao listar clientes: ${e.message}`
      });
    }
    return true;
  }

  // /suspender :nome ;minutos ;motivo
  if (/^(?:\/|\#)?suspender(?:\s|$)/i.test(body)) {
    // Formato flexível: /suspender nome 60 motivo...   ou com : e ;
    const cleaned = body.replace(/^(?:\/|\#)?suspender\s*/i, "").trim();
    const parts = cleaned.split(/[;:]/).map((p) => p.trim()).filter(Boolean);
    let name, minutes, reason;
    if (parts.length >= 2) {
      name = parts[0];
      minutes = parts[1];
      reason = parts.slice(2).join(" ") || "Suspenso pelo admin";
    } else {
      // tenta espaço
      const m = cleaned.match(/^(\S+)\s+(\d+)\s*(.*)$/);
      if (m) {
        name = m[1];
        minutes = m[2];
        reason = m[3] || "Suspenso pelo admin";
      }
    }

    if (!name || !minutes) {
      await socket.sendMessage(from, {
        text: "Uso: /suspender :nome ;minutos ;motivo\nEx: /suspender :fulano ;60 ;pagamento pendente"
      });
      return true;
    }

    try {
      const acc = await adminApi.findAccountByNameOrId(name);
      if (!acc) {
        await socket.sendMessage(from, { text: `Conta "${name}" não encontrada.` });
        return true;
      }
      await adminApi.suspendUser(acc.user_id || acc.id, minutes, reason);
      await socket.sendMessage(from, {
        text: `Conta *${acc.account_name || acc.username || name}* suspensa por ${minutes} minuto(s).\nMotivo: ${reason}`
      });
    } catch (e) {
      await socket.sendMessage(from, { text: `Erro: ${e.message}` });
    }
    return true;
  }

  // /banir :nome
  if (/^(?:\/|\#)?banir(?:\s|$)/i.test(body)) {
    const name = body
      .replace(/^(?:\/|\#)?banir\s*/i, "")
      .replace(/^[:;]\s*/, "")
      .trim();
    if (!name) {
      await socket.sendMessage(from, { text: "Uso: /banir :nome" });
      return true;
    }
    try {
      const acc = await adminApi.findAccountByNameOrId(name);
      if (!acc) {
        await socket.sendMessage(from, { text: `Conta "${name}" não encontrada.` });
        return true;
      }
      await adminApi.deleteAccount(acc.user_id || acc.id);
      await socket.sendMessage(from, {
        text: `Conta *${acc.account_name || acc.username || name}* excluída permanentemente.`
      });
    } catch (e) {
      await socket.sendMessage(from, { text: `Erro: ${e.message}` });
    }
    return true;
  }

  // /desvincular :nome
  if (/^(?:\/|\#)?desvincular(?:\s|$)/i.test(body)) {
    const name = body
      .replace(/^(?:\/|\#)?desvincular\s*/i, "")
      .replace(/^[:;]\s*/, "")
      .trim();
    if (!name) {
      await socket.sendMessage(from, { text: "Uso: /desvincular :nome" });
      return true;
    }
    try {
      const acc = await adminApi.findAccountByNameOrId(name);
      if (!acc) {
        await socket.sendMessage(from, { text: `Conta "${name}" não encontrada.` });
        return true;
      }
      await adminApi.forceUnlinkDevice(acc.user_id || acc.id);
      await socket.sendMessage(from, {
        text: `Bot desvinculado da conta *${acc.account_name || acc.username || name}*.`
      });
    } catch (e) {
      await socket.sendMessage(from, { text: `Erro: ${e.message}` });
    }
    return true;
  }

  // /validade :nome ;dias
  if (/^(?:\/|\#)?validade(?:\s|$)/i.test(body)) {
    const cleaned = body.replace(/^(?:\/|\#)?validade\s*/i, "").trim();
    const parts = cleaned.split(/[;:]/).map((p) => p.trim()).filter(Boolean);
    let name, days;
    if (parts.length >= 2) {
      name = parts[0];
      days = parts[1];
    } else {
      const m = cleaned.match(/^(\S+)\s+(\d+)/);
      if (m) {
        name = m[1];
        days = m[2];
      }
    }
    if (!name || !days) {
      await socket.sendMessage(from, {
        text: "Uso: /validade :nome ;dias\nEx: /validade :fulano ;30"
      });
      return true;
    }
    try {
      const acc = await adminApi.findAccountByNameOrId(name);
      if (!acc) {
        await socket.sendMessage(from, { text: `Conta "${name}" não encontrada.` });
        return true;
      }
      await adminApi.setValidity(acc.user_id || acc.id, days, "paid");
      await socket.sendMessage(from, {
        text: `Adicionados *${days} dias* de validade para *${acc.account_name || acc.username || name}*.`
      });
    } catch (e) {
      await socket.sendMessage(from, { text: `Erro: ${e.message}` });
    }
    return true;
  }

  return false;
}

export default {
  isAutoOn,
  setAutoOn,
  processAdminAutoPV,
  processAdminCommands
};
