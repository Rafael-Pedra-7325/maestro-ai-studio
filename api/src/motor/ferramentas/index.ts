import { ferramentaPorNome, normalizar } from "@maestro/contratos";
import { semente } from "../modelos/simulado.ts";
import { buscarPermitido } from "./http.ts";

export type AmbienteFerramenta = {
  /** Igual em toda repetição da mesma chamada, então repetir depois de uma queda não cria outro pedido. */
  chave: string;
  simulado: boolean;
  dormir: (ms: number) => Promise<void>;
  buscar?: typeof fetch;
  tempoMaximo?: number;
};

type Resultado = Record<string, unknown>;
type Item = { produto: string; quantidade: number };
type Executor = { latencia: number; executar(args: never, a: AmbienteFerramenta, sinal: AbortSignal): Resultado | Promise<Resultado> };

const PLANOS = { essencial: 39, profissional: 79, empresarial: 129 };
const PRATELEIRA: Record<string, { preco: number; estoque: number }> = {
  cafe: { preco: 48.9, estoque: 40 },
  acucar: { preco: 5.2, estoque: 120 },
  leite: { preco: 6.4, estoque: 60 },
  agua: { preco: 3.5, estoque: 200 },
  "pao de queijo": { preco: 32, estoque: 6 },
};

const codigo = (prefixo: string, chave: string) => `${prefixo}-${String(Math.floor(semente(chave) * 90000) + 10000)}`;
const arredondar = (v: number) => Math.round(v * 100) / 100;

/** Todos os dados daqui são fictícios, menos o CEP no modo real. */
const EXECUTORES: Record<string, Executor> = {
  buscar_fatura: {
    latencia: 84,
    executar: ({ mes, verificar_duplicidade }: { mes?: string; verificar_duplicidade?: boolean }) => {
      const qual = mes ?? "dezembro";
      return verificar_duplicidade
        ? { fatura: "F-2041", mes: qual, valor: 612, duplicada: true, faturas: [{ fatura: "F-2041", valor: 612 }, { fatura: "F-2042", valor: 612 }] }
        : { fatura: "F-1987", mes: qual, valor: 312, duplicada: false, faturas: [{ fatura: "F-1987", valor: 312 }] };
    },
  },
  gerar_segunda_via: {
    latencia: 121,
    executar: ({ fatura }: { fatura: string }) => ({ codigo_segunda_via: codigo("SV", fatura), vencimento: "28/12" }),
  },
  consultar_status: {
    latencia: 96,
    executar: ({ servico }: { servico: string }) => ({ servico, situacao: "instável desde as 9h" }),
  },
  registrar_perfil: { latencia: 70, executar: (args: Resultado) => args },
  buscar_plano: {
    latencia: 90,
    executar: ({ plano, pessoas = 5 }: { plano: keyof typeof PLANOS; pessoas?: number }) => ({
      plano,
      pessoas,
      preco: PLANOS[plano],
      valor: PLANOS[plano] * pessoas,
    }),
  },
  calcular_proposta: {
    latencia: 110,
    executar: ({ plano, pessoas, anual }: { plano: keyof typeof PLANOS; pessoas: number; anual: boolean }) => {
      const desconto = anual ? 15 : 0;
      return { plano, pessoas, desconto, total: arredondar(PLANOS[plano] * pessoas * 12 * (1 - desconto / 100)) };
    },
  },
  montar_pedido: {
    latencia: 60,
    executar: ({ itens, cep }: { itens: Item[]; cep?: string }) => ({
      itens,
      resumo_itens: itens.map((i) => `${i.quantidade} de ${i.produto}`).join(", "),
      ...(cep ? { cep } : {}),
    }),
  },
  consultar_cep: {
    latencia: 140,
    executar: async ({ cep }: { cep: string }, a: AmbienteFerramenta, sinal: AbortSignal) => {
      const numeros = cep.replace(/\D/g, "");
      if (numeros.length !== 8) throw new Error("O CEP precisa ter 8 dígitos.");
      if (a.simulado) return { endereco: numeros === "01310100" ? "Avenida Paulista, São Paulo, SP" : "Rua de Exemplo, São Paulo, SP" };
      const r = (await buscarPermitido(`https://viacep.com.br/ws/${numeros}/json/`, sinal, a.buscar)) as Record<string, unknown>;
      if (r.erro) throw new Error("CEP não encontrado.");
      return { endereco: [r.logradouro, r.localidade, r.uf].filter((p) => typeof p === "string" && p).join(", ") };
    },
  },
  consultar_estoque: {
    latencia: 105,
    executar: ({ itens }: { itens: Item[] }) => {
      const falta = itens.filter((i) => (PRATELEIRA[normalizar(i.produto)]?.estoque ?? 0) < i.quantidade);
      const total = itens.reduce((s, i) => s + (PRATELEIRA[normalizar(i.produto)]?.preco ?? 0) * i.quantidade, 0);
      return { itens, tem_estoque: falta.length === 0, faltando: falta.map((i) => i.produto).join(", "), total: arredondar(total) };
    },
  },
  registrar_pedido: {
    latencia: 130,
    executar: ({ total }: { total: number }, a: AmbienteFerramenta) => ({ pedido: codigo("P", a.chave), total }),
  },
};

export type RetornoFerramenta = { ok: boolean; resultado: Resultado };

/** Valida os argumentos, respeita o tempo máximo e transforma qualquer falha em resultado, sem derrubar o motor. */
export async function chamarFerramenta(nome: string, argumentos: Resultado, a: AmbienteFerramenta): Promise<RetornoFerramenta> {
  const falha = (erro: string): RetornoFerramenta => ({ ok: false, resultado: { erro } });
  const descricao = ferramentaPorNome(nome);
  const executor = Object.hasOwn(EXECUTORES, nome) ? EXECUTORES[nome] : undefined;
  if (!descricao || !executor) return falha(`A ferramenta "${nome}" não existe no catálogo.`);

  const lidos = descricao.parametros.safeParse(argumentos);
  if (!lidos.success) return falha(`Argumento inválido: ${lidos.error.issues.map((i) => i.path.join(".")).join(", ")}.`);

  const controle = new AbortController();
  let alarme: ReturnType<typeof setTimeout> | undefined;
  const tempoEsgotado = new Promise<never>((_, rejeitar) => {
    alarme = setTimeout(() => {
      controle.abort();
      rejeitar(new Error("A ferramenta passou do tempo máximo."));
    }, a.tempoMaximo ?? 5000);
  });
  try {
    const trabalho = async () => {
      await a.dormir(executor.latencia);
      return executor.executar(lidos.data as never, a, controle.signal);
    };
    return { ok: true, resultado: await Promise.race([trabalho(), tempoEsgotado]) };
  } catch (e) {
    return falha(e instanceof Error ? e.message : "A ferramenta falhou.");
  } finally {
    clearTimeout(alarme);
  }
}
