// ==========================================================================
// supabase/functions/glup-push/index.ts
// ==========================================================================
// O "carteiro" dos avisos do GLUP (app de glow up da Bruna, em /glupbruna/).
// Dois jeitos de chamar:
//  1) pg_cron, a cada 1 minuto (protegido pelo mesmo segredo do push-avisos):
//     confere se algum aviso do GLUP está na hora (skincare da manhã, skincare
//     da noite, remédio e os lembretes de água em horários sorteados) e manda a
//     notificação push pra todos os aparelhos de glup_push_assinaturas.
//  2) O GLUP, logado como a dona da conta, com { acao: "testar" }: manda uma
//     notificação de teste na hora.
//
// Os horários ficam na tabela glup_config (linha única). Cada aviso enviado é
// anotado em glup_envios (chave única por dia), então nunca sai duas vezes.
//
// Segredos necessários (os mesmos do push-avisos): VAPID_PUBLIC_KEY,
// VAPID_PRIVATE_KEY, VAPID_SUBJECT e INSTAGRAM_AUTOMACAO_CRON_SECRET.
// Deploy com a verificação de JWT desligada (--no-verify-jwt), como o push-avisos.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";
import webpush from "web-push";
import { ehDono } from "../_shared/dono.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const FUSO = "America/Fortaleza";
// Se o relógio atrasar, ainda envia o aviso dentro desta folga (em minutos). Depois disso ele é descartado.
const FOLGA_MIN = 20;

const PADRAO = {
  skinManha: { on: true, hora: "08:00" },
  skinNoite: { on: true, hora: "19:30" },
  remedio: { on: true, hora: "12:00" },
  agua: { on: true, qtd: 5, inicio: "09:00", fim: "21:00" },
  cabelo: { on: true, hora: "09:00" },
  treino: { on: true, hora: "18:00" },
};

const TEXTOS_AGUA = [
  "Hora de beber água. Um golinho já ajuda.",
  "Sua garrafa está te esperando.",
  "Pausa rápida: água.",
  "Pele e cabelo agradecem um copo de água agora.",
  "Já bebeu água nessa última hora?",
  "Bora encher a garrafa e beber mais um pouco.",
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

interface Assinatura {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface Aviso {
  chave: string; // única por dia (ex.: skin-manha, agua-3)
  titulo: string;
  corpo: string;
  aba: string;
  minuto: number; // minuto do dia em que deve sair
}

// deno-lint-ignore no-explicit-any
async function enviarParaTodos(admin: any, assinaturas: Assinatura[], payload: Record<string, unknown>) {
  let enviadas = 0;
  let falhas = 0;
  const mortas: string[] = [];
  await Promise.all(
    assinaturas.map(async (a) => {
      try {
        await webpush.sendNotification(
          { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
          JSON.stringify(payload),
          { TTL: 1800, urgency: "high" },
        );
        enviadas++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404/410: o aparelho desfez a assinatura. Limpa pra não tentar de novo.
        if (status === 404 || status === 410) mortas.push(a.id);
        else {
          falhas++;
          console.error("Falha ao enviar push do GLUP:", status, (e as Error).message);
        }
      }
    }),
  );
  if (mortas.length) await admin.from("glup_push_assinaturas").delete().in("id", mortas);
  return { enviadas, falhas, removidas: mortas.length };
}

// Data (AAAA-MM-DD) e minuto do dia no fuso da Bruna.
function agoraNoFuso(d: Date) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => partes.find((p) => p.type === t)?.value ?? "00";
  return { dia: `${g("year")}-${g("month")}-${g("day")}`, minuto: Number(g("hour")) * 60 + Number(g("minute")) };
}

function paraMinutos(hhmm: unknown, padrao: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ""));
  const txt = m ? `${m[1]}:${m[2]}` : padrao;
  const [h, min] = txt.split(":").map(Number);
  return Math.min(23, h) * 60 + Math.min(59, min);
}

