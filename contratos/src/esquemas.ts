import { z } from "zod";

/** Limites que valem no navegador e na API, porque os dois usam este mesmo arquivo. */
export const LIMITES_FLUXO = {
  blocos: 30,
  fios: 60,
  mensagem: 1000,
  instrucoes: 2000,
  passosPorAgente: 8,
} as const;

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, "Identificador inválido.");
const nome = z.string().trim().max(60);
const posicao = z.object({ x: z.number().finite(), y: z.number().finite() });

export const Operador = z.enum([
  "maior",
  "maior_igual",
  "menor",
  "menor_igual",
  "igual",
  "diferente",
  "contem",
  "existe",
]);
export type Operador = z.infer<typeof Operador>;

/** Mini linguagem das condições: campo, operador, valor. Nunca eval. */
export const Condicao = z.object({
  campo: z.string().trim().min(1, "Escolha o campo da condição.").max(60),
  operador: Operador,
  valor: z.string().trim().max(120),
});
export type Condicao = z.infer<typeof Condicao>;

const comum = { id, nome, posicao };

export const BlocoMensagem = z.object({
  ...comum,
  tipo: z.literal("mensagem"),
  config: z.object({ exemplo: z.string().max(LIMITES_FLUXO.mensagem) }),
});

export const BlocoClassificar = z.object({
  ...comum,
  tipo: z.literal("classificar"),
  config: z.object({
    instrucoes: z.string().max(LIMITES_FLUXO.instrucoes),
    categorias: z
      .array(
        z.object({
          id: z.string().regex(/^[\p{Ll}0-9_]{1,30}$/u, "Use letras minúsculas, números e _ na categoria."),
          descricao: z.string().trim().max(200),
        }),
      )
      .min(2, "O classificador precisa de pelo menos duas categorias.")
      .max(8, "O classificador aceita até oito categorias."),
  }),
});

export const BlocoAgente = z.object({
  ...comum,
  tipo: z.literal("agente"),
  config: z.object({
    instrucoes: z.string().trim().min(1, "Escreva as instruções do agente.").max(LIMITES_FLUXO.instrucoes),
    ferramentas: z.array(z.string().max(40)).max(8),
    maxPassos: z.number().int().min(1).max(LIMITES_FLUXO.passosPorAgente),
  }),
});

export const BlocoFerramenta = z.object({
  ...comum,
  tipo: z.literal("ferramenta"),
  config: z.object({
    ferramenta: z.string().min(1, "Escolha a ferramenta.").max(40),
    argumentos: z.record(z.string().max(40), z.string().max(300)),
  }),
});

export const BlocoCondicao = z.object({ ...comum, tipo: z.literal("condicao"), config: Condicao });

export const BlocoPessoa = z.object({
  ...comum,
  tipo: z.literal("pessoa"),
  config: z.object({ pendencia: z.string().trim().max(200) }),
});

export const BlocoResposta = z.object({
  ...comum,
  tipo: z.literal("resposta"),
  config: z.object({ modelo: z.string().trim().min(1, "Escreva o texto da resposta.").max(LIMITES_FLUXO.instrucoes) }),
});

export const Bloco = z.discriminatedUnion("tipo", [
  BlocoMensagem,
  BlocoClassificar,
  BlocoAgente,
  BlocoFerramenta,
  BlocoCondicao,
  BlocoPessoa,
  BlocoResposta,
]);
export type Bloco = z.infer<typeof Bloco>;
export type TipoBloco = Bloco["tipo"];
export type BlocoDe<T extends TipoBloco> = Extract<Bloco, { tipo: T }>;

/** `saida` diz por qual porta o fio sai: uma categoria, "sim" ou "nao". Vazio = porta única. */
export const Fio = z.object({ id, de: id, para: id, saida: z.string().max(30).optional() });
export type Fio = z.infer<typeof Fio>;

export const Fluxo = z.object({
  versao: z.literal(1),
  nome: z.string().trim().min(1, "Dê um nome ao fluxo.").max(80),
  blocos: z.array(Bloco).min(1, "O fluxo está vazio.").max(LIMITES_FLUXO.blocos),
  fios: z.array(Fio).max(LIMITES_FLUXO.fios),
});
export type Fluxo = z.infer<typeof Fluxo>;

/** O que viaja pelos fios: um texto e os dados juntados pelo caminho. */
export const Pacote = z.object({ texto: z.string(), dados: z.record(z.string(), z.unknown()) });
export type Pacote = z.infer<typeof Pacote>;

export const ChamadaFerramenta = z.object({
  id: z.string(),
  nome: z.string(),
  argumentos: z.record(z.string(), z.unknown()),
  /** Campos do provedor que precisam voltar intactos (assinatura de raciocínio do Gemini). */
  extra: z.unknown().optional(),
});
export type ChamadaFerramenta = z.infer<typeof ChamadaFerramenta>;

