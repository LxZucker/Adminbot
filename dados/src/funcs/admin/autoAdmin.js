/**
 * Lógica do modo AUTO do bot admin ZuckerBots.
 * /autoon e /autooff controlam o atendimento automático no PV.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as adminApi from "./adminApi.js";
import { processControlTowerCommand } from "./controlTower.js";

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
const SITE_URL = "https://zucker-bots.duckdns.org";
const PRICE_7_DAYS = 13;
const PRICE_30_DAYS = 30;
const PRICE_VIP = 35;
const pendingPurchaseAccounts = new Map();
const MSG_PLANOS =
  `*🐲 PLANOS E ASSINATURAS 🐲*\n\n` +
  `⚔️ Escolha seu plano e tenha seu bot no WhatsApp!\n\n` +
  `*🎁 24h de teste grátis!*\n` +
  `Teste o ZuckerBots sem compromisso antes de contratar.\n\n` +
  `*🪓 NOSSOS PLANOS*\n\n` +
  `*🔗 SEMANAL — R$ 13,00*\n` +
  `7 dias de acesso.\n\n` +
  `*🐉 MENSAL — R$ 30,00*\n` +
  `30 dias de acesso.\n\n` +
  `*🐲 MENSAL VIP — R$ 35,00*\n` +
  `30 dias + hospedagem em VPS.\n\n` +
  `*👑 POR QUE O MENSAL VIP?*\n` +
  `Por só R$ 5 a mais, seu bot fica online 24h, mesmo se a internet cair, faltar energia ou o celular desligar.\n\n` +
  `*🔗 Bot funcionando sem parar!*\n\n` +
  `🐉 Escolha seu plano, aproveite o teste grátis e faça parte do ZuckerBots.\n` +
  `*USE /testar PARA RECEBER AS INSTRUÇÕES*`;

const MSG_DUVIDAS =
  `*🐲 CENTRAL DE AJUDA 🐲*\n` +
  `⚔️ DÚVIDAS FREQUENTES\n\n` +
  `Seja bem-vindo à central de ajuda do ZuckerBots!\n\n` +
  `Aqui você encontra explicações sobre o funcionamento do bot, hospedagem, atualizações, segurança e personalização de comandos.\n\n` +
  `📖 Confira as respostas abaixo!\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*📰 1. COMO FUNCIONAM AS ATUALIZAÇÕES?*\n\n` +
  `O ZuckerBots está sempre recebendo melhorias! Nosso objetivo é manter o bot atualizado, corrigir possíveis problemas e trazer novas funcionalidades para os usuários.\n\n` +
  `🚀 As atualizações podem incluir:\n\n` +
  `- Novos comandos e funcionalidades.\n` +
  `- Melhorias no desempenho.\n` +
  `- Correções de erros.\n` +
  `- Otimizações no funcionamento.\n` +
  `- Novas opções de personalização.\n\n` +
  `📢 TEMOS UM GRUPO DE ATUALIZAÇÕES!\n\n` +
  `Criamos um grupo onde divulgamos as novidades do ZuckerBots e informamos o que foi modificado em cada atualização.\n\n` +
  `Assim, você consegue acompanhar as mudanças, conhecer os novos recursos e ficar por dentro das novidades!\n\n` +
  `🔗 Fique atento às nossas publicações para não perder nenhuma novidade!\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*📱 2. O QUE É O TERMUX? PRECISO DELE PARA USAR O BOT?*\n\n` +
  `O Termux é um aplicativo para Android que permite executar programas e serviços diretamente pelo celular.\n\n` +
  `No ZuckerBots, ele é utilizado para iniciar e manter o bot funcionando no próprio aparelho.\n\n` +
  `⚙️ COMO FUNCIONA NOS PLANOS COMUNS?\n\n` +
  `Nos planos Semanal e Mensal, o bot funciona através do Termux no seu celular.\n\n` +
  `Isso significa que:\n\n` +
  `- Você precisa manter o aparelho ligado.\n` +
  `- É necessário ter conexão com a internet.\n` +
  `- O processo do bot precisa continuar ativo.\n` +
  `- Se o celular desligar ou perder a conexão, o bot poderá ficar offline.\n\n` +
  `*👑 E COMO FUNCIONA O MENSAL VIP?*\n\n` +
  `No plano Mensal VIP, a hospedagem é feita em uma máquina virtual (VPS).\n\n` +
  `Isso significa que seu bot não depende do seu celular para continuar funcionando. Ele fica executando em um servidor independente, preparado para permanecer online 24 horas por dia.\n\n` +
  `*💎 VANTAGENS DO VIP:*\n\n` +
  `✅ Não precisa deixar o celular ligado.\n` +
  `✅ Não depende da internet da sua casa.\n` +
  `✅ Se faltar energia na sua residência, o bot continua funcionando.\n` +
  `✅ Pode fechar o Termux do celular sem desligar o bot hospedado.\n` +
  `✅ Mais praticidade para manter seu bot online.\n\n` +
  `🔥 Por apenas R$ 5,00 a mais que o plano Mensal, você garante a hospedagem VIP!\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*🤖 3. O QUE O ZUCKERBOTS FAZ?*\n\n` +
  `O ZuckerBots é um bot para WhatsApp que reúne ferramentas, automações e funcionalidades para facilitar o uso e o gerenciamento de conversas e grupos.\n\n` +
  `🐲 Entre os recursos disponíveis, temos:\n\n` +
  `🔹 Comandos personalizados.\n` +
  `🔹 Ferramentas para grupos.\n` +
  `*🔹 Divulgação de mensagens.(DESTAQUE)*\n` +
  `🔹 Ferramentas e utilidades.\n` +
  `🔹 Personalização de respostas.\n` +
  `🔹 Diversos outros comandos!\n\n` +
  `🧩 Além disso, você pode personalizar parte da experiência através do nosso site, criando seus próprios comandos sem precisar editar diretamente os arquivos do bot.\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*🛡️ 4. O ZUCKERBOTS PODE DAR BAN?*\n\n` +
  `Essa é uma dúvida muito importante!\n\n` +
  `O WhatsApp possui sistemas automáticos que identificam comportamentos considerados suspeitos. Como o ZuckerBots realiza automações, existe a possibilidade de restrições ou banimentos, dependendo da maneira como ele é utilizado.\n\n` +
  `⚠️ O QUE PODE AUMENTAR O RISCO?\n\n` +
  `- Enviar muitas mensagens em um intervalo muito curto.\n` +
  `- Repetir divulgações de maneira excessivamente rápida.\n` +
  `- Realizar atividades que pareçam spam.\n\n` +
  `*🐉 RECOMENDAÇÕES DA ADMINISTRAÇÃO 🐉*\n\n` +
  `* 1- RESPEITE O TEMPO RECOMENDADO NO SITE PARA COMANDOS E EVITE FAZER SPAM\n\n` +
  `* 2- NA DIVULGAÇÃO USE O MODO PERSISTENTE QUE TEM UM ENVIO MAIS ESPAÇADO ENTRE AS MENSAGEM\n\n` +
  `* *3-(MAIS RECOMENDADO)*\n` +
  `USE O BOT EM UM NÚMERO SECUNDÁRIO CASO FOR FAZER DIVERSAS DIVULGAÇÕES DIÁRIAS\n\n` +
  `*E CASO VOCÊ NÃO SEGUIR A RECOMENDAÇÃO?*\n\n` +
  `ISSO DEIXA DE SER RESPONSABILIDADE DA ADMINISTRAÇÃO DO BOT E VIRA UMA OPÇÃO SUA, CASO TOME BAN NÃO RECLAME.\n\n` +
  `❗ Nenhum modo oferece proteção absoluta contra banimentos. O respeito às regras do WhatsApp continua sendo fundamental.\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*⚙️ 5. COMO FUNCIONA A CRIAÇÃO DE COMANDOS PELO SITE?*\n\n` +
  `Uma das funcionalidades mais interessantes do ZuckerBots é a possibilidade de criar seus próprios comandos diretamente pelo painel!\n\n` +
  `Você não precisa abrir arquivos, mexer no código ou ter conhecimento de programação para personalizar suas respostas.\n\n` +
  `🌐 COMO FUNCIONA?\n\n` +
  `1️⃣ Acesse o site do ZuckerBots e entre na sua conta.\n\n` +
  `2️⃣ Abra a área de criação de comandos personalizados.\n\n` +
  `3️⃣ Escolha o nome que deseja utilizar para o novo comando.\n\n` +
  `4️⃣ Configure a resposta ou o conteúdo que o bot deverá enviar quando alguém executar o comando.\n\n` +
  `5️⃣ Defina quem poderá utilizar o comando, conforme as permissões disponíveis.\n\n` +
  `6️⃣ Salve sua configuração e pronto!\n\n` +
  `🐲 COMO OS COMANDOS FUNCIONAM?\n\n` +
  `Depois de criado, o comando pode ser utilizado no WhatsApp através do prefixo configurado no bot.\n\n` +
  `Por exemplo:\n\n` +
  `Se você criar o comando "ola", poderá utilizá-lo enviando:\n\n` +
  `"#ola"\n\n` +
  `E o bot responderá com o conteúdo que você configurou no painel!\n\n` +
  `📦 OUTRAS INFORMAÇÕES IMPORTANTES:\n\n` +
  `- Todo usuário tem até 10 slots para usar no guardar/mostrar\n` +
  `- É possível editar comandos já criados.\n` +
  `- Também é possível excluir comandos que não deseja mais utilizar.\n` +
  `- O sistema impede a criação de comandos com nomes duplicados.\n` +
  `- Você pode configurar permissões como DONO ou TODOS.\n` +
  `- Os comandos ficam salvos no painel.\n` +
  `- Os comandos criados ficam compartilhados entre os acessos da mesma conta.\n\n` +
  `🐉 Ou seja: você pode personalizar o ZuckerBots de acordo com suas necessidades, sem precisar programar!\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*🔗 6. PRECISO SABER PROGRAMAR PARA USAR O ZUCKERBOTS?*\n\n` +
  `Não!\n\n` +
  `O ZuckerBots foi desenvolvido para facilitar a utilização e a personalização.\n\n` +
  `Você pode utilizar os comandos disponíveis e configurar seus próprios comandos pelo site, sem precisar editar os arquivos internos do bot.\n\n` +
  `📲 Basta ter acesso à sua conta, configurar as opções disponíveis e aproveitar os recursos!\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `*💬 7. ONDE POSSO CONSEGUIR AJUDA?*\n\n` +
  `Se você tiver algum problema, dúvida ou dificuldade durante a utilização do ZuckerBots, poderá entrar em contato com nossa equipe de atendimento.\n\n` +
  `Estamos aqui para ajudar você!\n\n` +
  `━━━━━━━━━━━━━━━━━━━━\n\n` +
  `👑 NOSSO LEMA\n\n` +
  `Aqui não é "trabalhe enquanto eles dormem"...\n\n` +
  `🐲AQUI NOIS SEGUE NO:\n\n` +
  `*DURMA ENQUANTO O ZUCKERBOTS TRABALHA POR VOCÊ! 👑*\n\n` +
  `🐉 ZUCKERBOTS — AUTOMAÇÃO QUE TRABALHA ENQUANTO VOCÊ DESCANSA! 🐲`;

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

function findHostedVip(phone, accounts) {
  try {
    const dirs = fs.readdirSync("/home/zucker", { withFileTypes: true });
    const names = accounts.flatMap(a =>
      [a.account_name, a.username].filter(Boolean).map(v => String(v).trim().toLowerCase())
    );
    const clean = v => {
      let n = digitsOnly(v);
      if (n.startsWith("55") && (n.length === 12 || n.length === 13)) n = n.slice(2);
      return n;
    };
    for (const dir of dirs) {
      if (!dir.isDirectory() || !/^zuckerbots?-vip\d*$/i.test(dir.name)) continue;
      const file = path.join("/home/zucker", dir.name, "zucker-control-tower.json");
      if (!fs.existsSync(file)) continue;
      const hb = JSON.parse(fs.readFileSync(file, "utf8"));
      const age = Date.now() - new Date(hb.heartbeatAt).getTime();
      if (!Number.isFinite(age) || age > 300000) continue;
      const samePhone = clean(phone) && clean(phone) === clean(hb.whatsappNumber);
      const sameName = hb.customerName && names.includes(String(hb.customerName).trim().toLowerCase());
      if (samePhone || sameName) {
        const m = dir.name.match(/vip(\d+)/i);
        return { vipId: Number(hb.vipId || (m ? m[1] : 1)) };
      }
    }
  } catch (e) {
    console.error("[AdminAuto] VIP detection:", e.message);
  }
  return null;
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

let pixWorkerTimer = null;
let pixWorkerSocket = null;
let pixWorkerBusy = false;

function startPixWorker(socket) {
  pixWorkerSocket = socket;
  if (pixWorkerTimer) return;
  pixWorkerTimer = setInterval(async () => {
    if (pixWorkerBusy || !pixWorkerSocket) return;
    pixWorkerBusy = true;
    try {
      const rows = await adminApi.pendingPixNotifications();
      for (const n of rows) {
        if (!n.owner_sent_at && n.destination) {
          const owner = String(n.destination).replace(/\D/g, "");
          if (owner.length >= 10) {
            const claim = await adminApi.markPixNotificationSent(n.id, "owner");
            if (claim?.claimed) {
              await pixWorkerSocket.sendMessage(owner + "@s.whatsapp.net", { text: n.message });
            }
          }
        }
        if (!n.customer_sent_at && n.customer_phone) {
          const customer = String(n.customer_phone).replace(/\D/g, "");
          if (customer.length >= 10) {
            const claim = await adminApi.markPixNotificationSent(n.id, "customer");
            if (claim?.claimed) {
              await pixWorkerSocket.sendMessage(customer + "@s.whatsapp.net", {
                text: "Pagamento Pix confirmado! Seu pagamento foi aprovado pela Efi.\nPlano: " +
                  n.plan + "\nValidade adicionada: " + n.days + " dias.\nObrigado por escolher ZuckerBots!"
              });
            }
          }
        }
      }
    } catch (e) {
      console.error("[PIX WORKER]", e.message);
    } finally {
      pixWorkerBusy = false;
    }
  }, 15000);
  if (pixWorkerTimer.unref) pixWorkerTimer.unref();
}

export async function processAdminAutoPV(socket, info, from, text, panel) {
  startPixWorker(socket);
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
    /^(?:\/|\#)?(renovar|suporte|testar|planos|duvidas|dúvidas|admin|suspender|banir|clientes|desvincular|validade|autoon|autooff|contratar(?:_semanal|_mensal|_vip)?|meu_nome|sim|n[aã]o)\b/i.test(lower);
  const isPurchaseCommand =
    /^(?:\/|\#)?(?:contratar(?:_semanal|_mensal|_vip)?|meu_nome|sim|n[aã]o)\b/i.test(lower);

  // Mantem o cooldown antigo, sem bloquear as etapas da contratacao.
  if (isSpecialCommand && !isPurchaseCommand && !canRunCommand(phone)) {
    return true;
  }
  if (isSpecialCommand && !isPurchaseCommand) setCommandCooldown(phone);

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
  const hostedVip = findHostedVip(phone, clientAccounts);
  const displayName = getDisplayName(info, socket);

  // --- Comandos especiais ---

  // /testar (não-cliente)
  // /Testar - periodo gratuito de 24 horas
  if (/^(?:\/|\#)?testar(?:\s|$)/i.test(body)) {
    await socket.sendMessage(from, {
      text:
        "*Bem-vindo ao ZuckerBots!*\n\n" +
        "Voce pode experimentar gratuitamente por *24 horas*!\n\n" +
        "Acesse nosso site e faca seu cadastro:\n" +
        "https://zuckerbots-api.duckdns.org:28443\n\n" +
        "Assim que voce se cadastrar, eu recebo o aviso e finalizo o processo.\n\n" +
        "Se quiser contratar direto, digite /contratar para ver os planos e valores!"
    });

    try {
      const ownerJid = panel.ownerNumber
        ? `${String(panel.ownerNumber).replace(/\D/g, "")}@s.whatsapp.net`
        : null;
      if (ownerJid) {
        const link = waMeLink(phone);
        await socket.sendMessage(ownerJid, {
          text:
            `*Possivel novo cliente - teste gratis*\n` +
            `Nome: ${displayName}\n` +
            `Numero: ${phoneForLink(phone)}\n` +
            (link ? `Chat: ${link}\n` : "") +
            `Horario: ${new Date().toLocaleString("pt-BR")}`
        });
      }
    } catch (e) {
      console.error("[AdminAuto] Falha ao notificar dono:", e.message);
    }
    return true;
  }

  // /contratar - inicio da contratacao direta
  if (/^(?:\/|\#)?contratar(?:\s|$)/i.test(body)) {
    await socket.sendMessage(from, {
      text:
        "*CONTRATAR ZUCKERBOTS*\n\n" +
        "Para contratar, primeiro informe o nome de usuario da conta cadastrada no site:\n\n" +
        "*/Meu_nome (nome da sua conta criada)*\n\n" +
        "Vou localizar a conta e pedir sua confirmacao. Depois voce escolhe o plano:\n\n" +
        "*/contratar_semanal* - 7 dias, R$ 13,00\n" +
        "*/contratar_mensal* - 30 dias, R$ 30,00\n" +
        "*/contratar_vip* - 30 dias com hospedagem VPS, R$ 35,00\n\n" +
        "A cobranca sera Pix e a validade so sera liberada apos a confirmacao da Efi."
    });
    return true;
  }

  // /meu_nome - localizar conta pelo nome de usuario
  if (/^(?:\/|\#)?meu_nome(?:\s|$)/i.test(body)) {
    const accountName = body.replace(/^(?:\/|\#)?meu_nome\s*/i, "").trim();
    if (!accountName) {
      await socket.sendMessage(from, {
        text: "Informe o usuario da conta. Exemplo: /meu_nome meuusuario"
      });
      return true;
    }

    try {
      const account = await adminApi.findAccountByNameOrId(accountName);
      if (!account || !(account.user_id || account.id)) {
        await socket.sendMessage(from, {
          text:
            "Nao encontrei essa conta. Confira o nome de usuario ou faca seu cadastro primeiro:\n" +
            "https://zuckerbots-api.duckdns.org:28443"
        });
        return true;
      }

      const selected = {
        user_id: account.user_id || account.id,
        name: account.account_name || account.username || accountName
      };
      pendingPurchaseAccounts.set(phone, {
        account: selected,
        createdAt: Date.now(),
        confirmed: false
      });

      await socket.sendMessage(from, {
        text:
          "Encontrei a conta *" + selected.name + "*.\n\n" +
          "Voce confirma que deseja contratar para essa conta?\n\n" +
          "Digite */sim* para confirmar ou */nao* para cancelar."
      });
    } catch (error) {
      console.error("[CONTRATAR] Busca de conta:", error.message);
      await socket.sendMessage(from, {
        text: "Nao consegui consultar a conta agora. Tente novamente em instantes."
      });
    }
    return true;
  }

  // /sim - confirmar conta selecionada
  if (/^(?:\/|\#)sim$/i.test(body.trim())) {
    const pending = pendingPurchaseAccounts.get(phone);
    if (!pending || Date.now() - pending.createdAt > 10 * 60 * 1000) {
      pendingPurchaseAccounts.delete(phone);
      await socket.sendMessage(from, {
        text: "Sua selecao expirou ou nao existe. Comece novamente com /Meu_nome (nome da sua conta criada)."
      });
      return true;
    }

    pending.confirmed = true;
    await socket.sendMessage(from, {
      text:
        "Conta *" + pending.account.name + "* confirmada!\n\n" +
        "Agora escolha seu plano:\n" +
        "*/contratar_semanal* - R$ 13,00\n" +
        "*/contratar_mensal* - R$ 30,00\n" +
        "*/contratar_vip* - R$ 35,00"
    });
    return true;
  }

  // /nao - cancelar selecao
  if (/^(?:\/|\#)(?:nao|não)$/i.test(body.trim())) {
    pendingPurchaseAccounts.delete(phone);
    await socket.sendMessage(from, {
      text: "Contratacao cancelada. Quando quiser, digite /contratar para comecar novamente."
    });
    return true;
  }

  // Escolha do plano da nova contratacao.
  const purchasePlanMatch = body.match(/^(?:\/|\#)?contratar_(semanal|mensal|vip)(?:\s|$)/i);
  if (purchasePlanMatch) {
    const pending = pendingPurchaseAccounts.get(phone);
    if (!pending || !pending.confirmed || Date.now() - pending.createdAt > 10 * 60 * 1000) {
      pendingPurchaseAccounts.delete(phone);
      await socket.sendMessage(from, {
        text: "Antes de escolher o plano, informe a conta com /Meu_nome (nome da sua conta criada) e confirme com /sim."
      });
      return true;
    }

    const plan = {
      semanal: "weekly",
      mensal: "monthly",
      vip: "hosted"
    }[purchasePlanMatch[1].toLowerCase()];
    const accounts = [pending.account];

    try {
      const result = await adminApi.createPixCharge(
        phone,
        plan,
        accounts,
        info.pushName || info.notifyName || "Nao identificado",
        { allowUnlinkedAccount: true }
      );
      const payment = result.payment || {};

      try {
        const ownerDigits = String(panel?.ownerNumber || "").replace(/\D/g, "");
        if (ownerDigits.length >= 10) {
          await socket.sendMessage(ownerDigits + "@s.whatsapp.net", {
            text:
              "*PAGAMENTO PENDENTE - NOVA CONTRATACAO*\n\n" +
              "Cliente: " + (info.pushName || info.notifyName || "Nao identificado") + "\n" +
              "Numero: " + phone + "\n" +
              "Conta: " + pending.account.name + "\n" +
              "Valor: R$ " + Number(payment.amount).toFixed(2) + "\n" +
              "Plano: " + payment.days + " dias\n" +
              "Status: aguardando confirmacao da Efi."
          });
        }
      } catch (notifyError) {
        console.error("[CONTRATAR] Falha ao avisar dono:", notifyError.message);
      }

      const caption =
        "*Cobranca Pix ZuckerBots*\n" +
        "Conta: " + pending.account.name + "\n" +
        "Valor: R$ " + Number(payment.amount).toFixed(2) + "\n" +
        "Validade: " + payment.days + " dias\n\n" +
        "Escaneie o QR Code ou copie o Pix abaixo.\n" +
        "A validade sera liberada apos confirmacao da Efi.\n\n" +
        "*COMO PAGAR PELO QR CODE:*\n" +
        "1. Abra o aplicativo do seu banco.\n" +
        "2. Entre em Pix e escolha Pagar com QR Code.\n" +
        "3. Escaneie a imagem desta conversa.\n\n" +
        "Nao use a camera normal do celular. A leitura deve ser feita dentro do aplicativo do banco.";

      if (payment.image) {
        await socket.sendMessage(from, {
          image: Buffer.from(
            String(payment.image)
              .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "")
              .replace(/\s/g, ""),
            "base64"
          ),
          caption
        });
      } else {
        await socket.sendMessage(from, { text: caption });
      }
      if (payment.pix) {
        const pixCode = String(payment.pix).trim();
        const pixFile = path.join(__dirname, `codigo-pix-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);

        try {
          fs.writeFileSync(pixFile, pixCode, "utf8");
          await socket.sendMessage(from, {
            document: { url: pixFile },
            mimetype: "text/plain",
            fileName: "codigo-pix.txt",
            caption:
              "Codigo Pix em arquivo TXT.\\n\\n" +
              "1. Abra o arquivo codigo-pix.txt.\\n" +
              "2. Copie todo o codigo Pix.\\n" +
              "3. Abra o aplicativo do seu banco.\\n" +
              "4. Entre em Pix > Pix Copia e Cola.\\n" +
              "5. Cole o codigo e confirme o pagamento."
          });
        } finally {
          try { fs.unlinkSync(pixFile); } catch {}
        }
      }
      pendingPurchaseAccounts.delete(phone);
    } catch (error) {
      console.error("[CONTRATAR PIX]", error.message);
      await socket.sendMessage(from, {
        text: error.status === 429
          ? error.message
          : "Nao consegui gerar sua cobranca Pix agora. Tente novamente em alguns minutos."
      });
    }
    return true;
  }

  // /Planos (somente não-cliente)
  if (/^(?:\/|\#)?planos(?:\s|$)/i.test(body)) {
    if (isClient) {
      await socket.sendMessage(from, {
        text:
          `Você já faz parte do projeto ZuckerBots.\n` +
          `Para renovar use */Renovar 7* ou */Renovar 30*.\n` +
          `Dúvidas: */duvidas* · Suporte: */Suporte*`
      });
      return true;
    }
    await socket.sendMessage(from, { text: MSG_PLANOS });
    return true;
  }

  // /Duvidas (cliente e não-cliente)
  if (/^(?:\/|\#)?d[uú]vidas(?:\s|$)/i.test(body)) {
    await socket.sendMessage(from, { text: MSG_DUVIDAS });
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


  // /Renovar com cobrança Pix Efí
  if (/^(?:\/|\#)?renovar(?:\s|$)/i.test(body)) {
    if (!isClient) {
      await socket.sendMessage(from, {
        text: "Este comando é exclusivo para clientes ZuckerBots."
      });
      return true;
    }

    const plan = hostedVip
      ? "hosted"
      : ((body.match(/(?:\/|\#)?renovar\s+(\d+)/i) || [])[1] === "7"
        ? "weekly"
        : ((body.match(/(?:\/|\#)?renovar\s+(\d+)/i) || [])[1] === "30"
          ? "monthly" : null));

    if (!plan) {
      await socket.sendMessage(from, {
        text:
          "*Renovação ZuckerBots por Pix*\n\n" +
          "• 7 dias — *R$ 13,00*\n" +
          "• 30 dias — *R$ 30,00*\n" +
          (hostedVip ? "• Hospedagem VIP 30 dias — *R$ 35,00*\n" : "") +
          "\nUse */renovar 7* ou */renovar 30*."
      });
      return true;
    }

    try {
      const accounts = clientAccounts.map(a => ({
        user_id: a.user_id || a.id,
        name: a.account_name || a.username
      }));

      const result = await adminApi.createPixCharge(phone, plan, accounts, info.pushName || info.notifyName || "Nao identificado");
      const payment = result.payment || {};
      try {
        const ownerDigits = String(panel?.ownerNumber || '').replace(/\D/g, '');
        if (ownerDigits.length >= 10) {
          await socket.sendMessage(ownerDigits + '@s.whatsapp.net', {
            text:
              '*PAGAMENTO PENDENTE - ZUCKERBOTS*\n\n' +
              'Cliente: ' + (info.pushName || info.notifyName || 'Nao identificado') + '\n' +
              'Numero: ' + phone + '\n' +
              'Contas: ' + accounts.map(a => a.name || a.username || a.account_name).filter(Boolean).join(', ') + '\n' +
              'Valor: R$ ' + Number(payment.amount).toFixed(2) + '\n' +
              'Plano: ' + payment.days + ' dias\n' +
              'Status: aguardando confirmacao da Efi.'
          });
        }
      } catch (notifyError) {
        console.error('[PIX] Falha ao avisar sobre cobranca:', notifyError.message);
      }
      const caption =
        `*Cobrança Pix ZuckerBots*\n` +
        `Valor: R$ ${Number(payment.amount).toFixed(2)}\n` +
        `Validade: ${payment.days} dias\n\n` +
        `Escaneie o QR Code ou copie o Pix abaixo.\n` +
        `A validade será liberada após confirmação da Efí.\n\n` +
        `*COMO PAGAR PELO QR CODE:*\n` +
        `1. Abra o aplicativo do seu banco.\n` +
        `2. Entre em Pix e escolha Pagar com QR Code.\n` +
        `3. Escaneie a imagem desta conversa.\n\n` +
        `Não use a câmera normal do celular. A leitura deve ser feita dentro do aplicativo do banco.`;

      if (payment.image) {
        await socket.sendMessage(from, {
          image: Buffer.from(
            String(payment.image)
              .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "")
              .replace(/\s/g, ""),
            "base64"
          ),
          caption
        });
      } else {
        await socket.sendMessage(from, { text: caption });
      }
      if (payment.pix) {
        const pixCode = String(payment.pix).trim();
        const pixFile = path.join(__dirname, `codigo-pix-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);

        try {
          fs.writeFileSync(pixFile, pixCode, "utf8");
          await socket.sendMessage(from, {
            document: { url: pixFile },
            mimetype: "text/plain",
            fileName: "codigo-pix.txt",
            caption:
              "Codigo Pix em arquivo TXT.\\n\\n" +
              "1. Abra o arquivo codigo-pix.txt.\\n" +
              "2. Copie todo o codigo Pix.\\n" +
              "3. Abra o aplicativo do seu banco.\\n" +
              "4. Entre em Pix > Pix Copia e Cola.\\n" +
              "5. Cole o codigo e confirme o pagamento."
          });
        } finally {
          try { fs.unlinkSync(pixFile); } catch {}
        }
      }
    } catch (error) {
      console.error("[PIX RENOVAR]", error.message);
      await socket.sendMessage(from, {
        text: "Não consegui gerar sua cobrança Pix agora. Tente novamente em alguns minutos."
      });
    }
    return true;
  }

  // Comprovantes não liberam validade: somente confirmação bancária da Efí.
  const hasDocument =
    info.message?.documentMessage ||
    info.message?.documentWithCaptionMessage;

  if (hasDocument) {
    await socket.sendMessage(from, {
      text: "O comprovante em PDF não libera mais a validade. Use /renovar para gerar um Pix e aguarde a confirmação automática da Efí."
    });
    return true;
  }

  if (!isAutoOn()) return false;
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
          `/Duvidas\n` +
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
          `/Duvidas\n` +
          `/Suporte ;(o que deseja)`
      });
    }
  } else {
    await socket.sendMessage(from, {
      text:
        `Olá ${displayName}, vi que você ainda não participa do projeto ZuckerBots. Caso tenha interesse basta usar um desses comandos\n\n` +
        `/Planos\n` +
        `/testar\n` +
        `/Duvidas\n` +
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

  const controlTowerHandled = await processControlTowerCommand(
    socket,
    from,
    body
  );
  if (controlTowerHandled) return true;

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
        `*Comandos de venda*\n\n` +
        `*/contratar* - mostra planos e instrucoes\n` +
        `*/meu_nome* nome_da_conta - seleciona a conta\n` +
        `*/sim* ou */nao* - confirma ou cancela\n` +
        `*/contratar_semanal* / */contratar_mensal* / */contratar_vip*\nEscolhe o plano e gera o Pix\n\n` +
        `*Controle dos VIPs*\n\n` +
        `*/vips*\nLista todos os VIPs e seus estados\n\n` +
        `*/vipN*\nConsulta os detalhes de um VIP. Ex: /vip3\n\n` +
        `*/codigovipN*\nConsulta o código de ativação de qualquer VIP. Ex: /codigovip3\n\n` +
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
