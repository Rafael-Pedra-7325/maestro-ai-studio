import { emReais, comoNumero, normalizar } from "@maestro/contratos";
import type { Modelo, PedidoModelo, RespostaModelo, Tarefa } from "./tipos.ts";

type TarefaAgente = Extract<Tarefa, { tipo: "agente" }>;

/** Preço de referência de um modelo pequeno, em US$ por milhão de tokens. Serve só para a estimativa. */
const PRECO = { entrada: 0.1, saida: 0.4 };

const VOCABULARIO: Record<string, string[]> = {
  cobranca: [
    "cobranca", "cobrad", "cobrar", "fatura", "boleto", "segunda via", "pagamento", "paguei", "pagar", "estorno",
    "reembolso", "debito", "cartao", "valor errado", "juros", "nota fiscal", "vencimento", "venceu", "mensalidade", "dinheiro",
  ],
  vendas: [
    "plano", "contratar", "comprar", "preco", "quanto custa", "orcamento", "desconto", "assinar", "proposta", "upgrade",
    "teste gratis", "conhecer", "demonstracao", "vendedor", "licenca", "equipe de", "adquirir", "migrar",
  ],
  tecnico: [
    "erro", "nao funciona", "nao consigo", "travando", "travou", "trava", "caiu", "fora do ar", "lento", "senha", "login",
    "acesso", "acessar", "entrar", "bug", "aplicativo", "instalar", "tela", "integracao", "atualiz", "nao abre", "nao carrega", "falha",
  ],
};
const VIZINHAS: Record<string, string> = { financeiro: "cobranca", pagamentos: "cobranca", comercial: "vendas", suporte: "tecnico", suporte_tecnico: "tecnico" };

const PEDE_PESSOA = /\b(falar com|quero|chama|preciso de|passa para)\b.{0,25}\b(pessoa|humano|atendente|alguem|gerente|gente de verdade)\b/;
const EM_DOBRO = /duas vezes|em dobro|duplicad|2 vezes|dobrad|duas cobranc|cobrado de novo/;
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const POR_EXTENSO: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, vinte: 20,
};
const PRODUTOS: [RegExp, string][] = [
  [/^caf/, "café"],
  [/^acucar/, "açúcar"],
  [/^leite/, "leite"],
  [/^agua/, "água"],
  [/^pa(o|es) de queijo/, "pão de queijo"],
];
const RAMOS = ["clinica", "escola", "loja", "restaurante", "escritorio", "academia", "agencia", "industria", "mercado"];

export function semente(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export const pedePessoa = (mensagem: string) => PEDE_PESSOA.test(normalizar(mensagem));

export function classificarPorPalavras(mensagem: string, categorias: { id: string; descricao: string }[]) {
  const texto = normalizar(mensagem);
  const pontos = categorias.map((c) => {
    const conhecidas = VOCABULARIO[normalizar(c.id)] ?? VOCABULARIO[VIZINHAS[normalizar(c.id)] ?? ""] ?? [];
    const daDescricao = normalizar(`${c.id.replaceAll("_", " ")} ${c.descricao}`)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 4)
      .map((p) => p.slice(0, 7));
    return [...new Set([...conhecidas, ...daDescricao])].filter((p) => texto.includes(p)).length;
  });
  const melhor = pontos.indexOf(Math.max(...pontos));
  const total = pontos.reduce((a, b) => a + b, 0);
  const confianca = total === 0 ? 0.34 : Math.min(0.98, 0.62 + 0.1 * pontos[melhor]! + 0.22 * (pontos[melhor]! / total) - 0.12 * (total - pontos[melhor]!));
  return { categoria: categorias[melhor]!.id, confianca: Math.max(0.3, Math.round(confianca * 100) / 100), pediu_pessoa: pedePessoa(mensagem) };
}

