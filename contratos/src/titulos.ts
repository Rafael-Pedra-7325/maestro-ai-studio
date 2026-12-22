import { ferramentaPorNome } from "./catalogo.ts";
import { comoNumero } from "./dados.ts";
import type { Bloco, TipoBloco } from "./esquemas.ts";

export const NOME_DO_TIPO: Record<TipoBloco, string> = {
  mensagem: "Mensagem",
  classificar: "Classificar",
  agente: "Agente",
  ferramenta: "Ferramenta",
  condicao: "Condição",
  pessoa: "Passar para humano",
  resposta: "Resposta",
};

const PERGUNTA = {
  maior: "acima de",
  maior_igual: "a partir de",
  menor: "abaixo de",
  menor_igual: "até",
  igual: "é",
  diferente: "não é",
  contem: "contém",
  existe: "preenchido",
} as const;

/** Nome dado pelo visitante ou, sem ele, um título que acompanha a configuração. */
export function tituloDoBloco(bloco: Bloco): string {
  if (bloco.nome) return bloco.nome;
  if (bloco.tipo === "ferramenta") return ferramentaPorNome(bloco.config.ferramenta)?.titulo ?? NOME_DO_TIPO.ferramenta;
  if (bloco.tipo === "condicao" && bloco.config.campo) {
    const { campo, operador, valor } = bloco.config;
    const nome = campo.replaceAll("_", " ");
    const inicio = nome.charAt(0).toUpperCase() + nome.slice(1);
    const numero = /^\d+$/.test(valor) ? comoNumero(valor) : undefined;
    return `${inicio} ${PERGUNTA[operador]}${operador === "existe" ? "" : ` ${numero?.toLocaleString("pt-BR") ?? valor}`}?`;
  }
  return NOME_DO_TIPO[bloco.tipo];
}
