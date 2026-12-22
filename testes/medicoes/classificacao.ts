// Mede o bloco Classificar em 100 mensagens rotuladas à mão.
// Sem chave mede o modo simulado. Com LLM_API_KEY e LLM_MODELO mede o modelo real.
import { readFileSync } from "node:fs";
import type { Fluxo } from "@maestro/contratos";
import { ModeloOpenAI } from "@motor/modelos/openai.ts";
import { lerConfig } from "../../api/src/config.ts";
import { criar, lerFluxo } from "../apoio.ts";

type Rotulada = { texto: string; categoria: string };
const mensagens = JSON.parse(readFileSync(new URL("../dados/mensagens.json", import.meta.url), "utf8")) as Rotulada[];
const { llm } = lerConfig(process.env);
const triagem = lerFluxo("triagem");
const fluxo: Fluxo = {
  ...triagem,
  blocos: triagem.blocos.filter((b) => ["mensagem", "classificar"].includes(b.id)),
  fios: triagem.fios.filter((f) => f.para === "classificar"),
};

const erros: string[] = [];
const matriz: Record<string, Record<string, number>> = {};
for (const { texto, categoria } of mensagens) {
  const x = criar(fluxo, texto, [], llm ? { modelo: new ModeloOpenAI(llm) } : {});
  await x.rodar();
  const previsto = x.estado.blocos.classificar?.escolha ?? "falhou";
  (matriz[categoria] ??= {})[previsto] = (matriz[categoria][previsto] ?? 0) + 1;
  if (previsto !== categoria) erros.push(`${categoria} → ${previsto}: ${texto}`);
}
console.log(`Modelo: ${llm?.modelo ?? "simulado"}`);
console.log(`Acertos: ${mensagens.length - erros.length} de ${mensagens.length}`);
console.table(matriz);
if (process.argv.includes("--erros")) console.log(erros.join("\n"));
