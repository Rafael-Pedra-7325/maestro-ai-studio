import { describe, expect, it, vi } from "vitest";
import { aplicar, estadoVazio, reduzir, type Evento, type Fluxo } from "@maestro/contratos";
import { chamarFerramenta } from "@motor/ferramentas/index.ts";
import { buscarPermitido } from "@motor/ferramentas/http.ts";
import { ModeloSimulado } from "@motor/modelos/simulado.ts";
import { ambienteDeTeste, criar, exemploDe, lerFluxo } from "./apoio.ts";

const EM_DOBRO = "Fui cobrado duas vezes no mesmo mês. Quero falar com uma pessoa.";

/** O que importa no fim: tudo menos horários e números de sequência. */
function resultado(eventos: Evento[]) {
  const e = reduzir(eventos);
  const blocos = Object.fromEntries(
    Object.entries(e.blocos).sort(([a], [b]) => a.localeCompare(b)).map(([id, b]) => [
      id,
      { status: b.status, entrada: b.entrada, saida: b.saida, escolha: b.escolha, tokens: b.tokens, ferramentas: b.ferramentas.map((f) => [f.ferramenta, f.resultado]) },
    ]),
  );
  return { status: e.status, respostas: e.respostas, tokens: e.tokens, blocos };
}

/** Roda até o fim respondendo como pessoa quando o fluxo pausar. */
async function ateOFim(fluxo: Fluxo, mensagem: string, anteriores: Evento[] = [], gravar?: (e: Evento) => void) {
  const x = criar(fluxo, mensagem, anteriores, gravar ? { gravar } : {});
  await x.rodar();
  while (x.estado.status === "pausada") {
    const [id, bloco] = Object.entries(x.estado.blocos).find(([, b]) => b.status === "pausado")!;
    if (bloco.falas.length === 0) x.falar(id, "Já resolvi por aqui.");
    await x.retomar(id);
  }
  return x;
}

describe("modelos prontos", () => {
  it("triagem: usa duas ferramentas e responde", async () => {
    const fluxo = lerFluxo("triagem");
    const x = criar(fluxo, exemploDe(fluxo));
    const e = await x.rodar();
    expect(e.status).toBe("terminada");
    expect(e.blocos.cobranca!.ferramentas.map((f) => f.ferramenta)).toEqual(["buscar_fatura", "gerar_segunda_via"]);
    expect(e.blocos.condicao!.escolha).toBe("nao");
    expect(e.blocos.vendas!.status).toBe("pulado");
    expect(e.blocos.pessoa!.status).toBe("pulado");
    expect(e.respostas[0]).toContain("R$ 312,00");
    expect(e.tokens).toBeGreaterThan(0);
  });

  it("triagem: mudar a condição para 200 faz o mesmo fluxo pedir uma pessoa", async () => {
    const fluxo = lerFluxo("triagem");
    fluxo.blocos.find((b) => b.id === "condicao")!.config = { campo: "valor", operador: "maior", valor: "200" };
    expect((await criar(fluxo, exemploDe(fluxo)).rodar()).status).toBe("pausada");
  });

  it("triagem: cobrança em dobro pausa com resumo e continua com a fala da pessoa", async () => {
    const x = criar(lerFluxo("triagem"), EM_DOBRO);
    await x.rodar();
    expect(x.estado.status).toBe("pausada");
    expect(x.estado.blocos.pessoa!.resumo).toEqual([
      "Cobrança em dobro na fatura de dezembro, R$ 612,00 cada.",
      "O cliente pediu uma pessoa.",
      "Falta decidir: como resolver o caso e responder ao cliente.",
    ]);
    const parado = x.estado.t;
    x.falar("pessoa", "Oi! Já estornei a segunda cobrança.");
    await x.retomar("pessoa");
    expect(x.estado.status).toBe("terminada");
    expect(x.estado.respostas).toEqual(["Oi! Já estornei a segunda cobrança."]);
    expect(x.estado.t - parado).toBeLessThan(50);
  });

  it("vendas: os dois primeiros agentes rodam em paralelo", async () => {
    const fluxo = lerFluxo("vendas");
    const x = criar(fluxo, exemploDe(fluxo));
    const e = await x.rodar();
    expect(e.status).toBe("terminada");
    const ordem = x.eventos.filter((v) => v.tipo === "bloco_iniciou" || v.tipo === "bloco_terminou").map((v) => `${v.tipo}:${v.blocoId}`);
    expect(ordem.indexOf("bloco_iniciou:catalogo")).toBeLessThan(ordem.indexOf("bloco_terminou:perfil"));
    expect(e.blocos.proposta!.saida!.dados.total).toBe(9669.6);
  });

  it("vendas: proposta grande vai para o gerente", async () => {
    const e = await criar(lerFluxo("vendas"), "Somos uma escola com 40 pessoas, plano profissional anual").rodar();
    expect(e.status).toBe("pausada");
  });

  it("pedido: mensagem solta vira pedido numerado", async () => {
    const fluxo = lerFluxo("pedido");
    const e = await criar(fluxo, exemploDe(fluxo)).rodar();
    expect(e.respostas[0]).toMatch(/^Pedido P-\d{5} confirmado: 3 de café, 2 de leite\. Total de R\$ 159,50\. Entrega em Avenida Paulista/);
  });

  it("pedido: sem estoque, uma pessoa assume", async () => {
    const e = await criar(lerFluxo("pedido"), "quero 10 pães de queijo").rodar();
    expect(e.status).toBe("pausada");
    expect(e.blocos.registrar?.status).not.toBe("terminou");
  });
});

