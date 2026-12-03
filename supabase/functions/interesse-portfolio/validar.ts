// Parte pura (sem banco) do formulário de interesse de brunamedeiros.com/portfolios.
// Só entra o que está nas listas abaixo ou cabe no tamanho máximo.

const PLANOS: Record<string, string | null> = {
  "Portfólio": "Portfólio",
  "Completo (lista de espera)": "Completo",
  "Ainda não sei": null,
};

const MODELOS = [
  "Ainda vou escolher",
  "Penumbra Dourada",
  "Água-Viva",
  "Recorte & Colagem",
  "Clube Zine Varsity",
  "Estúdio Folhagem",
  "Personalizado",
];

function texto(valor: unknown, tamanho: number): string {
  if (typeof valor !== "string") return "";
  // sem quebras de linha nem caracteres de controle
  return valor.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, tamanho);
}

// Chave para reconhecer o mesmo WhatsApp escrito de jeitos diferentes: DDD + 8 últimos dígitos.
export function chaveWhats(valor: unknown): string {
  let d = String(valor ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : "";
}

export function validarInteresse(dados: Record<string, unknown>) {
  const nome = texto(dados.nome, 120);
  const arroba = texto(dados.arroba, 60).replace(/^@+/, "").replace(/\s+/g, "");
  const whatsapp = texto(dados.whatsapp, 30);
  const planoEscolhido = texto(dados.plano, 40);
  const modelo = texto(dados.modelo, 40);
  const digitos = whatsapp.replace(/\D/g, "").length;

  if (nome.length < 2) return { erro: "nome inválido" } as const;
  if (!arroba) return { erro: "instagram inválido" } as const;
  if (digitos < 10 || digitos > 15) return { erro: "whatsapp inválido" } as const;
  if (!Object.hasOwn(PLANOS, planoEscolhido)) return { erro: "plano inválido" } as const;
  if (!MODELOS.includes(modelo)) return { erro: "modelo inválido" } as const;

  const listaEspera = planoEscolhido.includes("lista de espera");
  return {
    interesse: {
      nome,
      arroba: "@" + arroba,
      whatsapp,
      plano: PLANOS[planoEscolhido],
      planoEscolhido,
      modelo: modelo === "Ainda vou escolher" ? null : modelo,
      listaEspera,
      personalizado: modelo === "Personalizado",
    },
  } as const;
}
