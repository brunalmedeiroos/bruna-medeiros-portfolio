// ==========================================================================
// Avisa a dona do painel que a marca fez algo num roteiro (usado pelas
// funções roteiro-comentar e roteiro-responder).
// ==========================================================================
// 1) marca o roteiro como "tem novidade" (roteiro-novidades.sql), que é o
//    que o sininho e o "Precisa da sua atenção" mostram;
// 2) agenda a notificação no celular (a função push-avisos envia em até 1 min).
// Nunca derruba a resposta da marca: erros só vão pro log.
//
// Cada tipo de acontecimento tem a sua própria "chave" de aviso. Antes todos
// dividiam a mesma, e o aviso seguinte apagava o anterior (a sugestão de texto
// sumia quando a marca aprovava logo depois).

export type TipoNovidade = "comentario" | "aprovado" | "gancho";

const FRASES: Record<TipoNovidade, string> = {
  comentario: "enviou um comentário no",
  aprovado: "aprovou o",
  gancho: "escolheu o gancho no",
};

export interface ExtraAviso {
  // o trecho entre o nome da marca e a palavra "roteiro" (ex: "sugeriu outro texto na cena 2 do")
  frase?: string;
  // separa este aviso dos outros do mesmo roteiro (ex: "c:<id da cena>", "final")
  parte?: string;
  // texto de baixo do aviso
  corpo?: string;
}

// deno-lint-ignore no-explicit-any
export async function avisarNovidadeRoteiro(db: any, id: string, tipo: TipoNovidade, extra: ExtraAviso = {}) {
  try {
    const { data: roteiro } = await db.from("ugc_roteiros").select("marca, produto, trabalho_id").eq("id", id).maybeSingle();
    if (!roteiro) return;

    // sem as colunas novas (SQL ainda não rodado) segue só com a notificação
    const atual = await db.from("ugc_roteiros").select("novidade_marca").eq("id", id).maybeSingle();
    // escolher o gancho não passa por cima de um aviso que ela ainda não viu
    if (tipo === "gancho" && !atual.error && atual.data?.novidade_marca) return;
    if (!atual.error) {
      const { error } = await db
        .from("ugc_roteiros")
        .update({ novidade_marca: tipo, novidade_marca_em: new Date().toISOString() })
        .eq("id", id);
      if (error) console.error("Erro ao marcar a novidade do roteiro:", error.message);
    }

    let campanha = "";
    if (roteiro.trabalho_id) {
      const { data: trabalho } = await db.from("ugc_trabalhos").select("campanha").eq("id", roteiro.trabalho_id).maybeSingle();
      campanha = String(trabalho?.campanha || "").trim();
    }
    const produto = String(roteiro.produto || "").trim();
    const titulo = `${roteiro.marca || "A marca"} ${extra.frase || FRASES[tipo]} roteiro${produto ? ` ${produto}` : ""}` +
      (campanha ? ` (campanha ${campanha})` : "");

    const { error: erroAviso } = await db.from("painel_avisos").upsert(
      {
        chave: `roteiro:${id}:${extra.parte || tipo}`,
        titulo,
        corpo: extra.corpo || "Toque pra abrir o roteiro.",
        quando: new Date().toISOString(),
        ativo: true,
        enviado_em: null,
      },
      { onConflict: "chave" },
    );
    if (erroAviso) console.error("Erro ao agendar o aviso:", erroAviso.message);
  } catch (err) {
    console.error("Erro ao avisar novidade do roteiro:", err);
  }
}
