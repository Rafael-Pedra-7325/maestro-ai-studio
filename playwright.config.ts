import { defineConfig, devices } from "@playwright/test";

// CANAL=chrome usa o navegador já instalado na máquina, sem baixar outro.
const channel = process.env.CANAL;

/** Compila e serve o site, igual ao que vai para o ar, apontando para a API indicada. */
const site = (pasta: string, porta: number, api: string) => ({
  command: `node testes/e2e/servir.mjs ${pasta} ${porta}`,
  env: { VITE_API_URL: api },
  url: `http://127.0.0.1:${porta}`,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "testes/e2e",
  timeout: 30_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, locale: "pt-BR", channel, trace: "on-first-retry" },
  webServer: [
    site("com-api", 5181, "http://127.0.0.1:3381"),
    // Sem API: prova que o estúdio funciona inteiro com o servidor fora do ar.
    site("sem-api", 5182, "http://127.0.0.1:9"),
    {
      command: "npx tsx src/servidor.ts",
      cwd: "api",
      env: { PORT: "3381", BANCO: ":memory:", MAESTRO_MODO: "simulado", ORIGEM_PERMITIDA: "http://127.0.0.1:5181", EXECUCOES_POR_HORA_IP: "1000" },
      url: "http://127.0.0.1:3381/saude",
      reuseExistingServer: false,
    },
  ],
});
