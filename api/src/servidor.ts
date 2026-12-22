import { criarApp } from "./app.ts";
import { lerConfig } from "./config.ts";

const config = lerConfig(process.env);
const app = await criarApp(config, { level: "info" });
await app.listen({ port: config.porta, host: "0.0.0.0" });
app.log.info(`Modelo: ${config.llm ? config.llm.modelo : "simulado"}`);

for (const sinal of ["SIGINT", "SIGTERM"] as const) process.once(sinal, () => void app.close().then(() => process.exit(0)));
