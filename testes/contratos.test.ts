import { describe, expect, it } from "vitest";
import {
  avaliarCondicao, buscarCampo, camposQueChegam, comoNumero, FERRAMENTAS, interpolar, resolver, temErro, tituloDoBloco, validarFluxo, type Fluxo,
} from "@maestro/contratos";
import { lerFluxo } from "./apoio.ts";

const mexer = (nome: string, mudar: (f: Fluxo) => void) => {
  const fluxo = lerFluxo(nome);
  mudar(fluxo);
  return validarFluxo(fluxo);
};

describe("condições", () => {
  it("compara números escritos à brasileira", () => {
    expect(comoNumero("R$ 1.250,90")).toBe(1250.9);
    expect(comoNumero("1.500")).toBe(1500);
    expect(comoNumero("12.5")).toBe(12.5);
    expect(comoNumero("abc")).toBeUndefined();
    expect(avaliarCondicao({ campo: "valor", operador: "maior", valor: "R$ 500,00" }, { valor: 612 })).toBe(true);
    expect(avaliarCondicao({ campo: "valor", operador: "maior", valor: "500" }, {})).toBe(false);
  });
  it("entende sim, não e acentos", () => {
    expect(avaliarCondicao({ campo: "ok", operador: "igual", valor: "sim" }, { ok: true })).toBe(true);
    expect(avaliarCondicao({ campo: "ok", operador: "igual", valor: "Não" }, { ok: false })).toBe(true);
    expect(avaliarCondicao({ campo: "t", operador: "contem", valor: "cobranca" }, { t: "Minha COBRANÇA" })).toBe(true);
  });
  it("nunca executa código nem alcança o protótipo", () => {
    expect(buscarCampo({ a: 1 }, "__proto__")).toBeUndefined();
    expect(buscarCampo({ a: 1 }, "constructor.constructor")).toBeUndefined();
    expect(avaliarCondicao({ campo: "a", operador: "igual", valor: "process.exit()" }, { a: 1 })).toBe(false);
  });
});

describe("textos com lacunas", () => {
  it("preenche, formata e ignora o que não existe", () => {
    expect(interpolar("{{nome}} deve {{total | reais}}{{nada}}.", { nome: "Ana", total: 1234.5 })).toBe("Ana deve R$ 1.234,50.");
  });
  it("mantém o tipo quando a lacuna está sozinha", () => {
    expect(resolver("{{itens}}", { itens: [1, 2] })).toEqual([1, 2]);
  });
});

describe("validação", () => {
  it.each(["triagem", "vendas", "pedido"])("aceita o modelo %s sem erros nem avisos", (nome) => {
    expect(validarFluxo(lerFluxo(nome))).toEqual([]);
  });
  it("recusa ciclo", () => {
    const p = mexer("vendas", (f) => f.fios.push({ id: "volta", de: "proposta", para: "perfil" }));
    expect(p).toContainEqual(expect.objectContaining({ nivel: "erro", mensagem: "O fluxo tem um ciclo." }));
  });
  it("recusa fio solto, porta inexistente, fio repetido e entrada na mensagem", () => {
    expect(temErro(mexer("triagem", (f) => f.fios.push({ id: "x", de: "cobranca", para: "nada" })))).toBe(true);
    expect(temErro(mexer("triagem", (f) => f.fios.push({ id: "x", de: "condicao", para: "resposta", saida: "talvez" })))).toBe(true);
    expect(temErro(mexer("triagem", (f) => f.fios.push({ id: "x", de: "cobranca", para: "condicao" })))).toBe(true);
    expect(temErro(mexer("triagem", (f) => f.fios.push({ id: "x", de: "classificar", para: "mensagem", saida: "vendas" })))).toBe(true);
  });
  it("aponta argumento obrigatório vazio e campo que não chega", () => {
    expect(mexer("pedido", (f) => { f.blocos.find((b) => b.id === "estoque")!.config = { ferramenta: "consultar_estoque", argumentos: {} }; }))
      .toContainEqual({ nivel: "erro", mensagem: 'Preencha "itens" em "Consultar estoque".', blocoId: "estoque" });
    expect(mexer("triagem", (f) => { f.blocos.find((b) => b.id === "condicao")!.config = { campo: "lua", operador: "maior", valor: "1" }; }))
      .toContainEqual(expect.objectContaining({ nivel: "aviso", blocoId: "condicao" }));
  });
  it("não aceita lixo", () => {
    for (const lixo of [null, 3, {}, { versao: 1, nome: "x", blocos: "oi", fios: [] }]) expect(temErro(validarFluxo(lixo))).toBe(true);
  });
  it("sugere os campos que chegam a um bloco", () => {
    const campos = camposQueChegam(lerFluxo("triagem"), "condicao").map((c) => c.campo);
    expect(campos).toEqual(expect.arrayContaining(["valor", "categoria", "pediu_pessoa"]));
    expect(campos).not.toContain("decisao");
  });
  it("o título da condição acompanha o valor", () => {
    const c = lerFluxo("triagem").blocos.find((b) => b.id === "condicao")!;
    expect(tituloDoBloco(c)).toBe("Valor acima de 500?");
  });
  it("o catálogo não tem nomes repetidos", () => {
    expect(new Set(FERRAMENTAS.map((f) => f.nome)).size).toBe(FERRAMENTAS.length);
  });
});
