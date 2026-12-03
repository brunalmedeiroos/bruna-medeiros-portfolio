// ==========================================================================
// supabase/functions/interesse-portfolio/index.ts
// ==========================================================================
// Endpoint público do formulário de interesse em brunamedeiros.com/portfolios.
// Cria o cartão na aba Clientes (etapa "conversa") e agenda um aviso no celular
// (painel_avisos, enviado pela push-avisos em até 1 minuto). Quem preenche nunca
// lê nada do banco: a resposta é só ok ou erro.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";
import { chaveWhats, validarInteresse } from "./validar.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// Trava simples contra enxurrada de envios falsos.
const MAXIMO_POR_HORA = 15;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

function diaBrasilia(): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza" }).format(new Date());
}

// deno-lint-ignore no-explicit-any
async function avisar(admin: any, chave: string, titulo: string, corpo: string) {
  const { error } = await admin
    .from("painel_avisos")
    .upsert({ chave, titulo, corpo, quando: new Date().toISOString(), ativo: true }, { onConflict: "chave", ignoreDuplicates: true });
  // Falha no aviso não derruba o cartão, que já foi salvo.
  if (error) console.error("Erro ao criar aviso de interesse:", error);
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "method not allowed" }, 405);

    let dados: Record<string, unknown>;
    try {
      const bruto = await req.text();
      if (bruto.length > 2000) return jsonResponse({ ok: false, error: "grande demais" }, 413);
      dados = JSON.parse(bruto);
      if (!dados || typeof dados !== "object") throw new Error("formato");
    } catch {
      return jsonResponse({ ok: false, error: "JSON inválido" }, 400);
    }

    // Campo escondido que só robô preenche.
    if (dados.empresa) return jsonResponse({ ok: true });

    const resultado = validarInteresse(dados);
    if ("erro" in resultado) return jsonResponse({ ok: false, error: resultado.erro }, 400);
    const i = resultado.interesse;
    const admin = ctx.supabaseAdmin;
    const resumo = `${i.planoEscolhido} · ${i.modelo ?? "modelo a escolher"}`;

    try {
      const umaHora = new Date(Date.now() - 3600 * 1000).toISOString();
      const { count, error: erroConta } = await admin
        .from("clientes")
        .select("id", { count: "exact", head: true })
        .eq("dados_prompt->>origem", "pagina_vendas")
        .gte("created_at", umaHora);
      if (erroConta) throw erroConta;
      if ((count ?? 0) >= MAXIMO_POR_HORA) return jsonResponse({ ok: false, error: "muitos envios" }, 429);

      // Mesmo WhatsApp já cadastrado: não duplica nem altera a ficha, só avisa.
      const { data: existentes, error: erroBusca } = await admin
        .from("clientes")
        .select("id, nome, contato_whatsapp")
        .not("contato_whatsapp", "is", null);
      if (erroBusca) throw erroBusca;
      const chave = chaveWhats(i.whatsapp);
      const repetida = chave && (existentes || []).find((c: { contato_whatsapp: string }) => chaveWhats(c.contato_whatsapp) === chave);
      if (repetida) {
        await avisar(admin, `interesse-de-novo:${repetida.id}:${diaBrasilia()}`, `${repetida.nome} preencheu de novo`, `Página de vendas: ${resumo}.`);
        return jsonResponse({ ok: true });
      }

      const { data: novo, error } = await admin
        .from("clientes")
        .insert({
          nome: i.nome,
          instagram: i.arroba,
          contato_whatsapp: i.whatsapp,
          plano: i.plano,
          template_escolhido: i.modelo,
          status: "Negociando",
          etapa: "conversa",
          observacoes: `Veio da página de vendas em ${diaBrasilia()}. Escolheu: ${resumo}.`,
          dados_prompt: { origem: "pagina_vendas", personalizado: i.personalizado, lista_espera: i.listaEspera },
        })
        .select("id")
        .single();
      if (error) throw error;

      await avisar(admin, `interesse:${novo.id}`, `Interesse novo: ${i.nome}`, `${resumo}. Está na aba Clientes.`);
      return jsonResponse({ ok: true });
    } catch (e) {
      console.error("Erro no interesse-portfolio:", e);
      return jsonResponse({ ok: false, error: "falha ao salvar" }, 500);
    }
  }),
};
