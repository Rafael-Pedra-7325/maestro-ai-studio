// Memória do processo da API com 20 execuções simultâneas no modo simulado. Rode `npm run build -w api` antes.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { exemploDe, lerFluxo } from "../apoio.ts";

const EXECUCOES = 20;
const RODADAS = 5;
const PORTA = 3391;
const ORIGEM = "http://localhost:5173";
const servidor = fileURLToPath(new URL("../../api/dist/servidor.js", import.meta.url));

// O pré-carregamento só responde quanto de memória o processo usa quando perguntado.
const sonda = "data:text/javascript,process.on('message',()=>process.send(process.memoryUsage().rss));process.channel.unref()";
const api = spawn(process.execPath, ["--import", sonda, servidor], {
  env: { ...process.env, PORT: String(PORTA), BANCO: ":memory:", MAESTRO_MODO: "simulado", ORIGEM_PERMITIDA: ORIGEM, EXECUCOES_POR_HORA_IP: "10000" },
  stdio: ["ignore", "ignore", "inherit", "ipc"],
});
const memoria = () =>
  new Promise<number>((ok) => {
    api.once("message", (rss) => ok(Number(rss) / 1024 / 1024));
    api.send("?");
  });

const fluxo = lerFluxo("triagem");
const executar = () =>
  new Promise<void>((ok, falha) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORTA}/ao-vivo`, { origin: ORIGEM });
    ws.on("error", falha);
    ws.on("open", () => ws.send(JSON.stringify({ tipo: "entrar", sessao: randomUUID() })));
    ws.on("message", (m) => {
      const aviso = JSON.parse(String(m)) as { tipo: string; evento?: { tipo: string } };
      if (aviso.tipo === "erro") falha(new Error(String(m)));
      if (aviso.tipo === "pronto") ws.send(JSON.stringify({ tipo: "executar", execucaoId: randomUUID(), fluxo, mensagem: exemploDe(fluxo) }));
      if (aviso.evento?.tipo === "execucao_terminou") {
        ws.close();
        ok();
      }
    });
  });

try {
  while (!(await fetch(`http://127.0.0.1:${PORTA}/saude`).then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 100));
  const parada = await memoria();
  let pico = parada;
  const amostras = setInterval(() => void memoria().then((m) => (pico = Math.max(pico, m))), 100);
  for (let r = 0; r < RODADAS; r++) await Promise.all(Array.from({ length: EXECUCOES }, executar));
  clearInterval(amostras);
  console.log(`Parada: ${parada.toFixed(0)} MB. Pico com ${EXECUCOES} execuções simultâneas, ${RODADAS} rodadas: ${pico.toFixed(0)} MB. Meta: menos de 250 MB.`);
  process.exitCode = pico < 250 ? 0 : 1;
} finally {
  api.kill();
}
