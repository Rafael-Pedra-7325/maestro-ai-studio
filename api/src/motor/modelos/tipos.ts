import type { DescricaoFerramenta, MensagemModelo } from "@maestro/contratos";

export type Tarefa =
  | { tipo: "classificar"; mensagem: string; categorias: { id: string; descricao: string }[] }
  | {
      tipo: "agente";
      mensagem: string;
      texto: string;
      dados: Record<string, unknown>;
      /** O que cada ferramenta já devolveu nesta tarefa. */
      resultados: Record<string, Record<string, unknown>>;
    };

export type PedidoModelo = {
  tarefa: Tarefa;
  mensagens: MensagemModelo[];
  ferramentas: DescricaoFerramenta[];
  /** Falso no último passo permitido: o modelo é obrigado a responder em texto. */
  podeChamar: boolean;
};

export type RespostaModelo = {
  modelo: string;
  conteudo: string;
  chamadas: { nome: string; argumentos: Record<string, unknown>; extra?: unknown }[];
  tokensEntrada: number;
  tokensSaida: number;
  custo: number;
  aviso?: string;
};

/** Strategy: o motor conhece só esta interface; quem responde é detalhe. */
export interface Modelo {
  readonly modo: "simulado" | "real";
  responder(pedido: PedidoModelo): Promise<RespostaModelo>;
}