export function itensDaMensagem(mensagem: string): { produto: string; quantidade: number }[] {
  const itens = new Map<string, number>();
  const numeros = Object.keys(POR_EXTENSO).join("|");
  const padrao = new RegExp(`\\b(\\d{1,3}|${numeros})\\s+(?:(?:caixas?|pacotes?|litros?|garrafas?|kg|quilos?|sacos?|fardos?|unidades?)\\s+)?(?:de\\s+)?(?=(caf|acucar|leite|agua|pao de queijo|paes de queijo))`, "g");
  const texto = normalizar(mensagem);
  for (const achado of texto.matchAll(padrao)) {
    const resto = texto.slice(achado.index + achado[0].length);
    const produto = PRODUTOS.find(([p]) => p.test(resto))?.[1];
    if (produto) itens.set(produto, (itens.get(produto) ?? 0) + (POR_EXTENSO[achado[1]!] ?? Number(achado[1])));
  }
  return [...itens].map(([produto, quantidade]) => ({ produto, quantidade }));
}

const planoCitado = (texto: string) =>
  (["empresarial", "profissional", "essencial"] as const).find((p) => texto.includes(p)) ?? "profissional";

const pessoasCitadas = (texto: string) => {
  const achado = /(\d{1,4})\s*(pessoas|usuarios|funcionarios|colaboradores|licencas|atendentes|acessos)/.exec(texto);
  return achado ? Math.max(1, Number(achado[1])) : 5;
};

/** Quando cada ferramenta faz sentido e com quais argumentos. É o "raciocínio" do modo simulado. */
const DECISOES: Record<string, (t: TarefaAgente, texto: string) => Record<string, unknown> | undefined> = {
  buscar_fatura: (_, texto) => {
    const mes = MESES.find((m) => texto.includes(m));
    return { ...(mes ? { mes: mes === "marco" ? "março" : mes } : {}), verificar_duplicidade: EM_DOBRO.test(texto) };
  },
  gerar_segunda_via: (t) => {
    const fatura = t.resultados.buscar_fatura;
    return fatura && !fatura.duplicada ? { fatura: fatura.fatura } : undefined;
  },
  consultar_status: (_, texto) => ({ servico: /aplicativo|\bapp\b/.test(texto) ? "aplicativo" : /integracao|api/.test(texto) ? "integração" : "acesso" }),
  registrar_perfil: (_, texto) => ({ pessoas: pessoasCitadas(texto), ramo: RAMOS.find((r) => texto.includes(r))?.replace("clinica", "clínica") ?? "não informado" }),
  buscar_plano: (_, texto) => ({ plano: planoCitado(texto), pessoas: pessoasCitadas(texto) }),
  calcular_proposta: (t, texto) => ({
    plano: t.dados.plano ?? planoCitado(texto),
    pessoas: t.dados.pessoas ?? pessoasCitadas(texto),
    anual: /anual|por ano|um ano|12 meses/.test(texto),
  }),
  montar_pedido: (_, texto) => {
    const itens = itensDaMensagem(texto);
    const cep = /\b\d{5}-?\d{3}\b/.exec(texto)?.[0];
    return itens.length > 0 ? { itens, ...(cep ? { cep } : {}) } : undefined;
  },
  consultar_cep: (t, texto) => {
    const cep = t.resultados.montar_pedido?.cep ?? /\b\d{5}-?\d{3}\b/.exec(texto)?.[0];
    return cep ? { cep } : undefined;
  },
  consultar_estoque: (t) => (t.dados.itens ? { itens: t.dados.itens } : t.resultados.montar_pedido ? { itens: t.resultados.montar_pedido.itens } : undefined),
  registrar_pedido: (t) => (t.resultados.consultar_estoque?.tem_estoque ? { itens: t.resultados.consultar_estoque.itens, total: t.resultados.consultar_estoque.total } : undefined),
};

const reais = (v: unknown) => emReais(comoNumero(v) ?? 0);

