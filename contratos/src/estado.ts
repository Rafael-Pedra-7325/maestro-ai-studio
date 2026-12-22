import type { Evento, EventoDe, Pacote } from "./esquemas.ts";

export type EstadoBloco = {
  status: "executando" | "pausado" | "terminou" | "pulado" | "falhou";
  inicio: number;
  fim?: number;
  entrada?: Pacote;
  saida?: Pacote;
  escolha?: string;
  erro?: string;
  respostasModelo: EventoDe<"modelo_respondeu">[];
  ferramentas: EventoDe<"ferramenta_chamada">[];
  tokens: number;
  custo: number;
  resumo?: string[];
  assumido: boolean;
  falas: string[];
  retomadoCom?: string;
};

export type EstadoExecucao = {
  status: "vazia" | "executando" | "pausada" | "terminada" | "falhou";
  modo: "simulado" | "real";
  mensagem: string;
  blocos: Record<string, EstadoBloco>;
  /** Blocos na ordem em que começaram: são as linhas da partitura. */
  ordem: string[];
  t: number;
  seq: number;
  tokens: number;
  custo: number;
  respostas: string[];
  avisos: string[];
  erro?: string;
};

export const estadoVazio = (): EstadoExecucao => ({
  status: "vazia",
  modo: "simulado",
  mensagem: "",
  blocos: {},
  ordem: [],
  t: 0,
  seq: 0,
  tokens: 0,
  custo: 0,
  respostas: [],
  avisos: [],
});

const blocoNovo = (inicio: number): EstadoBloco => ({
  status: "executando",
  inicio,
  respostasModelo: [],
  ferramentas: [],
  tokens: 0,
  custo: 0,
  assumido: false,
  falas: [],
});

const algumPausado = (e: EstadoExecucao) => Object.values(e.blocos).some((b) => b.status === "pausado");

/** Aplica um evento. Altera o estado recebido: use só através de `reduzir` ou no motor. */
export function aplicar(e: EstadoExecucao, evento: Evento): EstadoExecucao {
  e.seq = evento.seq;
  e.t = Math.max(e.t, evento.t);
  const bloco = "blocoId" in evento ? (e.blocos[evento.blocoId] ??= blocoNovo(evento.t)) : undefined;

  switch (evento.tipo) {
    case "execucao_iniciou":
      e.status = "executando";
      e.mensagem = evento.mensagem;
      e.modo = evento.modo;
      break;
    case "bloco_iniciou":
      bloco!.entrada = evento.entrada;
      e.ordem.push(evento.blocoId);
      break;
    case "modelo_respondeu": {
      const tokens = evento.tokensEntrada + evento.tokensSaida;
      bloco!.respostasModelo.push(evento);
      bloco!.tokens += tokens;
      bloco!.custo += evento.custo;
      e.tokens += tokens;
      e.custo += evento.custo;
      break;
    }
    case "ferramenta_chamada":
      bloco!.ferramentas.push(evento);
      break;
    case "bloco_terminou":
      Object.assign(bloco!, { status: "terminou", fim: evento.t, saida: evento.saida, escolha: evento.escolha });
      break;
    case "bloco_pulado":
      Object.assign(bloco!, { status: "pulado", fim: evento.t });
      break;
    case "bloco_falhou":
      Object.assign(bloco!, { status: "falhou", fim: evento.t, erro: evento.erro });
      break;
    case "pausado":
      Object.assign(bloco!, { status: "pausado", resumo: evento.resumo });
      e.status = "pausada";
      break;
    case "assumido":
      bloco!.assumido = true;
      break;
    case "mensagem_humana":
      bloco!.falas.push(evento.texto);
      break;
    case "retomado":
      Object.assign(bloco!, { status: "executando", retomadoCom: evento.texto });
      if (!algumPausado(e)) e.status = "executando";
      break;
    case "aviso":
      e.avisos.push(evento.texto);
      break;
    case "execucao_terminou":
      e.status = "terminada";
      e.respostas = evento.respostas;
      break;
    case "execucao_falhou":
      e.status = "falhou";
      e.erro = evento.erro;
      break;
  }
  return e;
}

/** O estado atual é a soma dos eventos. Cortar a lista antes do fim é voltar no tempo. */
export const reduzir = (eventos: Evento[]): EstadoExecucao => eventos.reduce(aplicar, estadoVazio());

