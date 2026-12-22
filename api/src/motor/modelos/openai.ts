import { z } from "zod";
import type { MensagemModelo } from "@maestro/contratos";
import type { Modelo, PedidoModelo, RespostaModelo } from "./tipos.ts";

export type OpcoesOpenAI = {
  baseUrl: string;
  chave: string;
  modelo: string;
  precoEntrada: number;
  precoSaida: number;
  tempoMaximo?: number;
  buscar?: typeof fetch;
};

export class ErroModelo extends Error {
  constructor(
    readonly causa: "limite" | "indisponivel" | "acesso",
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const Resposta = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(z.object({ function: z.object({ name: z.string(), arguments: z.string() }), extra_content: z.unknown().optional() }))
            .nullish(),
        }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).nullish(),
});

const PAPEL = { sistema: "system", usuario: "user", assistente: "assistant", ferramenta: "tool" } as const;

const paraOpenAI = (m: MensagemModelo) => ({
  role: PAPEL[m.papel],
  content: m.conteudo,
  ...(m.chamadaId ? { tool_call_id: m.chamadaId } : {}),
  ...(m.chamadas?.length
    ? {
        tool_calls: m.chamadas.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.nome, arguments: JSON.stringify(c.argumentos) },
          // O Gemini exige receber de volta a assinatura que mandou junto da chamada.
          ...(c.extra === undefined ? {} : { extra_content: c.extra }),
        })),
      }
    : {}),
});

function lerArgumentos(texto: string): Record<string, unknown> {
  try {
    const valor: unknown = JSON.parse(texto || "{}");
    return valor !== null && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Fala com qualquer servidor compatível com OpenAI: NexusGate, Gemini ou outro, conforme LLM_BASE_URL. */
export class ModeloOpenAI implements Modelo {
  readonly modo = "real";
  constructor(private readonly o: OpcoesOpenAI) {}

  async responder(pedido: PedidoModelo): Promise<RespostaModelo> {
    const corpo = {
      model: this.o.modelo,
      messages: pedido.mensagens.map(paraOpenAI),
      ...(pedido.tarefa.tipo === "classificar" ? { response_format: { type: "json_object" } } : {}),
      ...(pedido.ferramentas.length > 0
        ? {
            tools: pedido.ferramentas.map((f) => {
              const { $schema: _, ...parameters } = z.toJSONSchema(f.parametros, { io: "input" });
              return { type: "function", function: { name: f.nome, description: f.descricao, parameters } };
            }),
            tool_choice: pedido.podeChamar ? "auto" : "none",
          }
        : {}),
    };

    let resposta: Response;
    let bruto: unknown;
    try {
      resposta = await (this.o.buscar ?? fetch)(`${this.o.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.o.chave}` },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(this.o.tempoMaximo ?? 30_000),
      });
      bruto = await resposta.json().catch(() => undefined);
    } catch {
      throw new ErroModelo("indisponivel", "O modelo não respondeu a tempo.");
    }
    if (resposta.status === 429) throw new ErroModelo("limite", "A cota do modelo acabou.");
    if (resposta.status === 401 || resposta.status === 403) throw new ErroModelo("acesso", "O provedor recusou a chave.");
    if (!resposta.ok) throw new ErroModelo("indisponivel", `O provedor respondeu com erro ${resposta.status}.`);

    const lido = Resposta.safeParse(bruto);
    if (!lido.success) throw new ErroModelo("indisponivel", "O provedor respondeu num formato inesperado.");
    const { message } = lido.data.choices[0]!;
    const tokensEntrada = lido.data.usage?.prompt_tokens ?? 0;
    const tokensSaida = lido.data.usage?.completion_tokens ?? 0;
    return {
      modelo: this.o.modelo,
      conteudo: message.content ?? "",
      chamadas: (message.tool_calls ?? []).map((c) => ({ nome: c.function.name, argumentos: lerArgumentos(c.function.arguments), extra: c.extra_content })),
      tokensEntrada,
      tokensSaida,
      custo: (tokensEntrada * this.o.precoEntrada + tokensSaida * this.o.precoSaida) / 1e6,
    };
  }
}
