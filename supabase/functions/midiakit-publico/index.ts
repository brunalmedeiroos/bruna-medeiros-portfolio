// ==========================================================================
// supabase/functions/midiakit-publico/index.ts
// ==========================================================================
// Endpoint público (auth: "none") chamado pela página /midiakit pra mostrar
// os números do Instagram e do TikTok ao vivo. Cada rede é buscada com
// try/catch isolado: se uma falhar (token vencido, conta desconectada), a
// outra continua aparecendo normal — nunca derruba a resposta inteira.
//
// Só números agregados (seguidores, alcance, perfil do público, curtidas)
// e posts que já são públicos — nada sensível (tokens, ids de conta) sai daqui.
// O período é sempre os últimos 30 dias contados de hoje, então os números
// se atualizam sozinhos, inclusive na virada do mês.

import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";
import { chamarGraph, insightDeConta, insightDeMidia, insightTotalValue, obterAccessTokenValido } from "../_shared/instagram.ts";
import { buscarPerfilTiktok, obterAccessTokenValidoTiktok } from "../_shared/tiktok.ts";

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

function dataISO(diasAtras: number): string {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  return d.toISOString().slice(0, 10);
}

type Item = { chave: string; valor: number };

// Insight "total_value" quebrado por uma dimensão (gênero, cidade, tipo de
// conteúdo...). Devolve null quando a Meta não libera aquela combinação: a
// página simplesmente esconde o bloco.
async function quebraPor(token: string, params: Record<string, string>): Promise<Item[] | null> {
  try {
    const resposta = await chamarGraph("/me/insights", { ...params, metric_type: "total_value", access_token: token });
    // deno-lint-ignore no-explicit-any
    const resultados: any[] = resposta.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
    const itens = resultados
      .map((r) => ({ chave: String(r.dimension_values?.[0] ?? ""), valor: Number(r.value) || 0 }))
      .filter((i) => i.chave && i.valor > 0);
    return itens.length ? itens : null;
  } catch (e) {
    console.error(`midiakit-publico: ${params.metric} por ${params.breakdown}:`, (e as Error).message);
    return null;
  }
}

async function publico(token: string, breakdown: string): Promise<Item[] | null> {
  const base = { metric: "follower_demographics", period: "lifetime", breakdown };
  return (await quebraPor(token, { ...base, timeframe: "this_month" })) ?? (await quebraPor(token, base));
}

// Os 2 conteúdos com mais visualizações nos últimos 30 dias (ou, se houver
// menos de 2 no período, entre os mais recentes).
async function conteudosEmDestaque(token: string) {
  const resposta = await chamarGraph("/me/media", {
    fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
    limit: "30",
    access_token: token,
  });
  // deno-lint-ignore no-explicit-any
  const todos: any[] = resposta.data ?? [];
  const limite = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recentes = todos.filter((m) => new Date(m.timestamp).getTime() >= limite);
  const base = recentes.length >= 2 ? recentes : todos;
  const engajamento = (m: { like_count?: number; comments_count?: number }) => (m.like_count ?? 0) + (m.comments_count ?? 0);
  const candidatos = [...base].sort((a, b) => engajamento(b) - engajamento(a)).slice(0, 6);

  const posts = await Promise.all(candidatos.map(async (m) => {
    const [views, salvos] = await Promise.all([
      insightDeMidia(m.id, token, ["views", "plays", "reach"]),
      insightDeMidia(m.id, token, ["saved"]),
    ]);
    return {
      capa: m.media_type === "VIDEO" ? m.thumbnail_url ?? null : m.media_url ?? null,
      link: m.permalink ?? null,
      legenda: String(m.caption ?? "").split("\n")[0].slice(0, 120),
      views,
      salvos,
      curtidas: m.like_count ?? null,
      comentarios: m.comments_count ?? null,
    };
  }));
  return posts.sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 2);
}

