import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { describe, expect, it } from "vitest";
import { exemploDe, lerFluxo } from "./apoio.ts";
import { entrar, fechar, ligar } from "./apoio-api.ts";

describe("modelo real, com um servidor compatível com OpenAI de mentira", () => {
  type Corpo = { model: string; tools?: unknown[]; messages: { role: string; tool_calls?: { extra_content?: unknown }[] }[] };

  async function provedor(responder: (corpo: Corpo, n: number) => { status?: number; mensagem?: object }) {
    const corpos: Corpo[] = [];
    const servidor: Server = createServer((req, res) => {
      let texto = "";
      req.on("data", (d) => (texto += String(d)));
      req.on("end", () => {
        const corpo = JSON.parse(texto) as Corpo;
        corpos.push(corpo);
        const r = responder(corpo, corpos.length);
        res.writeHead(r.status ?? 200, { "content-type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: r.mensagem ?? {} }], usage: { prompt_tokens: 100, completion_tokens: 10 } }));
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    fechar.push(() => new Promise((ok) => servidor.close(ok)));
    return { url: `http://127.0.0.1:${(servidor.address() as { port: number }).port}/v1`, corpos };
  }
  const variaveis = (url: string) => ({ LLM_API_KEY: "chave-de-teste", LLM_MODELO: "modelo-de-teste", LLM_BASE_URL: url, LLM_PRECO_ENTRADA: "1", LLM_PRECO_SAIDA: "2" });
  const categoria = { content: '{"categoria":"cobranca","confianca":0.9,"pediu_pessoa":false}' };

  async function rodar(extra: Record<string, string>) {
    const { url } = await ligar(extra);
    const fluxo = lerFluxo("triagem");
    const a = await entrar(url);
    a.enviar({ tipo: "executar", execucaoId: randomUUID(), fluxo, mensagem: exemploDe(fluxo) });
    await a.chegou("execucao_terminou");
    return a.eventos();
  }

  it("roda o mesmo fluxo, devolve a assinatura do provedor e calcula o custo", async () => {
    const p = await provedor((corpo, n) =>
      n === 1
        ? { mensagem: categoria }
        : corpo.messages.some((m) => m.role === "tool")
          ? { mensagem: { content: "Sua fatura é de R$ 312,00." } }
          : { mensagem: { content: null, tool_calls: [{ id: "abc", type: "function", function: { name: "buscar_fatura", arguments: "{}" }, extra_content: { google: { thought_signature: "s1" } } }] } },
    );
    const eventos = await rodar(variaveis(p.url));
    expect(eventos[0]).toMatchObject({ modo: "real" });
    expect(eventos.at(-1)).toMatchObject({ respostas: ["Sua fatura é de R$ 312,00."] });
    expect(eventos.find((e) => e.tipo === "modelo_respondeu")).toMatchObject({ modelo: "modelo-de-teste", custo: 0.00012 });
    expect(p.corpos[1]!.tools).toHaveLength(2);
    expect(p.corpos[2]!.messages.find((m) => m.role === "assistant")!.tool_calls![0]!.extra_content).toEqual({ google: { thought_signature: "s1" } });
  });

  it("trocar só MAESTRO_MODO desliga o modelo real", async () => {
    const p = await provedor(() => ({ status: 500 }));
    const eventos = await rodar({ ...variaveis(p.url), MAESTRO_MODO: "simulado" });
    expect(eventos[0]).toMatchObject({ modo: "simulado" });
    expect(p.corpos).toHaveLength(0);
  });

  it("quando a cota acaba, cai para o simulado, avisa uma vez e termina", async () => {
    const p = await provedor((_, n) => (n === 1 ? { mensagem: categoria } : { status: 429 }));
    const eventos = await rodar(variaveis(p.url));
    const avisos = eventos.filter((e) => e.tipo === "aviso");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ texto: expect.stringContaining("cota") });
    expect(p.corpos).toHaveLength(2);
  });
});