describe("retomada", () => {
  const casos: [string, string][] = [
    ["triagem", EM_DOBRO],
    ["triagem", exemploDe(lerFluxo("triagem"))],
    ["vendas", "Somos uma escola com 40 pessoas, plano profissional anual"],
    ["pedido", exemploDe(lerFluxo("pedido"))],
  ];
  it.each(casos)("%s: interrompida em cada evento possível, chega ao mesmo resultado", async (nome, mensagem) => {
    const fluxo = lerFluxo(nome);
    const inteira = await ateOFim(fluxo, mensagem);
    const total = inteira.eventos.length;
    expect(total).toBeGreaterThan(10);
    for (let corte = 0; corte < total; corte++) {
      const gravados: Evento[] = [];
      const queda = ateOFim(fluxo, mensagem, [], (e) => {
        if (gravados.length === corte) throw new Error("caiu");
        gravados.push(JSON.parse(JSON.stringify(e)) as Evento);
      });
      await expect(queda).rejects.toThrow("caiu");
      const depois = await ateOFim(fluxo, mensagem, gravados);
      expect(resultado(depois.eventos), `corte no evento ${corte + 1}`).toEqual(resultado(inteira.eventos));
      expect(depois.eventos.map((e) => e.seq)).toEqual(depois.eventos.map((_, i) => i + 1));
    }
  });

  it("não paga de novo por respostas já gravadas", async () => {
    const fluxo = lerFluxo("triagem");
    const inteira = await ateOFim(fluxo, exemploDe(fluxo));
    const corte = inteira.eventos.findIndex((e) => e.tipo === "ferramenta_chamada" && e.ferramenta === "gerar_segunda_via");
    const ambiente = ambienteDeTeste();
    const modelo = new ModeloSimulado(async () => {});
    const espiao = vi.spyOn(modelo, "responder");
    await criar(fluxo, exemploDe(fluxo), inteira.eventos.slice(0, corte + 1), { ...ambiente, modelo }).rodar();
    expect(espiao).toHaveBeenCalledTimes(1);
  });

  it("o estado é a soma dos eventos", async () => {
    const x = await ateOFim(lerFluxo("triagem"), EM_DOBRO);
    expect(x.eventos.reduce(aplicar, estadoVazio())).toEqual(x.estado);
  });
});

