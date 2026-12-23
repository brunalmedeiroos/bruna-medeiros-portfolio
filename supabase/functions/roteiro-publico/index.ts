// ==========================================================================
// supabase/functions/roteiro-publico/index.ts
// ==========================================================================
// Endpoint público (auth: "none") chamado pela página /roteiro/ do site pra
// mostrar um roteiro específico pra marca aprovar, sem exigir login.
//
// SEGURANÇA: o acesso é protegido pelo "share_token" (uuid aleatório) que
// mora na própria linha de ugc_roteiros — só quem tem o link (id + token)
// consegue ler, e só enquanto share_expira_em não tiver passado. O select
// abaixo lista explicitamente cada coluna retornada (nunca "select *") e
// nunca devolve o share_token, share_expira_em, observações internas ou o
// trabalho_id vinculado — só o que a marca precisa ver pra aprovar.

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

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
    if (req.method !== "GET") return jsonResponse({ ok: false, error: "method not allowed" }, 405);

    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    const token = url.searchParams.get("token");
    if (!id || !token) return jsonResponse({ ok: false, error: "link inválido" }, 400);

    // Lista explícita do que a marca pode ver. NUNCA incluir rascunho, observações,
    // objetivo, trabalho vinculado nem o token.
    const CAMPOS = "marca, produto, campanha, tipo_conteudo, duracao_prevista, conteudo, marca_cor, moodboard_imagens, conceito, direcao_cenario, direcao_luz, direcao_figurino, direcao_edicao, cores, share_token, share_expira_em";
    const CAMPOS_FICHA_BASE = CAMPOS + ", formato_video, formatos, tags_conceito, ganchos, modelo_blocos, status, gancho_escolhido";
    // roteiro pronto em PDF (roteiro-marca-e-pdf.sql)
    const CAMPOS_FICHA_PDF = CAMPOS_FICHA_BASE + ", roteiro_pdf_url, roteiro_pdf_nome";
    // textos em inglês (roteiro-marca-kit.sql)
    const CAMPOS_FICHA_EN = CAMPOS_FICHA_PDF + ", textos_en";
    // pontos a alinhar (roteiro-pontos-alinhar.sql)
    const CAMPOS_FICHA_PONTOS = CAMPOS_FICHA_EN + ", pontos_alinhar";
    // tela de cada gancho (roteiro-gancho-tela.sql)
    const CAMPOS_FICHA_TELA = CAMPOS_FICHA_PONTOS + ", ganchos_tela";
    // onde o vídeo vai rodar (roteiro-destino.sql)
    const CAMPOS_FICHA = CAMPOS_FICHA_TELA + ", destino";
    const buscarRoteiro = (campos: string) => ctx.supabaseAdmin.from("ugc_roteiros").select(campos).eq("id", id).maybeSingle();

    let resposta = await buscarRoteiro(CAMPOS_FICHA);
    // coluna que ainda não existe no banco (42703): mostra como antes em vez de quebrar o link
    if (resposta.error?.code === "42703") resposta = await buscarRoteiro(CAMPOS_FICHA_TELA);
    if (resposta.error?.code === "42703") resposta = await buscarRoteiro(CAMPOS_FICHA_PONTOS);
    if (resposta.error?.code === "42703") resposta = await buscarRoteiro(CAMPOS_FICHA_EN);
    if (resposta.error?.code === "42703") resposta = await buscarRoteiro(CAMPOS_FICHA_PDF);
    if (resposta.error?.code === "42703") resposta = await buscarRoteiro(CAMPOS_FICHA_BASE);
    if (resposta.error?.code === "42703") resposta = await buscarRoteiro(CAMPOS);
    // deno-lint-ignore no-explicit-any
    const roteiro = resposta.data as any;
    const error = resposta.error;

    if (error) return jsonResponse({ ok: false, error: error.message }, 500);
    if (!roteiro || roteiro.share_token !== token) return jsonResponse({ ok: false, error: "link inválido" }, 404);
    if (roteiro.share_expira_em && new Date(roteiro.share_expira_em) < new Date()) {
      return jsonResponse({ ok: false, error: "link expirado" }, 410);
    }

    const CENAS = "ordem, fala, o_que_fazer, tipo_cena, descricao_cena, faixa_tempo, funcao_cena, referencias_imagens";
    const buscarCenas = (campos: string) => ctx.supabaseAdmin.from("ugc_roteiro_cenas").select(campos).eq("roteiro_id", id).order("ordem", { ascending: true });
    // intenção de cada cena (roteiro-cena-intencao.sql); sem o SQL, volta ao básico
    let respostaCenas = await buscarCenas(CENAS + ", id, enquadramento, broll, texto_tela, status_marca, intencao");
    if (respostaCenas.error?.code === "42703") respostaCenas = await buscarCenas(CENAS + ", id, enquadramento, broll, texto_tela, status_marca");
    // sem roteiro-respostas.sql a ficha aparece só pra leitura
    let respostasAtivas = !respostaCenas.error;
    if (respostaCenas.error?.code === "42703") respostaCenas = await buscarCenas(CENAS + ", id, enquadramento, broll, texto_tela");
    if (respostaCenas.error?.code === "42703") respostaCenas = await buscarCenas(CENAS);
    const cenas = respostaCenas.data;
    const erroCenas = respostaCenas.error;

    if (erroCenas) return jsonResponse({ ok: false, error: erroCenas.message }, 500);

    // o que a própria marca já respondeu neste roteiro
    let respostas: unknown[] = [];
    if (respostasAtivas) {
      const buscarRespostas = (campos: string) =>
        ctx.supabaseAdmin.from("ugc_roteiro_respostas").select(campos).eq("roteiro_id", id).order("created_at", { ascending: true });
      // as respostas da Bruna (roteiro-respostas-bruna.sql) vêm com id e resposta_a; sem o SQL, volta ao básico
      // deno-lint-ignore no-explicit-any
      let r: any = await buscarRespostas("id, cena_id, tipo, texto, autor, created_at, resposta_a");
      if (r.error?.code === "42703") r = await buscarRespostas("cena_id, tipo, texto, autor, created_at");
      if (r.error) respostasAtivas = false;
      else respostas = r.data || [];
    }

    // Best-effort: registra que a marca abriu o link, pra Bruna ver isso no
    // painel. Se falhar, não impede a marca de ver o roteiro.
    const { error: erroVisualizacao } = await ctx.supabaseAdmin
      .from("ugc_roteiro_visualizacoes")
      .insert({ roteiro_id: id });
    if (erroVisualizacao) console.error("Erro ao registrar visualização do roteiro:", erroVisualizacao.message);

    // quando a marca apertou o botão final (roteiro-envio-final.sql). Sem o SQL, só fica de fora.
    let envio: unknown = null;
    {
      const r = await ctx.supabaseAdmin
        .from("ugc_roteiros")
        .select("marca_envio_em, marca_envio_tipo, marca_envio_autor")
        .eq("id", id)
        .maybeSingle();
      if (!r.error && r.data?.marca_envio_em) envio = { em: r.data.marca_envio_em, tipo: r.data.marca_envio_tipo, autor: r.data.marca_envio_autor };
    }

    // gancho escolhido no envio e pedido de gancho extra (roteiro-etapa3.sql). Sem o SQL, só ficam de fora.
    let gancho_extra_em: string | null = null;
    {
      const r = await ctx.supabaseAdmin.from("ugc_roteiros").select("marca_envio_gancho, gancho_extra_em").eq("id", id).maybeSingle();
      if (!r.error && r.data) {
        gancho_extra_em = r.data.gancho_extra_em || null;
        if (envio && typeof envio === "object") (envio as Record<string, unknown>).gancho = r.data.marca_envio_gancho || null;
      }
    }

    // quantos ganchos extras a marca pediu (roteiro-gancho-extra.sql) e o valor de cada um (seu pacote "adicional" com "gancho" no nome)
    let gancho_extra_qtd: number | null = null;
    {
      const r = await ctx.supabaseAdmin.from("ugc_roteiros").select("gancho_extra_qtd").eq("id", id).maybeSingle();
      if (!r.error && r.data) gancho_extra_qtd = r.data.gancho_extra_qtd ?? null;
    }
    let gancho_extra_valor: number | null = null;
    {
      const r = await ctx.supabaseAdmin.from("ugc_pacotes").select("nome, valor_final").eq("tipo", "adicional").ilike("nome", "%gancho%").limit(1);
      if (!r.error && r.data?.length && Number(r.data[0].valor_final) > 0) gancho_extra_valor = Number(r.data[0].valor_final);
      // sem pacote cadastrado, vale o mesmo valor padrão do orçamento
      else gancho_extra_valor = 47;
    }

    // briefing próprio do roteiro (roteiro-briefing.sql). Sem o SQL, a página usa o briefing da marca.
    let briefing: string | null = null;
    {
      const r = await ctx.supabaseAdmin.from("ugc_roteiros").select("briefing").eq("id", id).maybeSingle();
      if (!r.error && typeof r.data?.briefing === "string" && r.data.briefing.trim()) briefing = r.data.briefing;
    }

    const { share_token: _descartado, share_expira_em: _tambemDescartado, ...roteiroSeguro } = roteiro;
    return jsonResponse({ ok: true, roteiro: roteiroSeguro, cenas, respostas, respostas_ativas: respostasAtivas, envio, briefing, gancho_extra_em, gancho_extra_qtd, gancho_extra_valor });
  }),
};
