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
import { avisarNovidadeRoteiro } from "../_shared/roteiro-novidade.ts";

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
    if (!["gancho", "aprovar", "desaprovar", "comentario", "sugestao", "finalizar", "gancho_extra", "pdf"].includes(tipo)) {
      return jsonResponse({ ok: false, error: "pedido inválido" }, 400);
    }

    const db = ctx.supabaseAdmin;
    // deno-lint-ignore no-explicit-any
    const { data: roteiro, error } = await (db.from("ugc_roteiros") as any)
      .select("share_token, share_expira_em, modelo_blocos, ganchos, gancho_escolhido, status")
      .eq("id", id)
      .maybeSingle();

    if (error) return jsonResponse({ ok: false, error: "erro ao ler o roteiro" }, 500);
    if (!roteiro || roteiro.share_token !== token) return jsonResponse({ ok: false, error: "link inválido" }, 404);
    if (roteiro.share_expira_em && new Date(roteiro.share_expira_em) < new Date()) {
      return jsonResponse({ ok: false, error: "link expirado" }, 410);
    }
    // roteiro pronto em PDF (roteiro-marca-e-pdf.sql): não tem cenas, a marca só aprova ou pede ajustes
    let temPdf = false;
    {
      // deno-lint-ignore no-explicit-any
      const r = await (db.from("ugc_roteiros") as any).select("roteiro_pdf_url").eq("id", id).maybeSingle();
      temPdf = !r.error && !!r.data?.roteiro_pdf_url;
    }
    if ((!roteiro.modelo_blocos && !temPdf) || roteiro.status === "Entregue") {
      return jsonResponse({ ok: false, error: "este roteiro não recebe mais respostas" }, 409);
    }

    if (tipo === "pdf") {
      if (!temPdf) return jsonResponse({ ok: false, error: "pedido inválido" }, 400);
      const aprovado = body.decisao === "aprovar";
      const textoPdf = String(body.texto || "").trim().slice(0, 2000);
      const autorPdf = String(body.autor || "").trim().slice(0, 100) || null;
      const quandoPdf = new Date().toISOString();
      if (textoPdf) {
        // deno-lint-ignore no-explicit-any
        const { error: erroTexto } = await (db.from("ugc_roteiro_respostas") as any)
          .insert({ roteiro_id: id, cena_id: null, tipo: "comentario", texto: textoPdf, autor: autorPdf });
        if (erroTexto) console.error("Comentário do PDF não salvo (roteiro-envio-final.sql rodado?):", erroTexto.message);
      }
      const dadosPdf = { status: aprovado ? "Aprovado" : "Ajustes pedidos", marca_envio_em: quandoPdf, marca_envio_tipo: aprovado ? "aprovado" : "ajustes", marca_envio_autor: autorPdf };
      // deno-lint-ignore no-explicit-any
      let { error: erroPdf } = await (db.from("ugc_roteiros") as any).update(dadosPdf).eq("id", id);
      if (erroPdf) {
        // deno-lint-ignore no-explicit-any
        ({ error: erroPdf } = await (db.from("ugc_roteiros") as any).update({ status: dadosPdf.status }).eq("id", id));
      }
      if (erroPdf) return jsonResponse({ ok: false, error: "não deu pra salvar" }, 500);
      await avisarNovidadeRoteiro(db, id, aprovado ? "aprovado" : "comentario", {
        frase: aprovado ? (textoPdf ? "aprovou o roteiro e deixou um comentário no" : "aprovou o roteiro do") : "pediu ajustes no roteiro do",
        parte: "final",
        corpo: textoPdf ? `“${textoPdf.slice(0, 160)}”` : "Toque pra abrir o roteiro.",
      });
      return jsonResponse({ ok: true, envio: aprovado ? "aprovado" : "ajustes", em: quandoPdf });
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
      if (escolha !== null && escolha !== roteiro.gancho_escolhido) await avisarNovidadeRoteiro(db, id, "gancho");
      return jsonResponse({ ok: true, gancho: escolha });
    }

    // pedido de gancho extra (teste A/B, serviço à parte): só registra e avisa a Bruna
    if (tipo === "gancho_extra") {
      // deno-lint-ignore no-explicit-any
      const { data: atualExtra, error: erroLer } = await (db.from("ugc_roteiros") as any).select("gancho_extra_em").eq("id", id).maybeSingle();
      if (erroLer) return jsonResponse({ ok: false, error: "não deu pra salvar" }, 500);
      if (atualExtra?.gancho_extra_em) return jsonResponse({ ok: true, ja_pedido: true, em: atualExtra.gancho_extra_em });
      const quandoExtra = new Date().toISOString();
      const qtdExtra = Math.min(10, Math.max(1, Math.floor(Number(body.quantidade) || 1)));
      const obsExtra = String(body.observacao || "").trim().slice(0, 1000);
      // deno-lint-ignore no-explicit-any
      let { error: erroExtra } = await (db.from("ugc_roteiros") as any)
        .update({ gancho_extra_em: quandoExtra, gancho_extra_qtd: qtdExtra, gancho_extra_obs: obsExtra || null })
        .eq("id", id);
      // sem o roteiro-gancho-extra.sql ainda: registra só o pedido, como antes
      if (erroExtra?.code === "42703") {
        // deno-lint-ignore no-explicit-any
        ({ error: erroExtra } = await (db.from("ugc_roteiros") as any).update({ gancho_extra_em: quandoExtra }).eq("id", id));
      }
      if (erroExtra) {
        console.error("Pedido de gancho extra não salvo (roteiro-etapa3.sql rodado?):", erroExtra.message);
        return jsonResponse({ ok: false, error: "não deu pra salvar" }, 500);
      }
      const autorExtra = String(body.autor || "").trim().slice(0, 100);
      await avisarNovidadeRoteiro(db, id, "comentario", {
        frase: `pediu ${qtdExtra} ${qtdExtra === 1 ? "gancho extra" : "ganchos extras"} no`,
        parte: "gancho-extra",
        corpo: `${autorExtra ? autorExtra + ": " : ""}${obsExtra || "serviço à parte, combine o valor com a marca."}`,
      });
      return jsonResponse({ ok: true, em: quandoExtra });
    }

    if (tipo === "finalizar") {
      // deno-lint-ignore no-explicit-any
      const { data: todas } = await (db.from("ugc_roteiro_cenas") as any).select("id, status_marca").eq("roteiro_id", id);
      const total = (todas || []).length;
      if (!total) return jsonResponse({ ok: false, error: "este roteiro ainda não tem cenas" }, 409);
      // deno-lint-ignore no-explicit-any
      const aprovadas = todas.filter((c: any) => c.status_marca === "aprovada").length;
      // deno-lint-ignore no-explicit-any
      const ajustes = todas.filter((c: any) => c.status_marca === "ajuste").length;
      const aprovado = aprovadas === total;
      const textoGeral = String(body.texto || "").trim().slice(0, 2000);
      const autorGeral = String(body.autor || "").trim().slice(0, 100) || null;
      const quando = new Date().toISOString();

      // comentário geral (cena_id vazio, precisa do roteiro-envio-final.sql). Se não der, ele ainda vai no aviso.
      if (textoGeral) {
        // deno-lint-ignore no-explicit-any
        const { error: erroTexto } = await (db.from("ugc_roteiro_respostas") as any)
          .insert({ roteiro_id: id, cena_id: null, tipo: "comentario", texto: textoGeral, autor: autorGeral });
        if (erroTexto) console.error("Comentário geral não salvo (roteiro-envio-final.sql rodado?):", erroTexto.message);
      }
      // registra o envio (também depende do roteiro-envio-final.sql)
      // deno-lint-ignore no-explicit-any
      const ganchoTexto = Number.isInteger(roteiro.gancho_escolhido) ? String((roteiro.ganchos || [])[roteiro.gancho_escolhido] || "").trim() : "";
      const dadosEnvio = { marca_envio_em: quando, marca_envio_tipo: aprovado ? "aprovado" : "ajustes", marca_envio_autor: autorGeral };
      // deno-lint-ignore no-explicit-any
      let { error: erroEnvio } = await (db.from("ugc_roteiros") as any)
        .update({ ...dadosEnvio, marca_envio_gancho: ganchoTexto || null })
        .eq("id", id);
      if (erroEnvio) {
        // sem o roteiro-etapa3.sql a coluna do gancho não existe: grava o resto
        // deno-lint-ignore no-explicit-any
        ({ error: erroEnvio } = await (db.from("ugc_roteiros") as any).update(dadosEnvio).eq("id", id));
      }
      if (erroEnvio) console.error("Envio final não registrado (roteiro-envio-final.sql rodado?):", erroEnvio.message);

      const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
      let frase: string;
      let resumo: string;
      if (aprovado) {
        frase = textoGeral ? "confirmou a aprovação e deixou um comentário no" : "confirmou a aprovação do";
        resumo = `Todas as ${total} cenas aprovadas.`;
      } else {
        frase = ajustes > 0 ? `enviou a revisão com ${plural(ajustes, "cena com ajuste", "cenas com ajuste")} no` : "enviou a revisão do";
        resumo = `${aprovadas} de ${total} cenas aprovadas${ajustes ? `, ${plural(ajustes, "com sugestão de mudança", "com sugestões de mudança")}` : ""}.`;
      }
      await avisarNovidadeRoteiro(db, id, aprovado ? "aprovado" : "comentario", {
        frase,
        parte: "final",
        corpo: (ganchoTexto ? `Gancho: “${ganchoTexto.slice(0, 80)}”. ` : "") + (textoGeral ? `${resumo} “${textoGeral.slice(0, 160)}”` : `${resumo} Toque pra abrir o roteiro.`),
      });
      return jsonResponse({ ok: true, envio: aprovado ? "aprovado" : "ajustes", aprovadas, ajustes, total, em: quando });
    }

    const cenaId = String(body.cena_id || "");
    if (!UUID.test(cenaId)) return jsonResponse({ ok: false, error: "cena inválida" }, 400);
    // a cena tem que ser deste roteiro
    // deno-lint-ignore no-explicit-any
    const { data: cena } = await (db.from("ugc_roteiro_cenas") as any)
      .select("id, status_marca, ordem")
      .eq("id", cenaId)
      .eq("roteiro_id", id)
      .maybeSingle();
    if (!cena) return jsonResponse({ ok: false, error: "cena não encontrada" }, 404);

    let resposta = null;
    let situacao: string | null = cena.status_marca;

    if (tipo === "aprovar") situacao = "aprovada";
    else if (tipo === "desaprovar") {
      situacao = cena.status_marca;
      if (cena.status_marca === "aprovada") {
        // deno-lint-ignore no-explicit-any
        const { count: pendentes } = await (db.from("ugc_roteiro_respostas") as any)
          .select("id", { count: "exact", head: true })
          .eq("cena_id", cenaId)
          .is("resolvida_em", null);
        situacao = (pendentes || 0) > 0 ? "ajuste" : null;
      }
    }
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
    const { data: novoStatus, error: erroStatus } = await (db as any).rpc("ugc_recalcular_status_roteiro", { p_roteiro_id: id });
    if (erroStatus) console.error("Erro ao recalcular o status do roteiro:", erroStatus.message);

    // avisa ela: comentário/sugestão sempre; aprovação só quando fecha o roteiro inteiro
    const numeroCena = (cena.ordem ?? 0) + 1;
    if (resposta) {
      await avisarNovidadeRoteiro(db, id, "comentario", {
        frase: `${tipo === "sugestao" ? "sugeriu outro texto na" : "comentou na"} cena ${numeroCena} do`,
        parte: `c:${cenaId}`,
        corpo: `“${String(resposta.texto).slice(0, 160)}”`,
      });
    } else if (novoStatus === "Aprovado" && roteiro.status !== "Aprovado") {
      await avisarNovidadeRoteiro(db, id, "aprovado", { frase: "aprovou todas as cenas do" });
    }

    return jsonResponse({ ok: true, situacao, resposta });
  }),
};