describe("limites", () => {
  it("o agente para no número máximo de passos", async () => {
    const fluxo = lerFluxo("triagem");
    const agente = fluxo.blocos.find((b) => b.id === "cobranca")!;
    if (agente.tipo === "agente") agente.config.maxPassos = 2;
    const teimoso = {
      modo: "real" as const,
      responder: async (p: Parameters<ModeloSimulado["responder"]>[0]) => ({
        modelo: "teimoso", tokensEntrada: 1, tokensSaida: 1, custo: 0,
        conteudo: p.tarefa.tipo === "classificar" ? '{"categoria":"cobranca","confianca":1,"pediu_pessoa":false}' : "",
        chamadas: p.tarefa.tipo === "classificar" ? [] : [{ nome: "buscar_fatura", argumentos: {} }],
      }),
    };
    const e = await criar(fluxo, "oi", [], { modelo: teimoso }).rodar();
    expect(e.blocos.cobranca!.respostasModelo).toHaveLength(2);
    expect(e.blocos.cobranca!.saida!.texto).toBe("Não consegui concluir em 2 passos.");
  });

  it("respeita o teto de tokens", async () => {
    const fluxo = lerFluxo("triagem");
    const e = await criar(fluxo, exemploDe(fluxo), [], { tetoTokens: 200 }).rodar();
    expect(e.status).toBe("falhou");
    expect(e.erro).toContain("teto de tokens");
  });

  it("recusa categoria fora da lista", async () => {
    const modelo = {
      modo: "real" as const,
      responder: async () => ({ modelo: "m", conteudo: '{"categoria":"hackear"}', chamadas: [], tokensEntrada: 1, tokensSaida: 1, custo: 0 }),
    };
    expect((await criar(lerFluxo("triagem"), "oi", [], { modelo }).rodar()).status).toBe("falhou");
  });
});

describe("ferramentas", () => {
  const a = { chave: "x", simulado: true, dormir: async () => {} };
  it("só existe o que está no catálogo", async () => {
    expect(await chamarFerramenta("constructor", {}, a)).toMatchObject({ ok: false });
    expect(await chamarFerramenta("buscar_plano", { plano: "ouro" }, a)).toMatchObject({ ok: false });
  });
  it("para no tempo máximo", async () => {
    const r = await chamarFerramenta("buscar_fatura", {}, { ...a, dormir: () => new Promise(() => {}), tempoMaximo: 20 });
    expect(r.resultado.erro).toBe("A ferramenta passou do tempo máximo.");
  });
  it("repetir a mesma chamada devolve o mesmo número de pedido", async () => {
    const args = { itens: [{ produto: "café", quantidade: 1 }], total: 48.9 };
    expect(await chamarFerramenta("registrar_pedido", args, a)).toEqual(await chamarFerramenta("registrar_pedido", args, a));
  });
  it.each([
    "https://exemplo.com/", "http://viacep.com.br/", "https://viacep.com.br.exemplo.com/", "https://viacep.com.br@exemplo.com/",
    "https://127.0.0.1/", "https://viacep.com.br:8443/", "file:///etc/passwd",
  ])("bloqueia %s", async (url) => {
    const buscar = vi.fn();
    await expect(buscarPermitido(url, new AbortController().signal, buscar)).rejects.toThrow();
    expect(buscar).not.toHaveBeenCalled();
  });
  it("consulta o CEP de verdade só no modo real, e sem seguir redirecionamento", async () => {
    const buscar = vi.fn(async () => Response.json({ logradouro: "Rua A", localidade: "Recife", uf: "PE" }));
    const r = await chamarFerramenta("consultar_cep", { cep: "50000-000" }, { ...a, simulado: false, buscar });
    expect(r).toEqual({ ok: true, resultado: { endereco: "Rua A, Recife, PE" } });
    expect(buscar).toHaveBeenCalledWith("https://viacep.com.br/ws/50000000/json/", expect.objectContaining({ redirect: "error" }));
  });
});
