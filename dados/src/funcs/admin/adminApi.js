/**
 * Cliente da API administrativa do ZuckerBots.
 * Endpoint padrão: https://zuckerbotadm.duckdns.org:28443/api/admin
 *
 * >>> EDITE AQUI SEU USUÁRIO E SENHA DO PAINEL ADMIN <<<
 */
import axios from "axios";

// ============================================================
//  COLOQUE AQUI O USUÁRIO E A SENHA DO PAINEL ADMINISTRATIVO
//  (os mesmos que você usa para entrar no site admin)
// ============================================================
const ADMIN_USERNAME = "zucker";
const ADMIN_PASSWORD = "zuckerxslk";
// ============================================================

const ADMIN_API_URL = (
  process.env.ZUCKER_ADMIN_API_URL || "https://zuckerbotadm.duckdns.org:28443/api/admin"
).replace(/\/$/, "");

let sessionCookie = null;
let sessionExpiresAt = 0;

function getCredentials() {
  // Prioridade: o que está escrito acima no código.
  // Se quiser, ainda pode sobrescrever com variável de ambiente.
  const username =
    process.env.ADMIN_USERNAME ||
    process.env.ZUCKER_ADMIN_USERNAME ||
    ADMIN_USERNAME;
  const password =
    process.env.ADMIN_PASSWORD ||
    process.env.ZUCKER_ADMIN_PASSWORD ||
    ADMIN_PASSWORD;
  return { username, password };
}

async function login() {
  const { username, password } = getCredentials();
  if (
    !username ||
    !password ||
    username === "SEU_USUARIO_AQUI" ||
    password === "SUA_SENHA_AQUI"
  ) {
    throw new Error(
      "Configure ADMIN_USERNAME e ADMIN_PASSWORD no arquivo adminApi.js (dados/src/funcs/admin/adminApi.js)"
    );
  }

  const response = await axios.post(
    ADMIN_API_URL,
    { action: "login", username, password },
    {
      headers: { "Content-Type": "application/json" },
      maxRedirects: 0,
      validateStatus: (s) => s < 400 || s === 401
    }
  );

  if (response.status === 401 || !response.data?.success) {
    throw new Error(response.data?.error || "Falha no login administrativo.");
  }

  const setCookie = response.headers["set-cookie"];
  if (setCookie && setCookie.length) {
    // Extrai apenas o valor do cookie zucker_admin
    const cookieLine = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    const match = String(cookieLine).match(/zucker_admin=([^;]+)/);
    if (match) {
      sessionCookie = `zucker_admin=${match[1]}`;
      sessionExpiresAt = Date.now() + 7 * 60 * 60 * 1000; // ~7h de margem
      return true;
    }
  }

  throw new Error("Cookie de sessão administrativa não recebido.");
}

async function ensureSession() {
  if (sessionCookie && Date.now() < sessionExpiresAt) return;
  await login();
}

async function adminRequest(action, method = "GET", data = {}) {
  await ensureSession();

  const config = {
    method,
    url: method === "GET" ? `${ADMIN_API_URL}?action=${encodeURIComponent(action)}` : ADMIN_API_URL,
    headers: {
      "Content-Type": "application/json",
      Cookie: sessionCookie
    },
    validateStatus: () => true
  };

  if (method === "POST") {
    config.data = { ...data, action };
  }

  let response = await axios(config);

  // Se sessão expirou, tenta logar de novo uma vez
  if (response.status === 401 || (response.data && response.data.error && /sessão|auth|login/i.test(response.data.error))) {
    sessionCookie = null;
    await ensureSession();
    config.headers.Cookie = sessionCookie;
    response = await axios(config);
  }

  if (response.status >= 400) {
    const errMsg = response.data?.error || response.data?.details || `Erro HTTP ${response.status}`;
    const error = new Error(errMsg);
    error.status = response.status;
    error.data = response.data;
    throw error;
  }

  return response.data;
}

export async function listAccounts() {
  const result = await adminRequest("list_accounts", "GET");
  return Array.isArray(result.accounts) ? result.accounts : [];
}

function assertUserId(userId) {
  const id = String(userId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    throw new Error(
      `ID da conta inválido (esperado UUID). Recebido: "${id || "(vazio)"}"`
    );
  }
  return id;
}


