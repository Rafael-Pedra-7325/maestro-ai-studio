import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { exemploDe, lerFluxo } from "./apoio.ts";
import { deUmA, EM_DOBRO, entrar, ligar, ORIGEM, sequencia } from "./apoio-api.ts";

describe("API", () => {
  it("responde em /saude e só libera o site no CORS", async () => {
    const { url } = await ligar();
    const r = await fetch(`${url}/saude`, { headers: { origin: ORIGEM } });
    expect(await r.json()).toEqual({ ok: true, modo: "simulado" });
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGEM);
    const outro = await fetch(`${url}/saude`, { headers: { origin: "https://exemplo.com" } });
    expect(outro.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("recusa WebSocket de outra origem", async () => {
    const { url } = await ligar();
    await expect(entrar(url, randomUUID(), "https://exemplo.com")).rejects.toThrow("403");
  });

  it("fechar a aba no meio e voltar não perde nenhum evento", async () => {
    const { url } = await ligar();
    const fluxo = lerFluxo("triagem");
    const execucaoId = randomUUID();
    const a = await entrar(url);
    a.enviar({ tipo: "executar", execucaoId, fluxo, mensagem: exemploDe(fluxo) });
    await a.chegou("ferramenta_chamada");
    a.ws.terminate();
    const vistos = a.eventos();
    await new Promise((r) => setTimeout(r, 120));

    const b = await entrar(url, a.sessao);
    b.enviar({ tipo: "acompanhar", execucaoId, desde: vistos.length });
    await b.chegou("execucao_terminou");
    const todos = [...vistos, ...b.eventos()];
    expect(sequencia(todos)).toEqual(deUmA(todos.length));
  });

  it("outra sessão não enxerga nem mexe na execução", async () => {
    const { url } = await ligar();
    const execucaoId = randomUUID();
    const a = await entrar(url);
    a.enviar({ tipo: "executar", execucaoId, fluxo: lerFluxo("triagem"), mensagem: EM_DOBRO });
    await a.chegou("pausado");
    const b = await entrar(url);
    b.enviar({ tipo: "retomar", execucaoId, blocoId: "pessoa" });
    expect(await b.erro()).toMatchObject({ codigo: "nao_encontrada" });
  });

  it("recusa ciclo, pedido malformado e excesso de execuções", async () => {
    const { url } = await ligar({ EXECUCOES_POR_HORA: "1" });
    const fluxo = lerFluxo("triagem");
    const executar = (f = fluxo) => ({ tipo: "executar", execucaoId: randomUUID(), fluxo: f, mensagem: "oi" });

    const a = await entrar(url);
    a.enviar(executar({ ...fluxo, fios: [...fluxo.fios, { id: "volta", de: "condicao", saida: "sim", para: "cobranca" }] }));
    expect(await a.erro()).toMatchObject({ codigo: "fluxo_invalido", mensagem: "O fluxo tem um ciclo." });

    const b = await entrar(url);
    b.enviar({ tipo: "executar", fluxo: 1 });
    expect(await b.erro()).toMatchObject({ codigo: "pedido_invalido" });

    const c = await entrar(url);
    c.enviar(executar());
    c.enviar(executar());
    expect(await c.erro()).toMatchObject({ codigo: "limite" });
  });
});
