// Grava as execuções reais do motor que a tela mostra enquanto a API acorda.
import { writeFileSync } from "node:fs";
import type { Evento } from "@maestro/contratos";
import { ModeloSimulado } from "@motor/modelos/simulado.ts";
import { criar, exemploDe, lerFluxo } from "../apoio.ts";

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const gravacoes: Record<string, Evento[]> = {};
await Promise.all(
  ["triagem", "vendas", "pedido"].map(async (nome) => {
    const fluxo = lerFluxo(nome);
    const x = criar(fluxo, exemploDe(fluxo), [], { modelo: new ModeloSimulado(dormir), dormir, agora: () => performance.now() });
    const { status } = await x.rodar();
    if (status !== "terminada") throw new Error(`${nome} não terminou: ${status}`);
    gravacoes[nome] = x.eventos;
    console.log(`${nome}: ${x.eventos.length} eventos, ${x.estado.t} ms, ${x.estado.tokens} tokens`);
  }),
);
writeFileSync(new URL("../../web/src/gravacoes.json", import.meta.url), JSON.stringify(gravacoes));
