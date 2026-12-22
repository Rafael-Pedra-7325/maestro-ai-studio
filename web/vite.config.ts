import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const pasta = (caminho: string) => fileURLToPath(new URL(caminho, import.meta.url));

export default defineConfig({
  base: "./",
  plugins: [react()],
  // O motor é o mesmo arquivo da API. No navegador ele cobre o tempo em que ela está dormindo.
  resolve: { alias: { "@motor": pasta("../api/src/motor"), "@fluxos": pasta("../fluxos") } },
  server: { port: 5173, strictPort: true, fs: { allow: [pasta("..")] } },
  preview: { port: 5173, strictPort: true },
});