// Sorteador com semente: o mesmo dia sempre gera os mesmos horários, em qualquer rodada do relógio.
function sorteador(semente: string) {
  let h = 1779033703 ^ semente.length;
  for (let i = 0; i < semente.length; i++) {
    h = Math.imul(h ^ semente.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// deno-lint-ignore no-explicit-any
function montarAvisos(dia: string, cfg: any): Aviso[] {
  const c = { ...PADRAO, ...(cfg || {}) };
  const avisos: Aviso[] = [];
  if (c.skinManha?.on) {
    avisos.push({
      chave: "skin-manha",
      titulo: "Skincare da manhã",
      corpo: "Sabonete, hidratante e protetor solar. Não esquece o protetor.",
      aba: "pele",
      minuto: paraMinutos(c.skinManha.hora, "08:00"),
    });
  }
  if (c.skinNoite?.on) {
    avisos.push({
      chave: "skin-noite",
      titulo: "Skincare da noite",
      corpo: "Limpe o rosto, use o ácido do dia e hidrate. O plano da noite está no GLUP.",
      aba: "pele",
      minuto: paraMinutos(c.skinNoite.hora, "19:30"),
    });
  }
  if (c.remedio?.on) {
    avisos.push({
      chave: "remedio",
      titulo: "Hora do remédio",
      corpo: "Já tomou o remédio de hoje?",
      aba: "hoje",
      minuto: paraMinutos(c.remedio.hora, "12:00"),
    });
  }
  // Cabelo: o GLUP grava em c.cabelo.plano o que é a lavagem de cada dia (null = sem aviso, ex.: já lavou).
  if (c.cabelo?.on) {
    const p = c.cabelo.plano?.[dia];
    if (p !== null) {
      avisos.push({
        chave: "cabelo",
        titulo: "Lavagem do dia",
        corpo: typeof p === "string"
          ? `Hoje é dia de ${p}. Abra o GLUP para ver os produtos e o passo a passo.`
          : "Hora de cuidar do cabelo. Veja a lavagem do dia no GLUP.",
        aba: "cabelo",
        minuto: paraMinutos(c.cabelo.hora, "09:00"),
      });
    }
  }
  // Treino: só nos dias que o GLUP gravou em c.treino.plano.
  if (c.treino?.on) {
    const t = c.treino.plano?.[dia];
    if (t && typeof t === "object") {
      avisos.push({
        chave: "treino",
        titulo: "Hora do treino",
        corpo: `Hoje é o ${t.n}: ${String(t.f || "").toLowerCase()}, cerca de ${Number(t.m) || 20} min. No seu ritmo, e pare se cansar.`,
        aba: "treino",
        minuto: paraMinutos(c.treino.hora, "18:00"),
      });
    }
  }
  // Notificações criadas por ela no GLUP (título, mensagem, hora e dias da semana).
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
  const ABAS = ["hoje", "cabelo", "pele", "agua", "sono", "treino"];
  if (Array.isArray(c.custom)) {
    for (const n of c.custom.slice(0, 30)) {
      if (!n || !n.on || !Array.isArray(n.dias) || !n.dias.includes(dow)) continue;
      const id = String(n.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 24);
      if (!id) continue;
      avisos.push({
        chave: `custom-${id}`,
        titulo: String(n.titulo || "GLUP").slice(0, 60),
        corpo: String(n.corpo || "Lembrete do GLUP").slice(0, 140),
        aba: ABAS.includes(n.aba) ? n.aba : "hoje",
        minuto: paraMinutos(n.hora, "10:00"),
      });
    }
  }
  if (c.agua?.on) {
    const qtd = Math.max(1, Math.min(12, Math.round(Number(c.agua.qtd) || 5)));
    const ini = paraMinutos(c.agua.inicio, "09:00");
    const fim = Math.max(ini + 30, paraMinutos(c.agua.fim, "21:00"));
    const fatia = (fim - ini) / qtd;
    const margem = Math.min(15, fatia / 4);
    const rnd = sorteador(`glup-agua-${dia}`);
    for (let i = 0; i < qtd; i++) {
      let minuto = Math.round(ini + i * fatia + margem + rnd() * (fatia - 2 * margem));
      // Não deixa a água cair colada em outro aviso (menos de 10 minutos): empurra um pouco.
      if (avisos.some((o) => !o.chave.startsWith("agua-") && Math.abs(o.minuto - minuto) < 10)) minuto += 12;
      avisos.push({
        chave: `agua-${i + 1}`,
        titulo: "Hora de beber água",
        corpo: TEXTOS_AGUA[Math.floor(rnd() * TEXTOS_AGUA.length)],
        aba: "agua",
        minuto,
      });
    }
  }
  return avisos;
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

    const admin = ctx.supabaseAdmin;
    const authHeader = req.headers.get("Authorization") || "";
    const segredoCron = Deno.env.get("INSTAGRAM_AUTOMACAO_CRON_SECRET") ?? "";
    const ehCron = !!segredoCron && authHeader === `Bearer ${segredoCron}`;
    if (!ehCron && !(await ehDono(req, admin))) return jsonResponse({ ok: false, error: "unauthorized" }, 401);

    const publica = Deno.env.get("VAPID_PUBLIC_KEY");
    const privada = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!publica || !privada) return jsonResponse({ ok: false, error: "vapid_nao_configurado" }, 500);
    webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "https://brunamedeiros.com", publica, privada);

    let corpo: { acao?: string } = {};
    try {
      corpo = await req.json();
    } catch (_e) {
      /* o cron manda corpo vazio */
    }

    try {
      const { data: assinaturas, error: erroAss } = await admin.from("glup_push_assinaturas").select("id, endpoint, p256dh, auth");
      if (erroAss) throw erroAss;
      const lista = (assinaturas || []) as Assinatura[];

      if (!ehCron && corpo.acao === "testar") {
        if (lista.length === 0) return jsonResponse({ ok: true, aparelhos: 0, enviadas: 0 });
        const r = await enviarParaTodos(admin, lista, {
          titulo: "Teste do GLUP",
          corpo: "Deu certo! Os avisos vão chegar assim no seu celular.",
          tag: "glup-teste",
          url: "/glupbruna/",
        });
        return jsonResponse({ ok: true, aparelhos: lista.length, ...r });
      }

      // Rotina do relógio: sem aparelho cadastrado não tem pra quem enviar.
      if (lista.length === 0) return jsonResponse({ ok: true, aparelhos: 0, enviados: 0 });

      const { dia, minuto } = agoraNoFuso(new Date());
      const { data: linhaCfg } = await admin.from("glup_config").select("config").eq("id", 1).maybeSingle();
      const avisos = montarAvisos(dia, linhaCfg?.config);

      // Faxina leve: apaga o histórico de envios com mais de 7 dias, uma vez por hora.
      if (minuto % 60 === 7) {
        await admin.from("glup_envios").delete().lt("enviado_em", new Date(Date.now() - 7 * 86400000).toISOString());
      }

      let enviados = 0;
      for (const a of avisos) {
        if (minuto < a.minuto || minuto > a.minuto + FOLGA_MIN) continue;
        const chave = `${dia}|${a.chave}`;
        // Reserva o aviso. Se já existe (duas rodadas se cruzaram, ou já foi enviado), pula.
        const { error: erroRes } = await admin.from("glup_envios").insert({ chave });
        if (erroRes) {
          if ((erroRes as { code?: string }).code === "23505") continue;
          throw erroRes;
        }
        const r = await enviarParaTodos(admin, lista, {
          titulo: a.titulo,
          corpo: a.corpo,
          tag: `glup-${a.chave}`,
          url: `/glupbruna/?aba=${a.aba}`,
        });
        if (r.enviadas > 0) enviados++;
        // Nenhum aparelho recebeu por falha de envio (não por assinatura morta): libera pra tentar no próximo minuto.
        else if (r.falhas > 0) await admin.from("glup_envios").delete().eq("chave", chave);
      }

      return jsonResponse({ ok: true, aparelhos: lista.length, enviados });
    } catch (e) {
      console.error("Erro no glup-push:", e);
      return jsonResponse({ ok: false, error: (e as Error).message }, 500);
    }
  }),
};