export const MensagemModelo = z.object({
  papel: z.enum(["sistema", "usuario", "assistente", "ferramenta"]),
  conteudo: z.string(),
  chamadas: z.array(ChamadaFerramenta).optional(),
  chamadaId: z.string().optional(),
});
export type MensagemModelo = z.infer<typeof MensagemModelo>;

const base = {
  /** Número do evento na execução, começando em 1. É ele que permite reconectar sem perder passo. */
  seq: z.number().int().positive(),
  /** Milissegundos de execução ativa. O tempo parado esperando uma pessoa não conta. */
  t: z.number().nonnegative(),
  quando: z.string(),
};

export const Evento = z.discriminatedUnion("tipo", [
  z.object({
    ...base,
    tipo: z.literal("execucao_iniciou"),
    mensagem: z.string(),
    modo: z.enum(["simulado", "real"]),
  }),
  z.object({ ...base, tipo: z.literal("bloco_iniciou"), blocoId: id, entrada: Pacote }),
  z.object({
    ...base,
    tipo: z.literal("modelo_respondeu"),
    blocoId: id,
    passo: z.number().int(),
    modelo: z.string(),
    prompt: z.array(MensagemModelo),
    conteudo: z.string(),
    chamadas: z.array(ChamadaFerramenta),
    tokensEntrada: z.number(),
    tokensSaida: z.number(),
    custo: z.number(),
    ms: z.number(),
  }),
  z.object({
    ...base,
    tipo: z.literal("ferramenta_chamada"),
    blocoId: id,
    chamadaId: z.string(),
    ferramenta: z.string(),
    argumentos: z.record(z.string(), z.unknown()),
    ok: z.boolean(),
    resultado: z.record(z.string(), z.unknown()),
    ms: z.number(),
  }),
  z.object({ ...base, tipo: z.literal("bloco_terminou"), blocoId: id, saida: Pacote, escolha: z.string().optional() }),
  z.object({ ...base, tipo: z.literal("bloco_pulado"), blocoId: id }),
  z.object({ ...base, tipo: z.literal("bloco_falhou"), blocoId: id, erro: z.string() }),
  z.object({ ...base, tipo: z.literal("pausado"), blocoId: id, resumo: z.array(z.string()) }),
  z.object({ ...base, tipo: z.literal("assumido"), blocoId: id }),
  z.object({ ...base, tipo: z.literal("mensagem_humana"), blocoId: id, texto: z.string() }),
  z.object({ ...base, tipo: z.literal("retomado"), blocoId: id, texto: z.string() }),
  z.object({ ...base, tipo: z.literal("aviso"), texto: z.string() }),
  z.object({ ...base, tipo: z.literal("execucao_terminou"), respostas: z.array(z.string()) }),
  z.object({ ...base, tipo: z.literal("execucao_falhou"), erro: z.string() }),
]);
export type Evento = z.infer<typeof Evento>;
export type TipoEvento = Evento["tipo"];
export type EventoDe<T extends TipoEvento> = Extract<Evento, { tipo: T }>;
type SemBase<T> = T extends unknown ? Omit<T, "seq" | "t" | "quando"> : never;
/** Evento antes de receber número e horário. */
export type NovoEvento = SemBase<Evento>;

const textoDoVisitante = z.string().trim().min(1, "Escreva uma mensagem.").max(LIMITES_FLUXO.mensagem);

/** Do navegador para a API. */
export const Pedido = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("executar"), execucaoId: z.uuid(), fluxo: Fluxo, mensagem: textoDoVisitante }),
  z.object({ tipo: z.literal("acompanhar"), execucaoId: z.uuid(), desde: z.number().int().nonnegative() }),
  z.object({ tipo: z.literal("assumir"), execucaoId: z.uuid(), blocoId: id }),
  z.object({ tipo: z.literal("falar"), execucaoId: z.uuid(), blocoId: id, texto: textoDoVisitante }),
  z.object({ tipo: z.literal("retomar"), execucaoId: z.uuid(), blocoId: id }),
]);
export type Pedido = z.infer<typeof Pedido>;

/** Da API para o navegador. */
export const Aviso = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("pronto"), modo: z.enum(["simulado", "real"]) }),
  z.object({ tipo: z.literal("evento"), execucaoId: z.string(), evento: Evento }),
  z.object({
    tipo: z.literal("erro"),
    codigo: z.enum(["pedido_invalido", "fluxo_invalido", "limite", "nao_encontrada", "interno"]),
    mensagem: z.string(),
    execucaoId: z.string().optional(),
  }),
]);
export type Aviso = z.infer<typeof Aviso>;
