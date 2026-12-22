import { z } from "zod";

const numero = (padrao: number) => z.coerce.number().nonnegative().default(padrao);
const vazioViraAusente = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const texto = z.preprocess(vazioViraAusente, z.string().trim().optional());

const Variaveis = z.object({
  PORT: numero(3333),
  /** "simulado" ignora a chave. "real" usa o modelo. Sem valor, decide pela presença da chave. */
  MAESTRO_MODO: z.preprocess(vazioViraAusente, z.enum(["simulado", "real"]).optional()),
  LLM_API_KEY: texto,
  LLM_MODELO: texto,
  LLM_BASE_URL: z.preprocess(vazioViraAusente, z.url().default("https://generativelanguage.googleapis.com/v1beta/openai")),
  /** US$ por milhão de tokens, só para calcular o custo mostrado na tela. */
  LLM_PRECO_ENTRADA: numero(0),
  LLM_PRECO_SAIDA: numero(0),
  /** Endereços que podem usar a API, separados por vírgula. */
  ORIGEM_PERMITIDA: z.string().default("http://localhost:5173,http://127.0.0.1:5173"),
  BANCO: z.string().default("maestro.sqlite"),
  EXECUCOES_POR_HORA: numero(40),
  EXECUCOES_POR_HORA_IP: numero(120),
  TOKENS_POR_HORA: numero(80_000),
  /** Multiplica as esperas do modo simulado. Os testes usam menos de 1. */
  RITMO_SIMULADO: numero(1),
});

export type Config = {
  porta: number;
  banco: string;
  origens: Set<string>;
  llm?: { chave: string; modelo: string; baseUrl: string; precoEntrada: number; precoSaida: number };
  ritmo: number;
  limites: { execucoesPorHora: number; execucoesPorHoraIp: number; tokensPorHora: number };
};

export function lerConfig(ambiente: Record<string, string | undefined>): Config {
  const v = Variaveis.parse(ambiente);
  if (v.MAESTRO_MODO === "real" && !(v.LLM_API_KEY && v.LLM_MODELO)) {
    throw new Error("MAESTRO_MODO=real precisa de LLM_API_KEY e LLM_MODELO.");
  }
  const real = v.MAESTRO_MODO !== "simulado" && v.LLM_API_KEY && v.LLM_MODELO;
  return {
    porta: v.PORT,
    banco: v.BANCO,
    origens: new Set(v.ORIGEM_PERMITIDA.split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean)),
    llm: real
      ? { chave: v.LLM_API_KEY!, modelo: v.LLM_MODELO!, baseUrl: v.LLM_BASE_URL, precoEntrada: v.LLM_PRECO_ENTRADA, precoSaida: v.LLM_PRECO_SAIDA }
      : undefined,
    ritmo: v.RITMO_SIMULADO,
    limites: { execucoesPorHora: v.EXECUCOES_POR_HORA, execucoesPorHoraIp: v.EXECUCOES_POR_HORA_IP, tokensPorHora: v.TOKENS_POR_HORA },
  };
}
