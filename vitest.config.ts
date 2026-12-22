import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@motor": fileURLToPath(new URL("./api/src/motor", import.meta.url)) } },
  test: { include: ["testes/*.test.ts"], testTimeout: 20_000 },
});
