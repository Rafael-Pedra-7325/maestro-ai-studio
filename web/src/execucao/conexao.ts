import { Aviso, type Pedido } from "@maestro/contratos";

const ESPERA_MAXIMA = 8000;
/** O plano grátis leva cerca de um minuto para acordar. Depois disto a tela diz que a API está fora. */
const TEMPO_PARA_ACORDAR = 120_000;

type Ouvintes = { aoReceber: (aviso: Aviso) => void; aoMudar: (situacao: "acordando" | "pronta" | "fora") => void };

/** Mantém um WebSocket de pé: acorda a API, entra com a sessão e volta sozinho quando a rede cai. */
export class Conexao {
  private ws?: WebSocket;
  private pronta = false;
  private tentativas = 0;
  private desde = Date.now();

  constructor(
    private readonly url: string,
    private readonly sessao: string,
    private readonly ouvintes: Ouvintes,
  ) {}

  conectar = () => {
    const ws = new WebSocket(`${this.url.replace(/^http/, "ws")}/ao-vivo`);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ tipo: "entrar", sessao: this.sessao }));
    ws.onmessage = (m: MessageEvent<string>) => {
      const aviso = Aviso.safeParse(JSON.parse(m.data));
      if (!aviso.success) return;
      if (aviso.data.tipo === "pronto") {
        this.pronta = true;
        this.tentativas = 0;
        this.ouvintes.aoMudar("pronta");
      }
      this.ouvintes.aoReceber(aviso.data);
    };
    ws.onclose = () => {
      if (this.pronta) this.desde = Date.now();
      this.pronta = false;
      this.ouvintes.aoMudar(Date.now() - this.desde > TEMPO_PARA_ACORDAR ? "fora" : "acordando");
      setTimeout(this.conectar, Math.min(ESPERA_MAXIMA, 500 * 2 ** this.tentativas++));
    };
  };

  enviar(pedido: Pedido): boolean {
    if (!this.pronta || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(pedido));
    return true;
  }
}
