// ==========================================================================
// supabase/functions/roteiro-marca-publico/index.ts
// ==========================================================================
// Endpoint público (auth: "none") chamado pela página /roteiro/?m=<codigo>:
// a página única da marca, com todos os roteiros dela e o briefing.
//
// SEGURANÇA: o acesso é protegido pelo código secreto (token) da linha de
// ugc_marca_paginas. Só quem tem o link lê. Devolve apenas o que a marca
// precisa ver: nome, logo, cor, briefing organizado e a lista de roteiros
// que NÃO estão como "Rascunho" (rascunho nunca aparece; "Entregue" aparece só pra consulta).
// Cada roteiro vem com o próprio código, pra página abrir o roteiro pelo
// mesmo caminho que já existe (roteiro-publico). Nunca devolve observações
// internas, valores, trabalho vinculado nem o rascunho.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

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

const chaveDe = (marca: unknown) => String(marca ?? "").trim().toLowerCase();

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (req.method !== "GET") return jsonResponse({ ok: false, error: "method not allowed" }, 405);

    const token = new URL(req.url).searchParams.get("m");
    if (!token) return jsonResponse({ ok: false, error: "link inválido" }, 400);

    const buscarPagina = (campos: string) =>
      ctx.supabaseAdmin.from("ugc_marca_paginas").select(campos).eq("token", token).maybeSingle();
    // identidade visual, referências e motions (roteiro-marca-kit.sql); sem o SQL, volta ao básico
    // deno-lint-ignore no-explicit-any
    let pagina: any = await buscarPagina("marca_chave, marca, logo_url, briefing, identidade_pdf_url, identidade_pdf_nome, referencias, motions");
    if (pagina.error?.code === "42703") pagina = await buscarPagina("marca_chave, marca, logo_url, briefing");
    if (pagina.error) {
      // token que não é um uuid válido (22P02) é só link errado
      if (pagina.error.code === "22P02") return jsonResponse({ ok: false, error: "link inválido" }, 404);
      return jsonResponse({ ok: false, error: pagina.error.message }, 500);
    }
    if (!pagina.data) return jsonResponse({ ok: false, error: "link inválido" }, 404);

    const todos = await ctx.supabaseAdmin
      .from("ugc_roteiros")
      .select("id, marca, produto, campanha, status, marca_cor, share_token, share_expira_em, ganchos, gancho_escolhido, created_at")
      .neq("status", "Rascunho")
      .order("created_at", { ascending: true });
    if (todos.error) return jsonResponse({ ok: false, error: todos.error.message }, 500);

    const agora = new Date();
    // deno-lint-ignore no-explicit-any
    const roteiros = ((todos.data || []) as any[]).filter(
      (r) => chaveDe(r.marca) === pagina.data.marca_chave && r.share_token,
    );

    // O link da marca não pode "morrer" sozinho: o link de cada roteiro vence em 30 dias,
    // então abrir a página da marca renova a validade dos roteiros que já vencem em menos de 7 dias.
    const quaseVencendo = roteiros
      .filter((r) => r.share_expira_em && new Date(r.share_expira_em).getTime() < agora.getTime() + 7 * 24 * 60 * 60 * 1000)
      .map((r) => r.id);
    if (quaseVencendo.length) {
      const novaValidade = new Date(agora.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const renovar = await ctx.supabaseAdmin.from("ugc_roteiros").update({ share_expira_em: novaValidade }).in("id", quaseVencendo);
      if (renovar.error) console.error("Erro ao renovar a validade dos roteiros:", renovar.error.message);
    }

    // quantas cenas cada roteiro tem e quantas a marca já aprovou
    const resumo: Record<string, { cenas: number; aprovadas: number }> = {};
    if (roteiros.length) {
      const cenas = await ctx.supabaseAdmin
        .from("ugc_roteiro_cenas")
        .select("roteiro_id, status_marca")
        .in("roteiro_id", roteiros.map((r) => r.id));
      if (!cenas.error) {
        // deno-lint-ignore no-explicit-any
        (cenas.data as any[]).forEach((c) => {
          const s = (resumo[c.roteiro_id] ||= { cenas: 0, aprovadas: 0 });
          s.cenas += 1;
          if (c.status_marca === "aprovada") s.aprovadas += 1;
        });
      }
    }

    const cor = roteiros.find((r) => r.marca_cor)?.marca_cor || null;
    return jsonResponse({
      ok: true,
      marca: pagina.data.marca,
      logo_url: pagina.data.logo_url,
      cor,
      briefing: pagina.data.briefing,
      identidade_pdf_url: pagina.data.identidade_pdf_url || null,
      identidade_pdf_nome: pagina.data.identidade_pdf_nome || null,
      referencias: Array.isArray(pagina.data.referencias) ? pagina.data.referencias : [],
      motions: Array.isArray(pagina.data.motions) ? pagina.data.motions : [],
      roteiros: roteiros.map((r, i) => {
        const gancho = Number.isInteger(r.gancho_escolhido) && Array.isArray(r.ganchos) ? r.ganchos[r.gancho_escolhido] || null : null;
        return {
          id: r.id,
          token: r.share_token,
          numero: i + 1,
          produto: r.produto,
          campanha: r.campanha,
          status: r.status,
          cenas: resumo[r.id]?.cenas || 0,
          aprovadas: resumo[r.id]?.aprovadas || 0,
          gancho_escolhido: gancho,
        };
      }),
    });
  }),
};
