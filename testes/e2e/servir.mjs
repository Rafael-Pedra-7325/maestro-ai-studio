// Compila o site e serve os arquivos estáticos, como o Render faz.
// Uso: node servir.mjs <pasta> <porta>, com VITE_API_URL no ambiente.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const [nome, porta] = process.argv.slice(2);
const web = fileURLToPath(new URL("../../web", import.meta.url));
const saida = join(web, "dist-e2e", nome);
const vite = join(dirname(createRequire(import.meta.url).resolve("vite/package.json")), "bin/vite.js");
execFileSync(process.execPath, [vite, "build", "--outDir", saida, "--emptyOutDir", "--logLevel", "error"], { cwd: web, stdio: "ignore" });

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
createServer(async (req, res) => {
  const caminho = normalize(new URL(req.url, "http://x").pathname).replace(/^[\\/]+/, "") || "index.html";
  try {
    const conteudo = await readFile(join(saida, caminho));
    res.writeHead(200, { "content-type": TIPOS[extname(caminho)] ?? "application/octet-stream" }).end(conteudo);
  } catch {
    res.writeHead(404).end();
  }
}).listen(Number(porta), "127.0.0.1");
