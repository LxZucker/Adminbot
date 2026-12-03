import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const STALE_MS = 5 * 60 * 1000;

function identifyVip(processInfo) {
  const name = String(processInfo.name || "");
  const cwd = String(processInfo.pm2_env?.pm_cwd || "");
  const combined = `${name} ${cwd}`;

  const match = combined.match(/zuckerbots?-vip(\d+)/i);
  if (match) return Number(match[1]);

  if (/zuckerbots?-vip$/i.test(path.basename(cwd))) return 1;

  return null;
}

function readHeartbeat(cwd) {
  try {
    const file = path.join(cwd, "zucker-control-tower.json");
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function discoverVips() {
  const output = execFileSync("pm2", ["jlist"], {
    encoding: "utf8",
    timeout: 10000,
    maxBuffer: 10 * 1024 * 1024
  });

  const processes = JSON.parse(output);
  const found = new Map();

  for (const proc of processes) {
    const vipId = identifyVip(proc);
    if (!vipId) continue;

    const cwd = String(proc.pm2_env?.pm_cwd || "");
    const heartbeat = readHeartbeat(cwd);
    const pm2Status = String(proc.pm2_env?.status || "unknown");

    let status = "inst\u00e1vel";
    let detail = "Heartbeat ausente ou inv\u00e1lido";

    if (pm2Status !== "online") {
      status = "adormecido";
      detail = `Processo PM2: ${pm2Status}`;
    } else if (heartbeat) {
      const heartbeatTime = new Date(heartbeat.heartbeatAt).getTime();
      const age = Date.now() - heartbeatTime;

      if (!Number.isFinite(heartbeatTime) || age > STALE_MS) {
        status = "inst\u00e1vel";
        detail = "Heartbeat atrasado";
      } else if (heartbeat.whatsappConnected === true) {
        status = "ocupado";
        detail = "WhatsApp conectado";
      } else {
        status = "livre";
        detail = "Aguardando conex\u00e3o";
      }
    }

    const item = {
      vipId,
      name: proc.name,
      pm2Id: proc.pm_id,
      pid: proc.pid || null,
      cwd,
      status,
      detail,
      heartbeatAt: heartbeat?.heartbeatAt || null,
      customerName: heartbeat?.customerName || null,
      whatsappNumber: heartbeat?.whatsappNumber || null
    };

    const previous = found.get(vipId);
    if (!previous || (item.status !== "adormecido" && previous.status === "adormecido")) {
      found.set(vipId, item);
    }
  }

  return [...found.values()].sort((a, b) => a.vipId - b.vipId);
}

export async function processControlTowerCommand(socket, from, body) {
  const command = String(body || "").trim();

  if (/^\/vips$/i.test(command)) {
    try {
      const vips = discoverVips();

      if (!vips.length) {
        await socket.sendMessage(from, {
          text: "Nenhum VIP foi encontrado no PM2."
        });
        return true;
      }

      const counts = {
        livre: 0,
        ocupado: 0,
        adormecido: 0,
        instavel: 0
      };

      const icons = {
        livre: "\u{1F7E2}",
        ocupado: "\u{1F535}",
        adormecido: "\u{1F319}",
        inst\u00e1vel: "\u{1F7E0}"
      };

      const lines = vips.map(vip => {
        counts[vip.status === "inst\u00e1vel" ? "instavel" : vip.status]++;
        return `${icons[vip.status]} *VIP${vip.vipId}* \u2014 ${vip.status.toUpperCase()}`;
      });

      await socket.sendMessage(from, {
        text:
          `\u{1F451} *ZUCKER CONTROL TOWER*\n\n` +
          lines.join("\n") +
          `\n\n${"\u2501".repeat(16)}\n` +
          `\u{1F7E2} Livres: ${counts.livre}\n` +
          `\u{1F535} Ocupados: ${counts.ocupado}\n` +
          `\u{1F319} Adormecidos: ${counts.adormecido}\n` +
          `\u{1F7E0} Inst\u00e1veis: ${counts.instavel}\n\n` +
          `Use */VipN* para consultar um VIP.`
      });

    } catch (error) {
      console.error("[CONTROL TOWER]", error.message);
      await socket.sendMessage(from, {
        text: `Falha ao consultar os VIPs: ${error.message}`
      });
    }

    return true;
  }

  if (/^\/codigovip5$/i.test(command)) {
    try {
      const vip = discoverVips().find(item => item.vipId === 5);

      if (!vip || !vip.cwd) {
        await socket.sendMessage(from, {
          text: "VIP5 nao foi encontrado."
        });
        return true;
      }

      const activationFile = path.join(
        vip.cwd,
        "zuckerbots-activation.json"
      );

      if (!fs.existsSync(activationFile)) {
        await socket.sendMessage(from, {
          text: "VIP5 nao possui codigo de ativacao pendente."
        });
        return true;
      }

      const activation = JSON.parse(
        fs.readFileSync(activationFile, "utf8")
      );

      const code = String(activation.code || "");
      const expiresAt = Date.parse(activation.expiresAt || "");

      if (
        !/^\d{6}$/.test(code) ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= Date.now()
      ) {
        try {
          fs.unlinkSync(activationFile);
        } catch {}

        await socket.sendMessage(from, {
          text: "O codigo de ativacao do VIP5 expirou ou e invalido."
        });
        return true;
      }

      const remaining = Math.max(
        1,
        Math.ceil((expiresAt - Date.now()) / 1000)
      );

      await socket.sendMessage(from, {
        text: "C\u00d3DIGO DE ATIVA\u00c7\u00c3O DO VIP5\n\n" +
          "C\u00f3digo: " + code +
          "\nTempo restante: " + remaining + " segundos\n\n" +
          "Digite este c\u00f3digo na \u00e1rea de ativa\u00e7\u00e3o do site."
      });

    } catch (error) {
      console.error("[CONTROL TOWER] VIP5 activation code error:", error);

      await socket.sendMessage(from, {
        text: "Could not read the VIP5 activation code."
      });
    }

    return true;
  }

  const detailMatch = command.match(/^\/vip(\d+)$/i);

  if (detailMatch) {
    const vipId = Number(detailMatch[1]);

    try {
      const vip = discoverVips().find(item => item.vipId === vipId);

      if (!vip) {
        await socket.sendMessage(from, {
          text: `VIP${vipId} n\u00e3o foi encontrado no PM2.`
        });
        return true;
      }

      await socket.sendMessage(from, {
        text:
          `\u{1F451} *ZUCKER CONTROL TOWER \u2014 VIP${vip.vipId}*\n\n` +
          `Estado: *${vip.status.toUpperCase()}*\n` +
          `Detalhe: ${vip.detail}\n` +
          `Cliente: ${vip.customerName || "Não identificado"}\n` +
          `WhatsApp: ${vip.whatsappNumber || "Não conectado"}\n` +
          `Processo: ${vip.name}\n` +
          `PM2 ID: ${vip.pm2Id}\n` +
          `PID: ${vip.pid || "\u2014"}\n` +
          `\u00daltimo heartbeat: ${vip.heartbeatAt || "N\u00e3o recebido"}`
      });

    } catch (error) {
      console.error("[CONTROL TOWER]", error.message);
      await socket.sendMessage(from, {
        text: `Falha ao consultar VIP${vipId}: ${error.message}`
      });
    }

    return true;
  }

  return false;
}