export async function createPixCharge(phone, plan, accounts, customerName, options = {}) {
  return adminRequest("create_pix_charge", "POST", {
    phone,
    plan,
    accounts,
    customer_name: customerName,
    allow_unlinked_account: options.allowUnlinkedAccount === true
  });
}

export async function pendingPixNotifications() {
  const result = await adminRequest("pix_pending_notifications", "GET");
  return Array.isArray(result.notifications) ? result.notifications : [];
}

export async function markPixNotificationSent(id, recipient) {
  return adminRequest("pix_mark_notification_sent", "POST", { id, recipient });
}

export async function setValidity(userId, days, type = "paid") {
  const id = assertUserId(userId);
  const daysNum = Math.floor(Number(days));
  if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 3650) {
    throw new Error("Quantidade de dias inválida (1 a 3650)");
  }

  // A API admin calcula a nova data sozinha — manda userId + days
  return adminRequest("set_validity", "POST", {
    userId: id,
    days: daysNum
  });
}

export async function suspendUser(userId, minutes, reason = "") {
  const id = assertUserId(userId);
  const mins = Math.floor(Number(minutes));
  if (!Number.isInteger(mins) || mins < 1 || mins > 43200) {
    throw new Error("Minutos de suspensão inválidos (1 a 43200)");
  }
  const why = String(reason || "Suspenso via bot admin").trim().slice(0, 500);
  if (!why) throw new Error("Informe o motivo da suspensão.");

  return adminRequest("suspend_user", "POST", {
    userId: id,
    minutes: mins,
    reason: why
  });
}

export async function unsuspendUser(userId) {
  const id = assertUserId(userId);
  return adminRequest("unsuspend_user", "POST", { userId: id });
}

export async function deleteAccount(userId) {
  const id = assertUserId(userId);
  return adminRequest("delete_account", "POST", { userId: id });
}

/** Desvincula todos os devices da conta (ou um device específico). */
export async function forceUnlinkDevice(userId, deviceId = null) {
  const uid = assertUserId(userId);

  if (deviceId) {
    const did = assertUserId(deviceId);
    return adminRequest("force_unlink_device", "POST", {
      userId: uid,
      deviceId: did
    });
  }

  // Sem deviceId: desvincula todos os devices dessa conta
  const devices = await listDevices();
  const owned = devices.filter((d) => String(d.user_id) === uid);
  if (!owned.length) {
    throw new Error("Nenhum dispositivo encontrado para esta conta.");
  }

  const results = [];
  for (const d of owned) {
    const did = String(d.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(did)) continue;
    try {
      const r = await adminRequest("force_unlink_device", "POST", {
        userId: uid,
        deviceId: did
      });
      results.push({ deviceId: did, ok: true, r });
    } catch (e) {
      results.push({ deviceId: did, ok: false, error: e.message });
    }
  }

  const ok = results.filter((x) => x.ok).length;
  if (!ok) {
    throw new Error(
      results.map((x) => x.error).filter(Boolean).join("; ") ||
        "Falha ao desvincular dispositivos."
    );
  }
  return { success: true, unlinked: ok, total: results.length, results };
}

/** Normaliza número BR: remove não-dígitos e gera variações (com/sem 55). */
function phoneVariants(phoneDigits) {
  let d = String(phoneDigits || "").replace(/\D/g, "");
  if (!d) return [];

  // Remove 9 extra em alguns JIDs estranhos / sufixos
  if (d.length > 13 && d.startsWith("55")) d = d.slice(0, 13);
  if (d.length > 11 && !d.startsWith("55")) {
    // pode vir com dígitos a mais; tenta últimos 11
    d = d.slice(-11);
  }

  const variants = new Set();
  variants.add(d);

  if (d.startsWith("55") && d.length >= 12) {
    variants.add(d.slice(2)); // sem DDI
  } else if (d.length === 10 || d.length === 11) {
    variants.add("55" + d); // com DDI
  }

  // Com e sem o nono dígito (celular antigo)
  for (const v of [...variants]) {
    if (v.length === 11 && v[2] === "9") {
      variants.add(v.slice(0, 2) + v.slice(3)); // DDD + 8 dígitos
    }
    if (v.length === 13 && v.startsWith("55") && v[4] === "9") {
      variants.add(v.slice(0, 4) + v.slice(5));
    }
    if (v.length === 10) {
      variants.add(v.slice(0, 2) + "9" + v.slice(2));
    }
    if (v.length === 12 && v.startsWith("55")) {
      variants.add(v.slice(0, 4) + "9" + v.slice(4));
    }
  }

  return [...variants].filter((v) => v.length >= 10);
}

