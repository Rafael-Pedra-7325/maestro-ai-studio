import { ErroModelo } from "./openai.ts";
import type { Modelo, PedidoModelo, RespostaModelo } from "./tipos.ts";

const EXPLICACAO = {
  limite: "A cota gratuita do modelo acabou. Esta sessão continua no modo simulado.",
  indisponivel: "O modelo está fora do ar. Esta sessão continua no modo simulado.",
  acesso: "O provedor recusou o acesso ao modelo. Esta sessão continua no modo simulado.",
};

/** Uma por sessão: depois da primeira falha do modelo real, a sessão fica no simulado e avisa. */
export class ModeloComQueda implements Modelo {
  private caiu = false;
  constructor(
    private readonly real: Modelo,
    private readonly simulado: Modelo,
  ) {}

  get modo() {
    return this.caiu ? "simulado" : "real";
  }

  async responder(pedido: PedidoModelo): Promise<RespostaModelo> {
    if (this.caiu) return this.simulado.responder(pedido);
    try {
      return await this.real.responder(pedido);
    } catch (e) {
      if (!(e instanceof ErroModelo)) throw e;
      const jaAvisado = this.caiu;
      this.caiu = true;
      return { ...(await this.simulado.responder(pedido)), aviso: jaAvisado ? undefined : EXPLICACAO[e.causa] };
    }
  }
}
