// Parte pura (sem banco) do formulário completo do portfólio: valida as respostas
// e monta o que vai para a ficha da cliente.

const PLANOS: Record<string, number> = { "Portfólio": 5, "Completo": 7 };
const MODELOS = ["Penumbra Dourada", "Água-Viva", "Recorte & Colagem", "Clube Zine Varsity", "Estúdio Folhagem", "Personalizado"];
const CELULAR = ["Site adaptado", "Igual ao do computador"];
const ENDERECOS = ["Endereço gratuito", "Quero comprar um domínio", "Já tenho um domínio"];
const DIVULGACAO = ["Autoriza", "Não autoriza"];

function linha(valor: unknown, tamanho: number): string {
  if (typeof valor !== "string") return "";
  return valor.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, tamanho);
}

function paragrafo(valor: unknown, tamanho: number): string {
  if (typeof valor !== "string") return "";
  return valor.replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, tamanho);
}

function itens(valor: unknown, maximo: number, chaves: string[]): Record<string, string>[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .slice(0, maximo)
    .map((item) => Object.fromEntries(chaves.map((k) => [k, linha(item?.[k], 500)])))
    .filter((item) => Object.values(item).some(Boolean));
}

export function validarRespostas(d: Record<string, unknown>) {
  const r = {
    nome: linha(d.nome, 120),
    instagram: linha(d.instagram, 60),
    email: linha(d.email, 200),
    whatsapp: linha(d.whatsapp, 30),
    cidade: linha(d.cidade, 120),
    plano: linha(d.plano, 40),
    modelo: linha(d.modelo, 40),
    referencia: linha(d.referencia, 500),
    bio: paragrafo(d.bio, 3000),
    nichos: [
      ...(Array.isArray(d.nichos) ? d.nichos : []),
      ...linha(d.outrosNichos, 300).split(","),
    ].map((n) => linha(n, 60)).filter(Boolean).slice(0, 20),
    servicos: paragrafo(d.servicos, 3000),
    fotos: linha(d.fotos, 500),
    videos: itens(d.videos, 40, ["link", "marca", "tipo"]).filter((v) => v.link),
    marcas: paragrafo(d.marcas, 3000),
    logos: linha(d.logos, 500),
    feedbacks: itens(d.feedbacks, 20, ["texto", "arroba"]),
    contatoSite: paragrafo(d.contatoSite, 600),
    cores: paragrafo(d.cores, 2000),
    celular: linha(d.celular, 60),
    endereco: linha(d.endereco, 60),
    dominio: linha(d.dominio, 200),
    divulgacao: linha(d.divulgacao, 20),
  };
  const faltando = (["nome", "instagram", "whatsapp", "bio", "servicos", "fotos", "marcas", "contatoSite", "cores"] as const)
    .find((k) => !r[k]);
  if (faltando) return { erro: `falta: ${faltando}` } as const;
  if (!r.email.includes("@")) return { erro: "e-mail inválido" } as const;
  if (!Object.hasOwn(PLANOS, r.plano)) return { erro: "plano inválido" } as const;
  if (!MODELOS.includes(r.modelo)) return { erro: "modelo inválido" } as const;
  if (!CELULAR.includes(r.celular)) return { erro: "celular inválido" } as const;
  if (!ENDERECOS.includes(r.endereco)) return { erro: "endereço inválido" } as const;
  if (!DIVULGACAO.includes(r.divulgacao)) return { erro: "divulgação inválida" } as const;
  if (!r.nichos.length) return { erro: "falta: nichos" } as const;
  if (!r.videos.length) return { erro: "falta: vídeos" } as const;
  if (d.aceite !== true) return { erro: "termos não aceitos" } as const;
  return { respostas: r } as const;
}

export type Respostas = Extract<ReturnType<typeof validarRespostas>, { respostas: unknown }>["respostas"];

function bloco(titulo: string, texto: string): string {
  return texto ? `${titulo}:\n${texto}` : "";
}

// Vai para "Respostas pro prompt".
export function textoPrompt(r: Respostas): string {
  return [
    bloco("Bio", r.bio),
    bloco("Nichos", r.nichos.join(", ")),
    bloco("Cidade", r.cidade),
    bloco("Serviços", r.servicos),
    bloco("Pasta de fotos (Drive)", r.fotos),
    bloco("Vídeos", r.videos.map((v, i) => `${i + 1}. ${[v.link, v.marca, v.tipo].filter(Boolean).join(" | ")}`).join("\n")),
    bloco("Marcas com que já trabalhou", r.marcas),
    bloco("Pasta dos logos (Drive)", r.logos),
    bloco("Feedbacks", r.feedbacks.map((f) => `- ${[f.texto, f.arroba].filter(Boolean).join(" | ")}`).join("\n")),
    bloco("Contato que aparece no site", r.contatoSite),
    bloco("Cores e referências", r.cores),
    bloco("Link de referência", r.referencia),
    bloco("No celular", r.celular),
    bloco("Endereço do site", [r.endereco, r.dominio].filter(Boolean).join(": ")),
  ].filter(Boolean).join("\n\n");
}

