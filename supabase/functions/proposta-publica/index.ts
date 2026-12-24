// ==========================================================================
// supabase/functions/proposta-publica/index.ts
// ==========================================================================
// Endpoint público (auth: "none") chamado pela página /proposta/?p=<codigo>.
// SEGURANÇA: só quem tem o código secreto (token) da proposta lê. Devolve o
// conteúdo da proposta, o nome e a logo da marca. Quando a proposta é para
// plataforma, o investimento nunca sai daqui, mesmo que esteja preenchido.

// Endereços completos: assim a função publica até colando só este arquivo no painel do Supabase.
import "jsr:@supabase/functions-js@^2/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (req.method !== "GET") return jsonResponse({ ok: false, error: "method not allowed" }, 405);

    const token = new URL(req.url).searchParams.get("p");
    if (!token) return jsonResponse({ ok: false, error: "link inválido" }, 400);

    const r = await ctx.supabaseAdmin
      .from("ugc_propostas")
      .select("id, marca_chave, marca, titulo, tipo, dados, aberturas")
      .eq("token", token)
      .maybeSingle();
    if (r.error) {
      if (r.error.code === "22P02") return jsonResponse({ ok: false, error: "link inválido" }, 404);
      return jsonResponse({ ok: false, error: r.error.message }, 500);
    }
    if (!r.data) return jsonResponse({ ok: false, error: "link inválido" }, 404);
    // deno-lint-ignore no-explicit-any
    const p: any = r.data;

    const pg = await ctx.supabaseAdmin.from("ugc_marca_paginas").select("logo_url").eq("marca_chave", p.marca_chave).maybeSingle();
    const logo = !pg.error && pg.data ? pg.data.logo_url || null : null;

    // best-effort: conta a abertura pra aparecer no painel
    const { error: erroConta } = await ctx.supabaseAdmin
      .from("ugc_propostas")
      .update({ aberturas: (p.aberturas || 0) + 1, ultima_abertura: new Date().toISOString() })
      .eq("id", p.id);
    if (erroConta) console.error("Erro ao contar a abertura da proposta:", erroConta.message);

    const dados = { ...(p.dados || {}) };
    if (p.tipo === "plataforma") {
      delete dados.investimento_itens;
      delete dados.valor;
      delete dados.pagamento;
    }
    return jsonResponse({ ok: true, proposta: { marca: p.marca, titulo: p.titulo, tipo: p.tipo, logo_url: logo, dados } });
  }),
};
