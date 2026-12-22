import { Evento, type Bloco, type Fluxo, type TipoBloco } from "@maestro/contratos";
import pedido from "@fluxos/pedido.json";
import triagem from "@fluxos/triagem.json";
import vendas from "@fluxos/vendas.json";

export type ModeloPronto = { id: string; nome: string; fluxo: Fluxo; exemplos: { rotulo: string; texto: string }[] };

export const MODELOS: ModeloPronto[] = [
  {
    id: "triagem",
    nome: "Triagem de suporte",
    fluxo: triagem as Fluxo,
    exemplos: [
      { rotulo: "Segunda via", texto: "Oi! Perdi o boleto e preciso da segunda via da fatura de dezembro." },
      { rotulo: "Cobrança em dobro", texto: "Fui cobrado duas vezes no mesmo mês. Quero falar com uma pessoa." },
      { rotulo: "Quanto custa", texto: "Quanto custa o plano essencial para 6 pessoas?" },
      { rotulo: "Não entra", texto: "Não consigo entrar no aplicativo, dá erro de senha." },
    ],
  },
  {
    id: "vendas",
    nome: "Vendas com vários agentes",
    fluxo: vendas as Fluxo,
    exemplos: [
      { rotulo: "Clínica com 12", texto: "Somos uma clínica com 12 pessoas e queremos o plano profissional, com pagamento anual. Fica quanto?" },
      { rotulo: "Escola com 40", texto: "Somos uma escola com 40 pessoas e queremos o plano empresarial, pagamento anual." },
    ],
  },
  {
    id: "pedido",
    nome: "Pedido por mensagem",
    fluxo: pedido as Fluxo,
    exemplos: [
      { rotulo: "Café e leite", texto: "opa, manda 3 pacotes de café e duas caixas de leite pra mim? o cep é 01310-100, valeu" },
      { rotulo: "Sem estoque", texto: "bom dia, quero 10 pães de queijo e 2 cafés pra hoje, cep 01310-100" },
    ],
  },
];

/** Execuções reais do motor, gravadas por `npm run gravar`. Carregam só quando a API não está de pé. */
export async function gravacaoDe(modeloId: string): Promise<Evento[] | undefined> {
  const { default: gravacoes } = await import("../gravacoes.json");
  const eventos = (gravacoes as Record<string, unknown[]>)[modeloId];
  return eventos?.map((e) => Evento.parse(e));
}

export function blocoNovo(tipo: TipoBloco, id: string, posicao: Bloco["posicao"]): Bloco {
  const comum = { id, nome: "", posicao };
  switch (tipo) {
    case "mensagem":
      return { ...comum, tipo, config: { exemplo: "Oi! Preciso de ajuda com a minha fatura." } };
    case "classificar":
      return {
        ...comum,
        tipo,
        config: {
          instrucoes: "Escolha a categoria que melhor descreve a mensagem.",
          categorias: [
            { id: "cobrança", descricao: "faturas, pagamentos e segunda via" },
            { id: "vendas", descricao: "planos, preços e contratação" },
            { id: "técnico", descricao: "erros, acesso e lentidão" },
          ],
        },
      };
    case "agente":
      return { ...comum, tipo, config: { instrucoes: "Você atende clientes com clareza e educação.", ferramentas: [], maxPassos: 4 } };
    case "ferramenta":
      return { ...comum, tipo, config: { ferramenta: "consultar_estoque", argumentos: { itens: "{{itens}}" } } };
    case "condicao":
      return { ...comum, tipo, config: { campo: "valor", operador: "maior", valor: "500" } };
    case "pessoa":
      return { ...comum, tipo, config: { pendencia: "como responder ao cliente." } };
    case "resposta":
      return { ...comum, tipo, config: { modelo: "{{texto}}" } };
  }
}
