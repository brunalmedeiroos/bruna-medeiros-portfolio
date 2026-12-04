// ==========================================================================
// supabase/functions/formulario-portfolio/index.ts
// ==========================================================================
// Formulário completo do portfólio (brunamedeiros.com/portfolios/formulario/?c=<link>).
// O código do link fica em clientes.dados_prompt.form_token e é criado pelo painel.
// Quem tem o link só enxerga o próprio nome, @, contato, plano e modelo, e envia
// as respostas uma única vez. Nada mais do banco é devolvido.
//
// Link de presente (...formulario/?p=<código>): não existe ficha ainda. No envio a
// função cria a ficha sozinha, até acabarem as vagas definidas no painel.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";
import { chaveWhats, lerPresente, montarAtualizacao, montarPresente, validarRespostas } from "./validar.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

// deno-lint-ignore no-explicit-any
async function avisar(admin: any, chave: string, titulo: string, agora: Date) {
  const { error } = await admin.from("painel_avisos").upsert(
    { chave, titulo, corpo: "As respostas já estão na ficha, em Clientes.", quando: agora.toISOString(), ativo: true },
    { onConflict: "chave", ignoreDuplicates: true },
  );
  if (error) console.error("Erro ao criar aviso do formulário:", error);
}

const COLUNAS = "id, nome, instagram, contato_email, contato_whatsapp, plano, template_escolhido, etapa, data_entrega, pagamento1_pago, observacoes, respostas_formulario, respostas_privado, dados_prompt";

// deno-lint-ignore no-explicit-any
async function tratarPresente(admin: any, codigo: string, corpo: Record<string, unknown>) {
  const { data: texto, error } = await admin.from("clientes_textos").select("valor").eq("chave", "presente_link").maybeSingle();
  if (error) throw error;
  const presente = lerPresente(texto?.valor);
  if (!presente || presente.codigo !== codigo) return jsonResponse({ ok: false, error: "link inválido" }, 404);

  const { count, error: erroConta } = await admin
    .from("clientes")
    .select("id", { count: "exact", head: true })
    .eq("dados_prompt->>presente_codigo", codigo);
  if (erroConta) throw erroConta;
  const esgotado = (count ?? 0) >= presente.vagas;

  if (corpo.acao === "abrir") return jsonResponse({ ok: true, esgotado, presente: { plano: presente.plano } });
  if (corpo.acao !== "enviar") return jsonResponse({ ok: false, error: "ação inválida" }, 400);

  const resultado = validarRespostas({ ...(corpo.respostas ?? {}) as Record<string, unknown>, plano: presente.plano });
  if ("erro" in resultado) return jsonResponse({ ok: false, error: resultado.erro }, 400);
  const r = resultado.respostas;

  // Mesmo WhatsApp: quem já enviou não duplica; quem só tinha deixado o interesse
  // (ficha em conversa, sem pagamento) tem a própria ficha completada.
  const chave = chaveWhats(r.whatsapp);
  const { data: existentes, error: erroBusca } = await admin.from("clientes").select(COLUNAS).not("contato_whatsapp", "is", null);
  if (erroBusca) throw erroBusca;
  // deno-lint-ignore no-explicit-any
  const mesmas = chave ? (existentes || []).filter((c: any) => chaveWhats(c.contato_whatsapp) === chave) : [];
  // deno-lint-ignore no-explicit-any
  if (mesmas.some((c: any) => c.dados_prompt?.presente_codigo === codigo)) return jsonResponse({ ok: false, error: "já enviado" }, 409);
  if (esgotado) return jsonResponse({ ok: false, error: "sem vagas" }, 410);
  // deno-lint-ignore no-explicit-any
  const aberta = mesmas.find((c: any) => c.etapa === "conversa" && !c.pagamento1_pago && !c.dados_prompt?.form_enviado_em);

  const agora = new Date();
  const linha = montarPresente(aberta ?? null, r, agora, presente);
  let id = aberta?.id;
  if (aberta) {
    const { data: gravadas, error: erroGravar } = await admin
      .from("clientes").update(linha).eq("id", id).is("dados_prompt->>form_enviado_em", null).select("id");
    if (erroGravar) throw erroGravar;
    if (!gravadas?.length) return jsonResponse({ ok: false, error: "já enviado" }, 409);
  } else {
    const { data: nova, error: erroCriar } = await admin.from("clientes").insert({ nome: r.nome, ...linha }).select("id").single();
    if (erroCriar) throw erroCriar;
    id = nova.id;
  }
  await avisar(admin, `presente:${id}:${agora.getTime()}`, `${r.nome} enviou o formulário do presente`, agora);
  return jsonResponse({ ok: true });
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

    const presente = typeof corpo.presente === "string" ? corpo.presente : "";
    if (presente) {
      if (!/^[a-f0-9]{32}$/.test(presente)) return jsonResponse({ ok: false, error: "link inválido" }, 404);
      try {
        return await tratarPresente(ctx.supabaseAdmin, presente, corpo);
      } catch (e) {
        console.error("Erro no formulario-portfolio (presente):", e);
        return jsonResponse({ ok: false, error: "falha no servidor" }, 500);
      }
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
