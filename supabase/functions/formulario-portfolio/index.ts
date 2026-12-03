// ==========================================================================
// supabase/functions/formulario-portfolio/index.ts
// ==========================================================================
// Formulário completo do portfólio (brunamedeiros.com/portfolios/formulario/?c=<link>).
// O código do link fica em clientes.dados_prompt.form_token e é criado pelo painel.
// Quem tem o link só enxerga o próprio nome, @, contato, plano e modelo, e envia
// as respostas uma única vez. Nada mais do banco é devolvido.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";
import { montarAtualizacao, validarRespostas } from "./validar.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "method not allowed" }, 405);

    let corpo: Record<string, unknown>;
    try {
      const bruto = await req.text();
      if (bruto.length > 80000) return jsonResponse({ ok: false, error: "grande demais" }, 413);
      corpo = JSON.parse(bruto);
      if (!corpo || typeof corpo !== "object") throw new Error("formato");
    } catch {
      return jsonResponse({ ok: false, error: "JSON inválido" }, 400);
    }

    const token = typeof corpo.token === "string" ? corpo.token : "";
    if (!/^[a-f0-9]{32}$/.test(token)) return jsonResponse({ ok: false, error: "link inválido" }, 404);

    const admin = ctx.supabaseAdmin;
    try {
      const { data: ficha, error } = await admin
        .from("clientes")
        .select("id, nome, instagram, contato_email, contato_whatsapp, plano, template_escolhido, etapa, data_entrega, respostas_formulario, respostas_privado, dados_prompt")
        .eq("dados_prompt->>form_token", token)
        .maybeSingle();
      if (error) throw error;
      if (!ficha) return jsonResponse({ ok: false, error: "link inválido" }, 404);
      const enviado = !!ficha.dados_prompt?.form_enviado_em;

      if (corpo.acao === "abrir") {
        if (enviado) return jsonResponse({ ok: true, enviado: true });
        return jsonResponse({
          ok: true,
          cliente: {
            nome: ficha.nome,
            instagram: ficha.instagram || "",
            email: ficha.contato_email || "",
            whatsapp: ficha.contato_whatsapp || "",
            plano: ficha.plano || "",
            modelo: ficha.template_escolhido || "",
          },
        });
      }

      if (corpo.acao !== "enviar") return jsonResponse({ ok: false, error: "ação inválida" }, 400);
      if (enviado) return jsonResponse({ ok: false, error: "já enviado" }, 409);

      const resultado = validarRespostas((corpo.respostas ?? {}) as Record<string, unknown>);
      if ("erro" in resultado) return jsonResponse({ ok: false, error: resultado.erro }, 400);

      const agora = new Date();
      // O filtro no update garante um envio só, mesmo com dois toques no botão.
      const { data: gravadas, error: erroGravar } = await admin
        .from("clientes")
        .update(montarAtualizacao(ficha, resultado.respostas, agora))
        .eq("id", ficha.id)
        .is("dados_prompt->>form_enviado_em", null)
        .select("id");
      if (erroGravar) throw erroGravar;
      if (!gravadas?.length) return jsonResponse({ ok: false, error: "já enviado" }, 409);

      const { error: erroAviso } = await admin.from("painel_avisos").upsert(
        {
          chave: `formulario:${ficha.id}:${agora.getTime()}`,
          titulo: `${ficha.nome} enviou o formulário`,
          corpo: "As respostas já estão na ficha, em Clientes.",
          quando: agora.toISOString(),
          ativo: true,
        },
        { onConflict: "chave", ignoreDuplicates: true },
      );
      if (erroAviso) console.error("Erro ao criar aviso do formulário:", erroAviso);
      return jsonResponse({ ok: true });
    } catch (e) {
      console.error("Erro no formulario-portfolio:", e);
      return jsonResponse({ ok: false, error: "falha no servidor" }, 500);
    }
  }),
};
