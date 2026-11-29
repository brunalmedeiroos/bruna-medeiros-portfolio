// ==========================================================================
// supabase/functions/roteiro-responder/index.ts
// ==========================================================================
// Endpoint público (auth: "none") usado pela ficha em /roteiro/ pra marca:
// escolher o gancho, aprovar uma cena, comentar e sugerir outro texto.
//
// SEGURANÇA: só age se id+token baterem com um roteiro de link ainda válido,
// e só consegue mexer nisto: o gancho escolhido daquele roteiro, a situação
// das cenas DAQUELE roteiro e novas linhas em ugc_roteiro_respostas. Nunca
// altera texto de cena nem qualquer outro dado.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_RESPOSTAS_POR_ROTEIRO = 200;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "method not allowed" }, 405);

    // deno-lint-ignore no-explicit-any
    let body: any;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ ok: false, error: "corpo inválido" }, 400);
    }

    const id = String(body?.id || "");
    const token = String(body?.token || "");
    const tipo = String(body?.tipo || "");
    if (!UUID.test(id) || !UUID.test(token)) return jsonResponse({ ok: false, error: "link inválido" }, 400);
    if (!["gancho", "aprovar", "desaprovar", "comentario", "sugestao"].includes(tipo)) {
      return jsonResponse({ ok: false, error: "pedido inválido" }, 400);
    }

    const db = ctx.supabaseAdmin;
    // deno-lint-ignore no-explicit-any
    const { data: roteiro, error } = await (db.from("ugc_roteiros") as any)
      .select("share_token, share_expira_em, modelo_blocos, ganchos, status, marca")
      .eq("id", id)
      .maybeSingle();

    if (error) return jsonResponse({ ok: false, error: "erro ao ler o roteiro" }, 500);
    if (!roteiro || roteiro.share_token !== token) return jsonResponse({ ok: false, error: "link inválido" }, 404);
    if (roteiro.share_expira_em && new Date(roteiro.share_expira_em) < new Date()) {
      return jsonResponse({ ok: false, error: "link expirado" }, 410);
    }
    if (!roteiro.modelo_blocos || roteiro.status === "Entregue") {
      return jsonResponse({ ok: false, error: "este roteiro não recebe mais respostas" }, 409);
    }

    if (tipo === "gancho") {
      const escolha = body.gancho === null ? null : Number(body.gancho);
      const ganchos: string[] = roteiro.ganchos || [];
      if (escolha !== null && !(Number.isInteger(escolha) && escolha >= 0 && escolha <= 2 && (ganchos[escolha] || "").trim())) {
        return jsonResponse({ ok: false, error: "gancho inválido" }, 400);
      }
      // deno-lint-ignore no-explicit-any
      const { error: erro } = await (db.from("ugc_roteiros") as any).update({ gancho_escolhido: escolha }).eq("id", id);
      if (erro) return jsonResponse({ ok: false, error: "não deu pra salvar" }, 500);
      return jsonResponse({ ok: true, gancho: escolha });
    }

    const cenaId = String(body.cena_id || "");
    if (!UUID.test(cenaId)) return jsonResponse({ ok: false, error: "cena inválida" }, 400);
    // a cena tem que ser deste roteiro
    // deno-lint-ignore no-explicit-any
    const { data: cena } = await (db.from("ugc_roteiro_cenas") as any)
      .select("id, status_marca")
      .eq("id", cenaId)
      .eq("roteiro_id", id)
      .maybeSingle();
    if (!cena) return jsonResponse({ ok: false, error: "cena não encontrada" }, 404);

    let resposta = null;
    let situacao: string | null = cena.status_marca;

    if (tipo === "aprovar") situacao = "aprovada";
    else if (tipo === "desaprovar") situacao = cena.status_marca === "aprovada" ? null : cena.status_marca;
    else {
      const texto = String(body.texto || "").trim();
      const autor = String(body.autor || "").trim().slice(0, 100) || null;
      if (!texto) return jsonResponse({ ok: false, error: "mensagem vazia" }, 400);
      if (texto.length > 2000) return jsonResponse({ ok: false, error: "mensagem muito longa" }, 400);
      // deno-lint-ignore no-explicit-any
      const { count } = await (db.from("ugc_roteiro_respostas") as any)
        .select("id", { count: "exact", head: true })
        .eq("roteiro_id", id);
      if ((count || 0) >= MAX_RESPOSTAS_POR_ROTEIRO) return jsonResponse({ ok: false, error: "limite de respostas atingido" }, 429);
      // deno-lint-ignore no-explicit-any
      const { data, error: erro } = await (db.from("ugc_roteiro_respostas") as any)
        .insert({ roteiro_id: id, cena_id: cenaId, tipo, texto, autor })
        .select("cena_id, tipo, texto, autor, created_at")
        .single();
      if (erro) return jsonResponse({ ok: false, error: "não deu pra salvar" }, 500);
      resposta = data;
      situacao = "ajuste";
    }

    // deno-lint-ignore no-explicit-any
    const { error: erroCena } = await (db.from("ugc_roteiro_cenas") as any)
      .update({ status_marca: situacao })
      .eq("id", cenaId)
      .eq("roteiro_id", id);
    if (erroCena) return jsonResponse({ ok: false, error: "não deu pra salvar" }, 500);

    // acerta o status do roteiro e o checklist da campanha (roteiro-respostas.sql)
    // deno-lint-ignore no-explicit-any
    const { error: erroStatus } = await (db as any).rpc("ugc_recalcular_status_roteiro", { p_roteiro_id: id });
    if (erroStatus) console.error("Erro ao recalcular o status do roteiro:", erroStatus.message);

    // pediu ajuste: agenda o aviso no celular dela (a função push-avisos envia em até 1 minuto)
    if (resposta) {
      // deno-lint-ignore no-explicit-any
      const { error: erroAviso } = await (db.from("painel_avisos") as any).upsert(
        {
          chave: `roteiro:${id}`,
          titulo: `Pediram ajuste no roteiro da ${roteiro.marca || "marca sem nome"}`,
          corpo: "Toque pra abrir o roteiro.",
          quando: new Date().toISOString(),
          ativo: true,
          enviado_em: null,
        },
        { onConflict: "chave" },
      );
      if (erroAviso) console.error("Erro ao agendar o aviso:", erroAviso.message);
    }

    return jsonResponse({ ok: true, situacao, resposta });
  }),
};
