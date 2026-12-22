import type { Condicao, Operador } from "./esquemas.ts";

/** Lê "cliente.nome" só em propriedades próprias: nada de __proto__ nem métodos herdados. */
export function buscarCampo(dados: unknown, caminho: string): unknown {
  let atual: unknown = dados;
  for (const parte of caminho.trim().split(".")) {
    if (atual === null || typeof atual !== "object" || !Object.hasOwn(atual, parte)) return undefined;
    atual = (atual as Record<string, unknown>)[parte];
  }
  return atual;
}

/** Aceita 500, "500", "1.250,90" e "R$ 612,00". */
export function comoNumero(valor: unknown): number | undefined {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : undefined;
  if (typeof valor !== "string") return undefined;
  let texto = valor.replace(/R\$/i, "").replace(/\s/g, "");
  if (texto.includes(",")) texto = texto.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(texto)) texto = texto.replace(/\./g, "");
  if (!/^-?\d+(\.\d+)?$/.test(texto)) return undefined;
  return Number(texto);
}

export function normalizar(valor: unknown): string {
  if (valor === true) return "sim";
  if (valor === false) return "nao";
  const texto = typeof valor === "string" ? valor : valor === undefined ? "" : JSON.stringify(valor);
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}

type Comparador = (esquerda: unknown, direita: string) => boolean;

const numerico =
  (comparar: (a: number, b: number) => boolean): Comparador =>
  (esquerda, direita) => {
    const a = comoNumero(esquerda);
    const b = comoNumero(direita);
    return a !== undefined && b !== undefined && comparar(a, b);
  };

const igual: Comparador = (esquerda, direita) => {
  const a = comoNumero(esquerda);
  const b = comoNumero(direita);
  return a !== undefined && b !== undefined ? a === b : normalizar(esquerda) === normalizar(direita);
};

const COMPARADORES: Record<Operador, Comparador> = {
  maior: numerico((a, b) => a > b),
  maior_igual: numerico((a, b) => a >= b),
  menor: numerico((a, b) => a < b),
  menor_igual: numerico((a, b) => a <= b),
  igual,
  diferente: (a, b) => !igual(a, b),
  contem: (a, b) => normalizar(b) !== "" && normalizar(a).includes(normalizar(b)),
  existe: (a) => a !== undefined && a !== null && a !== "",
};

export function avaliarCondicao(condicao: Condicao, dados: Record<string, unknown>): boolean {
  return COMPARADORES[condicao.operador](buscarCampo(dados, condicao.campo), condicao.valor);
}

export const ROTULO_OPERADOR: Record<Operador, string> = {
  maior: "é maior que",
  maior_igual: "é maior ou igual a",
  menor: "é menor que",
  menor_igual: "é menor ou igual a",
  igual: "é igual a",
  diferente: "é diferente de",
  contem: "contém",
  existe: "está preenchido",
};

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const emReais = (valor: number) => reais.format(valor).replace(/\u00a0/g, " ");

export function mostrar(valor: unknown): string {
  if (valor === undefined || valor === null) return "";
  if (typeof valor === "boolean") return valor ? "sim" : "não";
  if (typeof valor === "number") return valor.toLocaleString("pt-BR");
  if (typeof valor === "string") return valor;
  if (Array.isArray(valor)) return valor.map(mostrar).join(", ");
  return JSON.stringify(valor);
}

const LACUNA = /\{\{\s*([\w.]+)\s*(?:\|\s*(reais))?\s*\}\}/g;

/** Preenche "Olá {{nome}}, deu {{total | reais}}". Campo que não existe vira texto vazio. */
export function interpolar(modelo: string, dados: Record<string, unknown>): string {
  return modelo.replace(LACUNA, (_, caminho: string, filtro?: string) => {
    const valor = buscarCampo(dados, caminho);
    const numero = filtro === "reais" ? comoNumero(valor) : undefined;
    return numero === undefined ? mostrar(valor) : emReais(numero);
  });
}

/** Como interpolar, mas "{{itens}}" sozinho devolve o valor original (lista, número), não texto. */
export function resolver(modelo: string, dados: Record<string, unknown>): unknown {
  const sozinho = /^\{\{\s*([\w.]+)\s*\}\}$/.exec(modelo.trim());
  return sozinho ? buscarCampo(dados, sozinho[1]!) : interpolar(modelo, dados);
}

export function lacunas(modelo: string): string[] {
  return [...modelo.matchAll(LACUNA)].map((m) => m[1]!);
}
