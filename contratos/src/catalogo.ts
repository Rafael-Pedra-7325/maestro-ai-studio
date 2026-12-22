import { z } from "zod";

export type Campo = { campo: string; rotulo: string };

export type DescricaoFerramenta = {
  nome: string;
  titulo: string;
  descricao: string;
  parametros: z.ZodObject;
  /** Campos que entram nos dados do fluxo depois da chamada. */
  devolve: Campo[];
  rede: boolean;
};

const Item = z.object({
  produto: z.string().max(60).describe("Nome do produto"),
  quantidade: z.coerce.number().int().min(1).max(999),
});

/** Catálogo fechado: o visitante escolhe daqui, nunca escreve ferramenta nova. */
export const FERRAMENTAS: DescricaoFerramenta[] = [
  {
    nome: "buscar_fatura",
    titulo: "Buscar fatura",
    descricao: "Busca as faturas recentes do cliente. Use sempre que o assunto for cobrança.",
    parametros: z.object({
      mes: z.string().max(20).optional().describe("Mês citado pelo cliente, se houver"),
      verificar_duplicidade: z.boolean().optional().describe("true se o cliente diz que pagou ou foi cobrado mais de uma vez"),
    }),
    devolve: [
      { campo: "valor", rotulo: "Valor da fatura" },
      { campo: "fatura", rotulo: "Número da fatura" },
      { campo: "duplicada", rotulo: "Cobrança em dobro" },
      { campo: "mes", rotulo: "Mês da fatura" },
    ],
    rede: false,
  },
  {
    nome: "gerar_segunda_via",
    titulo: "Gerar segunda via",
    descricao: "Gera a segunda via de uma fatura que não esteja duplicada.",
    parametros: z.object({ fatura: z.string().max(30).describe("Número devolvido por buscar_fatura") }),
    devolve: [
      { campo: "vencimento", rotulo: "Novo vencimento" },
      { campo: "codigo_segunda_via", rotulo: "Código da segunda via" },
    ],
    rede: false,
  },
  {
    nome: "consultar_status",
    titulo: "Consultar status",
    descricao: "Mostra a situação atual dos serviços da empresa. Use em problemas técnicos.",
    parametros: z.object({ servico: z.string().max(60).describe("Serviço com problema, por exemplo acesso ou aplicativo") }),
    devolve: [
      { campo: "situacao", rotulo: "Situação do serviço" },
      { campo: "servico", rotulo: "Serviço consultado" },
    ],
    rede: false,
  },
  {
    nome: "registrar_perfil",
    titulo: "Registrar perfil",
    descricao: "Guarda o tamanho da equipe e o ramo do cliente. Chame uma vez com o que a mensagem disser.",
    parametros: z.object({
      pessoas: z.coerce.number().int().min(1).max(10000).describe("Quantas pessoas vão usar"),
      ramo: z.string().max(60).describe("Ramo do cliente, ou 'não informado'"),
    }),
    devolve: [
      { campo: "pessoas", rotulo: "Tamanho da equipe" },
      { campo: "ramo", rotulo: "Ramo do cliente" },
    ],
    rede: false,
  },
  {
    nome: "buscar_plano",
    titulo: "Buscar plano",
    descricao: "Busca preço e recursos de um plano: essencial, profissional ou empresarial.",
    parametros: z.object({
      plano: z.enum(["essencial", "profissional", "empresarial"]),
      pessoas: z.coerce.number().int().min(1).max(10000).optional().describe("Tamanho da equipe, padrão 5"),
    }),
    devolve: [
      { campo: "plano", rotulo: "Plano" },
      { campo: "preco", rotulo: "Preço por pessoa ao mês" },
      { campo: "valor", rotulo: "Valor mensal" },
    ],
    rede: false,
  },
  {
    nome: "calcular_proposta",
    titulo: "Calcular proposta",
    descricao: "Calcula o total de um ano com o desconto permitido.",
    parametros: z.object({
      plano: z.enum(["essencial", "profissional", "empresarial"]),
      pessoas: z.coerce.number().int().min(1).max(10000),
      anual: z.boolean().describe("true se o pagamento for anual"),
    }),
    devolve: [
      { campo: "total", rotulo: "Total de um ano" },
      { campo: "desconto", rotulo: "Desconto em %" },
    ],
    rede: false,
  },
  {
    nome: "montar_pedido",
    titulo: "Montar pedido",
    descricao: "Transforma a mensagem solta em lista de itens. Use os nomes: café, açúcar, leite, água, pão de queijo.",
    parametros: z.object({
      itens: z.array(Item).min(1).max(20),
      cep: z.string().max(10).optional().describe("CEP com 8 dígitos, se o cliente informou"),
    }),
    devolve: [
      { campo: "itens", rotulo: "Itens do pedido" },
      { campo: "resumo_itens", rotulo: "Itens por extenso" },
      { campo: "cep", rotulo: "CEP de entrega" },
    ],
    rede: false,
  },
  {
    nome: "consultar_cep",
    titulo: "Consultar CEP",
    descricao: "Descobre rua e cidade de um CEP brasileiro.",
    parametros: z.object({ cep: z.string().max(10).describe("CEP com 8 dígitos") }),
    devolve: [{ campo: "endereco", rotulo: "Endereço de entrega" }],
    rede: true,
  },
  {
    nome: "consultar_estoque",
    titulo: "Consultar estoque",
    descricao: "Confere se há estoque para todos os itens e soma os preços.",
    parametros: z.object({ itens: z.array(Item).min(1).max(20) }),
    devolve: [
      { campo: "tem_estoque", rotulo: "Tem estoque" },
      { campo: "faltando", rotulo: "Itens em falta" },
      { campo: "total", rotulo: "Total do pedido" },
    ],
    rede: false,
  },
  {
    nome: "registrar_pedido",
    titulo: "Registrar pedido",
    descricao: "Registra o pedido e devolve o número.",
    parametros: z.object({ itens: z.array(Item).min(1).max(20), total: z.coerce.number().min(0) }),
    devolve: [{ campo: "pedido", rotulo: "Número do pedido" }],
    rede: false,
  },
];

const porNome = new Map(FERRAMENTAS.map((f) => [f.nome, f]));
export const ferramentaPorNome = (nome: string) => porNome.get(nome);