// Link de presente: um código só para várias pessoas, criado pelo painel e guardado
// em clientes_textos (chave "presente_link"). Devolve null se estiver desligado.
export function lerPresente(valor: unknown) {
  try {
    const p = JSON.parse(String(valor ?? ""));
    const vagas = Math.floor(Number(p?.vagas));
    if (typeof p?.codigo !== "string" || !/^[a-f0-9]{32}$/.test(p.codigo)) return null;
    if (!Object.hasOwn(PLANOS, p.plano) || !(vagas >= 1 && vagas <= 50)) return null;
    return { codigo: p.codigo as string, plano: p.plano as string, vagas };
  } catch {
    return null;
  }
}

// Mesmo WhatsApp escrito de jeitos diferentes: DDD + 8 últimos dígitos.
export function chaveWhats(valor: unknown): string {
  let d = String(valor ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : "";
}

// Ficha de quem ganhou o portfólio: sem valor, sem prazo automático e marcada como
// presente. "ficha" é a que já existia com o mesmo WhatsApp, ou null.
// deno-lint-ignore no-explicit-any
export function montarPresente(ficha: any, r: Respostas, agora: Date, presente: { codigo: string; plano: string }) {
  const base = ficha || { etapa: "conversa" };
  const dados = { ...(base.dados_prompt || {}), presente: true, presente_codigo: presente.codigo };
  const m = montarAtualizacao({ ...base, plano: presente.plano, dados_prompt: dados }, r, agora);
  const dia = m.formulario_data.split("-").reverse().join("/");
  return {
    ...m,
    data_entrega: base.data_entrega || null,
    valor: 0,
    status: "Em produção",
    observacoes: [`Presente. Formulário enviado em ${dia}.`, base.observacoes].filter(Boolean).join("\n\n"),
  };
}

// Vai para "Só pra mim".
export function textoPrivado(r: Respostas, dia: string, planoDaFicha: string | null, modeloDaFicha: string | null): string {
  return [
    `Formulário enviado em ${dia}.`,
    `Nome completo: ${r.nome}`,
    `Instagram: ${r.instagram}`,
    `E-mail: ${r.email}`,
    `WhatsApp: ${r.whatsapp}`,
    `Plano marcado no formulário: ${r.plano}`,
    planoDaFicha && planoDaFicha !== r.plano ? `ATENÇÃO: na ficha o plano está como ${planoDaFicha}.` : "",
    `Modelo marcado no formulário: ${r.modelo}`,
    modeloDaFicha && modeloDaFicha !== r.modelo ? `ATENÇÃO: na ficha o modelo está como ${modeloDaFicha}.` : "",
    "Termos: leu e concordou.",
    `Divulgação: ${r.divulgacao === "Autoriza" ? "autoriza mostrar como exemplo" : "NÃO autoriza"}.`,
  ].filter(Boolean).join("\n");
}

// Soma dias úteis a uma data AAAA-MM-DD (mesma regra do painel).
export function somarDiasUteis(iso: string, dias: number): string {
  const d = new Date(iso + "T12:00:00Z");
  for (let faltam = dias; faltam > 0;) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) faltam--;
  }
  return d.toISOString().slice(0, 10);
}

// Monta as colunas que mudam na ficha. Nunca apaga o que já estava escrito.
// deno-lint-ignore no-explicit-any
export function montarAtualizacao(ficha: any, r: Respostas, agora: Date) {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(agora);
  const dia = hoje.split("-").reverse().join("/");
  const antes = ficha.dados_prompt || {};
  const personalizado = !!antes.personalizado || r.modelo === "Personalizado";
  const juntar = (novo: string, velho: string | null) => (velho?.trim() ? `${novo}\n\n----- antes -----\n${velho.trim()}` : novo);
  const plano = ficha.plano || r.plano;
  const prazo = PLANOS[plano] ? somarDiasUteis(hoje, PLANOS[plano] + (personalizado ? 10 : 0)) : null;
  const lista = (texto: string) => texto.split("\n").map((s) => s.trim()).filter(Boolean).join(", ");
  return {
    instagram: ficha.instagram || r.instagram,
    contato_email: ficha.contato_email || r.email,
    contato_whatsapp: ficha.contato_whatsapp || r.whatsapp,
    plano,
    template_escolhido: ficha.template_escolhido || r.modelo,
    formulario_data: hoje,
    data_entrega: ficha.data_entrega || prazo,
    etapa: ["conversa", "pagou_50"].includes(ficha.etapa) ? "formulario" : ficha.etapa,
    respostas_formulario: juntar(textoPrompt(r), ficha.respostas_formulario),
    respostas_privado: juntar(textoPrivado(r, dia, ficha.plano, ficha.template_escolhido), ficha.respostas_privado),
    dados_prompt: {
      ...antes,
      personalizado,
      form_enviado_em: agora.toISOString(),
      // As respostas como a cliente mandou, para o botão "Ver formulário preenchido".
      form_respostas: r,
      cidade: antes.cidade || r.cidade,
      nichos: antes.nichos?.length ? antes.nichos : r.nichos,
      marcas: antes.marcas || lista(r.marcas),
      cores: antes.cores || r.cores,
      ref_link: antes.ref_link || r.referencia,
    },
  };
}
