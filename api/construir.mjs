import { readFileSync } from "node:fs";
import { build } from "esbuild";

const { dependencies } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

await build({
  entryPoints: ["src/servidor.ts"],
  outfile: "dist/servidor.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  // O pacote de contratos é TypeScript puro e entra no arquivo final. O resto vem de node_modules.
  external: Object.keys(dependencies).filter((d) => !d.startsWith("@maestro/")),
});
