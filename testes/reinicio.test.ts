import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { lerFluxo } from "./apoio.ts";
import { deUmA, EM_DOBRO, entrar, fechar, ORIGEM, pasta, sequencia } from "./apoio-api.ts";

describe("reinício do processo", () => {
  const raiz = fileURLToPath(new URL("..", import.meta.url));

  /** O sistema escolhe uma porta livre. Sortear um número pode cair em uma porta reservada do Windows. */
  async function portaLivre() {
    const s = createServer().listen(0, "127.0.0.1");
    await once(s, "listening");
    const { port } = s.address() as AddressInfo;
    s.close();
    await once(s, "close");
    return port;
  }

  async function processo(porta: number) {
    const filho: ChildProcess = spawn(process.execPath, ["--import", "tsx", "api/src/servidor.ts"], {
      cwd: raiz,
      env: { ...process.env, PORT: String(porta), BANCO: join(pasta, "teste.sqlite"), ORIGEM_PERMITIDA: ORIGEM, MAESTRO_MODO: "simulado", RITMO_SIMULADO: "0.5" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let erro = "";
    filho.stderr?.on("data", (d) => (erro += d));
    const matar = () =>
      new Promise<void>((ok) => {
        if (filho.exitCode !== null || filho.signalCode !== null) return ok();
        filho.once("exit", () => ok());
        filho.kill("SIGKILL");
      });
    fechar.push(matar);
    const url = `http://127.0.0.1:${porta}`;
    // Com a máquina ocupada, compilar e subir leva vários segundos.
    const limite = Date.now() + 30_000;
    for (;;) {
      if (await fetch(`${url}/saude`).then((r) => r.ok, () => false)) return { url, matar };
      if (filho.exitCode !== null || Date.now() > limite) throw new Error(`O servidor não subiu. ${erro}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  it("matar o processo no meio e com a pausa aberta não muda o resultado", async () => {
    const porta = await portaLivre();
    const execucaoId = randomUUID();
    const p1 = await processo(porta);
    const a = await entrar(p1.url);
    a.enviar({ tipo: "executar", execucaoId, fluxo: lerFluxo("triagem"), mensagem: EM_DOBRO });
    await a.chegou("ferramenta_chamada");
    await p1.matar();

    const p2 = await processo(porta);
    const b = await entrar(p2.url, a.sessao);
    b.enviar({ tipo: "acompanhar", execucaoId, desde: 0 });
    await b.chegou("pausado");
    b.enviar({ tipo: "falar", execucaoId, blocoId: "pessoa", texto: "Já estornei a segunda cobrança." });
    await b.chegou("mensagem_humana");
    await p2.matar();

    const p3 = await processo(porta);
    const c = await entrar(p3.url, a.sessao);
    c.enviar({ tipo: "acompanhar", execucaoId, desde: 0 });
    await c.chegou("mensagem_humana");
    c.enviar({ tipo: "retomar", execucaoId, blocoId: "pessoa" });
    await c.chegou("execucao_terminou");
    const eventos = c.eventos();
    expect(sequencia(eventos)).toEqual(deUmA(eventos.length));
    expect(eventos.at(-1)).toMatchObject({ tipo: "execucao_terminou", respostas: ["Já estornei a segunda cobrança."] });
    expect(eventos.filter((e) => e.tipo === "ferramenta_chamada")).toHaveLength(1);
  }, 120_000);
});
