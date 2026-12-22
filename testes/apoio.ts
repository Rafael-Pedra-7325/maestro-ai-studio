import { readFileSync } from "node:fs";
import { Fluxo, type Evento } from "@maestro/contratos";
import { Execucao, type Ambiente } from "@motor/execucao.ts";
import { ModeloSimulado } from "@motor/modelos/simulado.ts";

export const lerFluxo = (nome: string) => Fluxo.parse(JSON.parse(readFileSync(new URL(`../fluxos/${nome}.json`, import.meta.url), "utf8")));
export const exemploDe = (fluxo: Fluxo) => fluxo.blocos.find((b) => b.tipo === "mensagem")!.config.exemplo;

/** Relógio virtual: dormir só avança o tempo, então os testes rodam na hora e sem rede. */
export function ambienteDeTeste(extra: Partial<Ambiente> = {}): Ambiente {
  let agora = 0;
  const dormir = async (ms: number) => {
    agora += ms;
  };
  return {
    modelo: new ModeloSimulado(dormir),
    gravar: () => {},
    agora: () => agora,
    dormir,
    tetoTokens: 100_000,
    buscar: () => Promise.reject(new Error("Os testes não usam rede.")),
    ...extra,
  };
}

export const ID = "00000000-0000-4000-8000-000000000001";

export const criar = (fluxo: Fluxo, mensagem: string, anteriores: Evento[] = [], extra: Partial<Ambiente> = {}) =>
  new Execucao({ id: ID, fluxo, mensagem }, anteriores, ambienteDeTeste(extra));