function redigir(t: TarefaAgente): string {
  const r = t.resultados;
  const frases: string[] = [];
  if (r.buscar_fatura?.duplicada) {
    frases.push(`Entendi, são duas cobranças de ${reais(r.buscar_fatura.valor)} em ${r.buscar_fatura.mes}.`);
    frases.push(pedePessoa(t.mensagem) ? "Vou chamar alguém do time agora." : "Já separei os dados para o estorno da segunda.");
  } else if (r.buscar_fatura && !r.buscar_fatura.erro) {
    frases.push(`Encontrei sua fatura de ${r.buscar_fatura.mes}, no valor de ${reais(r.buscar_fatura.valor)}.`);
    if (r.gerar_segunda_via?.codigo_segunda_via) {
      frases.push(`A segunda via está pronta com o código ${r.gerar_segunda_via.codigo_segunda_via} e vence em ${r.gerar_segunda_via.vencimento}.`);
    }
  }
  if (r.consultar_status?.situacao) {
    frases.push(`O serviço de ${r.consultar_status.servico} está ${r.consultar_status.situacao}. Vou passar o caso para o time técnico com esses dados.`);
  }
  if (r.registrar_perfil?.pessoas) {
    const ramo = r.registrar_perfil.ramo;
    frases.push(`Perfil registrado: equipe de ${r.registrar_perfil.pessoas} pessoas, ramo ${ramo}.`);
  }
  if (r.buscar_plano?.plano) {
    frases.push(`O plano ${r.buscar_plano.plano} custa ${reais(r.buscar_plano.preco)} por pessoa ao mês, ou ${reais(r.buscar_plano.valor)} para ${r.buscar_plano.pessoas} pessoas.`);
  }
  if (r.calcular_proposta?.total) {
    const p = r.calcular_proposta;
    frases.push(`Proposta para ${p.pessoas} pessoas no plano ${p.plano}: ${reais(p.total)} por um ano${p.desconto ? `, já com ${p.desconto}% de desconto` : ""}.`);
  }
  if (r.montar_pedido?.resumo_itens) {
    frases.push(`Anotei: ${r.montar_pedido.resumo_itens}.`);
    if (r.consultar_cep?.endereco) frases.push(`Entrega em ${r.consultar_cep.endereco}.`);
  }
  if (r.consultar_estoque && !r.montar_pedido) frases.push(r.consultar_estoque.tem_estoque ? "Tudo disponível em estoque." : `Falta em estoque: ${r.consultar_estoque.faltando}.`);
  if (r.registrar_pedido?.pedido) frases.push(`Pedido ${r.registrar_pedido.pedido} registrado.`);
  return frases.join(" ") || "Recebi sua mensagem, mas faltou informação para eu resolver sozinho. Pode me dar mais detalhes?";
}

const contar = (texto: string) => Math.max(1, Math.ceil(texto.length / 4));

/** Responde sem rede e sempre igual para a mesma entrada. Os tokens são uma estimativa pelo tamanho do texto. */
export class ModeloSimulado implements Modelo {
  readonly modo = "simulado";
  constructor(private readonly dormir: (ms: number) => Promise<void>) {}

  async responder(pedido: PedidoModelo): Promise<RespostaModelo> {
    const { tarefa } = pedido;
    let conteudo = "";
    let chamadas: RespostaModelo["chamadas"] = [];

    if (tarefa.tipo === "classificar") {
      conteudo = JSON.stringify(classificarPorPalavras(tarefa.mensagem, tarefa.categorias));
    } else {
      const texto = normalizar(tarefa.mensagem);
      const proxima = pedido.podeChamar
        ? pedido.ferramentas
            .filter((f) => !tarefa.resultados[f.nome])
            .map((f) => ({ nome: f.nome, argumentos: DECISOES[f.nome]?.(tarefa, texto) }))
            .find((c) => c.argumentos !== undefined)
        : undefined;
      if (proxima) chamadas = [{ nome: proxima.nome, argumentos: proxima.argumentos! }];
      else conteudo = redigir(tarefa);
    }

    const escrito = conteudo || JSON.stringify(chamadas);
    const tokensEntrada =
      pedido.mensagens.reduce((s, m) => s + contar(m.conteudo) + (m.chamadas ? contar(JSON.stringify(m.chamadas)) : 0), 0) +
      pedido.ferramentas.reduce((s, f) => s + contar(f.descricao) + 20, 0);
    const tokensSaida = contar(escrito);
    await this.dormir(320 + Math.round(semente(escrito + tarefa.mensagem) * 260) + tokensSaida * 5);
    return {
      modelo: "simulado",
      conteudo,
      chamadas,
      tokensEntrada,
      tokensSaida,
      custo: (tokensEntrada * PRECO.entrada + tokensSaida * PRECO.saida) / 1e6,
    };
  }
}