function phonesMatch(a, b) {
  const va = phoneVariants(a);
  const vb = phoneVariants(b);
  if (!va.length || !vb.length) return false;
  return va.some((x) => vb.includes(x));
}

export async function listDevices() {
  const result = await adminRequest("list_devices", "GET");
  return Array.isArray(result.devices) ? result.devices : [];
}

/**
 * Busca contas ligadas ao número informado por:
 * 1) número do dono cadastrado no site (owner_number em bot_settings)
 * 2) WhatsApp pareado do bot (whatsapp_number em devices)
 *
 * Assim funciona tanto quem fala pelo número principal (dono)
 * quanto pelo número secundário onde o bot está rodando.
 */
export async function findAccountsByOwnerNumber(phoneDigits) {
  const digits = String(phoneDigits || "").replace(/\D/g, "");
  if (digits.length < 10) return [];

  const byUser = new Map();

  function addAccount(acc) {
    const uid = String(acc.user_id || acc.id || "");
    if (!uid) return;
    if (byUser.has(uid)) {
      const prev = byUser.get(uid);
      byUser.set(uid, {
        ...prev,
        ...acc,
        account_name: prev.account_name || acc.account_name,
        valid_until: prev.valid_until || acc.valid_until,
        whatsapp_connected:
          prev.whatsapp_connected || acc.whatsapp_connected || false
      });
      return;
    }
    byUser.set(uid, {
      user_id: acc.user_id || acc.id,
      id: acc.user_id || acc.id,
      account_name: acc.account_name || acc.username || uid,
      username: acc.username || acc.account_name,
      valid_until: acc.valid_until,
      validity_expired: acc.validity_expired,
      suspended: acc.suspended,
      whatsapp_connected: acc.whatsapp_connected || false,
      owner_number: acc.owner_number || null,
      whatsapp_number: acc.whatsapp_number || null
    });
  }

  // 1) Contas cujo owner_number (número do dono no site) bate
  try {
    const accounts = await listAccounts();
    for (const acc of accounts) {
      const ownerNum = acc.owner_number || acc.ownerNumber || null;
      if (ownerNum && phonesMatch(ownerNum, digits)) {
        addAccount(acc);
      }
    }
  } catch (e) {
    console.error("[AdminAPI] list_accounts falhou:", e.message);
  }

  // 2) Dispositivos pareados cujo WhatsApp do bot bate
  try {
    const devices = await listDevices();
    for (const d of devices) {
      const num = d.whatsapp_number || d.phone || d.phone_number || "";
      if (num && phonesMatch(num, digits)) {
        addAccount({
          user_id: d.user_id,
          id: d.user_id,
          account_name: d.account_name || d.device_name,
          username: d.account_name,
          valid_until: d.valid_until,
          validity_expired: d.validity_expired,
          suspended: d.suspended,
          whatsapp_connected: d.whatsapp_connected,
          whatsapp_number: d.whatsapp_number
        });
      }
    }
  } catch (e) {
    console.error("[AdminAPI] list_devices falhou:", e.message);
  }

  return [...byUser.values()];
}

export async function findAccountByNameOrId(nameOrId) {
  const q = String(nameOrId || "").trim().toLowerCase();
  if (!q) return null;
  const accounts = await listAccounts();
  return (
    accounts.find(
      (a) =>
        String(a.user_id) === q ||
        String(a.id) === q ||
        String(a.account_name || "").toLowerCase() === q ||
        String(a.username || "").toLowerCase() === q ||
        String(a.email || "").toLowerCase() === q
    ) || null
  );
}

export default {
  listAccounts,
  listDevices,
  setValidity,
  createPixCharge,
  pendingPixNotifications,
  markPixNotificationSent,
  suspendUser,
  unsuspendUser,
  deleteAccount,
  forceUnlinkDevice,
  findAccountsByOwnerNumber,
  findAccountByNameOrId
};