async function dadosInstagram(token: string) {
  const hoje = dataISO(0);
  const desde30 = dataISO(30);
  const janela = { period: "day", since: desde30, until: hoje };
  const [perfil, alcance, interacoes, visualizacoes, porSeguimento, viewsPorTipo, genero, cidades, idades, destaques] = await Promise.all([
    chamarGraph("/me", { fields: "followers_count", access_token: token }).catch(() => null),
    insightDeConta("me", token, ["reach"], desde30, hoje).catch(() => null),
    insightTotalValue("me", token, "total_interactions", desde30, hoje).catch(() => null),
    insightTotalValue("me", token, "views", desde30, hoje).catch(() => null),
    quebraPor(token, { ...janela, metric: "reach", breakdown: "follow_type" }),
    quebraPor(token, { ...janela, metric: "views", breakdown: "media_product_type" }),
    publico(token, "gender"),
    publico(token, "city"),
    publico(token, "age"),
    conteudosEmDestaque(token).catch(() => null),
  ]);
  let porTipo = viewsPorTipo ? { metrica: "views", itens: viewsPorTipo } : null;
  if (!porTipo) {
    const alcancePorTipo = await quebraPor(token, { ...janela, metric: "reach", breakdown: "media_product_type" });
    if (alcancePorTipo) porTipo = { metrica: "reach", itens: alcancePorTipo };
  }
  return {
    periodo: { de: desde30, ate: hoje },
    seguidores: perfil?.followers_count ?? null,
    alcance,
    interacoes,
    visualizacoes,
    porSeguimento,
    porTipo,
    genero,
    cidades,
    idades,
    destaques,
  };
}

// Lista os vídeos públicos do TikTok (até 10 páginas de 20) com os números de
// cada um: dá as views somadas e os conteúdos em destaque.
// deno-lint-ignore no-explicit-any
async function videosTiktok(accessToken: string): Promise<any[]> {
  const campos = "title,video_description,cover_image_url,share_url,create_time,view_count,like_count,comment_count,share_count";
  const url = `https://open.tiktokapis.com/v2/video/list/?fields=${campos}`;
  // deno-lint-ignore no-explicit-any
  const todos: any[] = [];
  let cursor: number | undefined;
  for (let pagina = 0; pagina < 10; pagina++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(cursor ? { max_count: 20, cursor } : { max_count: 20 }),
    });
    const data = await res.json();
    if (!res.ok || (data.error?.code && data.error.code !== "ok")) {
      throw new Error(`Erro ao listar vídeos do TikTok (${res.status}): ${JSON.stringify(data.error || data)}`);
    }
    todos.push(...(data.data?.videos ?? []));
    if (!data.data?.has_more) break;
    cursor = data.data?.cursor;
  }
  return todos;
}

// Os 2 vídeos mais vistos entre os publicados nos últimos 30 dias (ou, se houver
// menos de 2 no período, entre todos).
// deno-lint-ignore no-explicit-any
function destaquesTiktok(videos: any[]) {
  const limite = Date.now() / 1000 - 30 * 24 * 60 * 60;
  const recentes = videos.filter((v) => (v.create_time ?? 0) >= limite);
  const base = recentes.length >= 2 ? recentes : videos;
  return [...base]
    .sort((a, b) => (b.view_count ?? 0) - (a.view_count ?? 0))
    .slice(0, 2)
    .map((v) => ({
      capa: v.cover_image_url ?? null,
      link: v.share_url ?? null,
      legenda: String(v.video_description || v.title || "").split("\n")[0].slice(0, 120),
      views: v.view_count ?? null,
      curtidas: v.like_count ?? null,
      comentarios: v.comment_count ?? null,
      compartilhamentos: v.share_count ?? null,
    }));
}

// A página é pública: guarda a resposta por 1 hora pra não gastar o limite de
// chamadas da Meta a cada visita.
let guardado: { ate: number; corpo: unknown } | null = null;

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

    if (guardado && guardado.ate > Date.now()) return jsonResponse(guardado.corpo);

    // deno-lint-ignore no-explicit-any
    let instagram: any = null;
    // deno-lint-ignore no-explicit-any
    let tiktok: any = null;

    try {
      const token = await obterAccessTokenValido(ctx.supabaseAdmin);
      if (token) instagram = await dadosInstagram(token.access_token);
    } catch (e) {
      console.error("midiakit-publico: erro no Instagram:", e);
    }

    try {
      const token = await obterAccessTokenValidoTiktok(ctx.supabaseAdmin);
      if (token) {
        const [perfil, videos] = await Promise.all([
          buscarPerfilTiktok(token.access_token).catch(() => null),
          videosTiktok(token.access_token).catch((e) => {
            console.error("midiakit-publico: vídeos do TikTok:", e);
            return null;
          }),
        ]);
        tiktok = {
          seguidores: perfil?.follower_count ?? null,
          curtidas: perfil?.likes_count ?? null,
          views: videos ? videos.reduce((soma, v) => soma + (v.view_count ?? 0), 0) : null,
          destaques: videos ? destaquesTiktok(videos) : null,
        };
      }
    } catch (e) {
      console.error("midiakit-publico: erro no TikTok:", e);
    }

    const corpo = { ok: true, instagram, tiktok };
    if (instagram && tiktok) guardado = { ate: Date.now() + 60 * 60 * 1000, corpo };
    return jsonResponse(corpo);
  }),
};
