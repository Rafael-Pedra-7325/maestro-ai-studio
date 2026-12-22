import { temErro, validarFluxo, type Aviso, type Evento, type Pedido } from "@maestro/contratos";
import type { Banco, Registro } from "./banco.ts";
import type { Config } from "./config.ts";
import { Execucao } from "./motor/execucao.ts";
import { ModeloOpenAI } from "./motor/modelos/openai.ts";
import { ModeloComQueda } from "./motor/modelos/queda.ts";
import { ModeloSimulado } from "./motor/modelos/simulado.ts";
import type { Modelo } from "./motor/modelos/tipos.ts";

const HORA = 3_600_000;
const SIMULTANEAS_POR_SESSAO = 3;

export type Cliente = { sessao: string; ip: string; enviar: (aviso: Aviso) => void };
type Sessao = { modelo: Modelo; execucoes: number[]; tokens: { quando: number; quantos: number }[] };
type Viva = { sessao: string; execucao: Execucao; clientes: Set<Cliente> };

/** Guarda quem está rodando, quem está ouvindo e quanto cada sessão já gastou. */
export class Gerente {
  private readonly vivas = new Map<string, Viva>();
  private readonly sessoes = new Map<string, Sessao>();
  private readonly porIp = new Map<string, number[]>();
  private fechado = false;
  private readonly dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms * this.config.ritmo));

  constructor(
    private readonly banco: Banco,
    private readonly config: Config,
    private readonly registrarErro: (erro: unknown) => void,
  ) {}

  get modo() {
    return this.config.llm ? ("real" as const) : ("simulado" as const);
  }

  /** Ao ligar, continua o que estava no meio. O que esperava uma pessoa segue esperando. */
  retomarAbertas() {
    this.banco.limparAntigas(Date.now() - 24 * HORA);
    for (const id of this.banco.abertas()) {
      const viva = this.abrir(id);
      if (viva && viva.execucao.estado.status !== "pausada") this.rodar(viva.execucao.rodar());
    }
  }

  fechar() {
    this.fechado = true;
  }

  modoDaSessao(id: string) {
    return this.sessao(id).modelo.modo;
  }

  atender(cliente: Cliente, pedido: Pedido) {
    const { execucaoId } = pedido;
    const erro = (codigo: Extract<Aviso, { tipo: "erro" }>["codigo"], mensagem: string) =>
      cliente.enviar({ tipo: "erro", codigo, mensagem, execucaoId });

    if (pedido.tipo === "executar") {
      const existente = this.abrir(execucaoId);
      // Reenvio depois de uma queda de conexão: o mesmo id nunca roda duas vezes.
      if (existente) return existente.sessao === cliente.sessao ? this.ouvir(existente, cliente, 0) : erro("nao_encontrada", "Execução não encontrada.");

      const problemas = validarFluxo(pedido.fluxo);
      if (temErro(problemas)) return erro("fluxo_invalido", problemas.find((p) => p.nivel === "erro")!.mensagem);
      const limite = this.conferirLimites(cliente);
      if (limite) return erro("limite", limite);

      const registro: Registro = { id: execucaoId, sessao: cliente.sessao, fluxo: pedido.fluxo, mensagem: pedido.mensagem };
      this.banco.criar(registro);
      const viva = this.montar(registro, []);
      viva.clientes.add(cliente);
      return this.rodar(viva.execucao.rodar());
    }

    const viva = this.abrir(execucaoId);
    if (!viva || viva.sessao !== cliente.sessao) return erro("nao_encontrada", "Execução não encontrada.");
    switch (pedido.tipo) {
      case "acompanhar":
        return this.ouvir(viva, cliente, pedido.desde);
      case "assumir":
        return viva.execucao.assumir(pedido.blocoId);
      case "falar":
        if ((viva.execucao.estado.blocos[pedido.blocoId]?.falas.length ?? 0) >= 50) return erro("limite", "Esta conversa chegou ao limite de falas.");
        return viva.execucao.falar(pedido.blocoId, pedido.texto);
      case "retomar":
        return this.rodar(viva.execucao.retomar(pedido.blocoId));
    }
  }

  sair(cliente: Cliente) {
    for (const [id, viva] of this.vivas) {
      viva.clientes.delete(cliente);
      this.soltar(id, viva);
    }
  }

  /** Manda o que faltou e passa a mandar o que vier. As duas coisas no mesmo instante, sem brecha entre elas. */
  private ouvir(viva: Viva, cliente: Cliente, desde: number) {
    for (const evento of viva.execucao.eventos) if (evento.seq > desde) cliente.enviar({ tipo: "evento", execucaoId: viva.execucao.partida.id, evento });
    viva.clientes.add(cliente);
  }

  private abrir(id: string): Viva | undefined {
    const viva = this.vivas.get(id);
    if (viva) return viva;
    const registro = this.banco.ler(id);
    return registro && this.montar(registro, this.banco.eventos(id));
  }

  private montar(registro: Registro, anteriores: Evento[]): Viva {
    const sessao = this.sessao(registro.sessao);
    const clientes = new Set<Cliente>();
    const { tokensPorHora } = this.config.limites;
    const execucao = new Execucao(registro, anteriores, {
      modelo: sessao.modelo,
      agora: () => performance.now(),
      dormir: this.dormir,
      // O teto da execução é o que ela já gastou mais o que sobra para a sessão nesta hora.
      get tetoTokens() {
        return execucao.estado.tokens + tokensPorHora - somar(sessao);
      },
      gravar: (evento) => {
        if (this.fechado) throw new Error("O servidor está desligando.");
        this.banco.gravar(registro.id, evento);
        if (evento.tipo === "modelo_respondeu") sessao.tokens.push({ quando: Date.now(), quantos: evento.tokensEntrada + evento.tokensSaida });
        for (const c of clientes) c.enviar({ tipo: "evento", execucaoId: registro.id, evento });
      },
    });
    const viva: Viva = { sessao: registro.sessao, execucao, clientes };
    this.vivas.set(registro.id, viva);
    return viva;
  }

  private rodar(trabalho: Promise<unknown>) {
    trabalho
      .catch((e: unknown) => {
        if (!this.fechado) this.registrarErro(e);
      })
      .finally(() => {
        for (const [id, viva] of this.vivas) this.soltar(id, viva);
      });
  }

  /** Execução parada e sem ninguém olhando sai da memória. Ela continua inteira no SQLite. */
  private soltar(id: string, viva: Viva) {
    if (viva.clientes.size === 0 && viva.execucao.estado.status !== "executando") this.vivas.delete(id);
  }

  private sessao(id: string): Sessao {
    let sessao = this.sessoes.get(id);
    if (!sessao) {
      const simulado = new ModeloSimulado(this.dormir);
      const { llm } = this.config;
      sessao = { modelo: llm ? new ModeloComQueda(new ModeloOpenAI(llm), simulado) : simulado, execucoes: [], tokens: [] };
      this.sessoes.set(id, sessao);
    }
    return sessao;
  }

  private conferirLimites(cliente: Cliente): string | undefined {
    const limiar = Date.now() - HORA;
    this.esquecer(limiar);
    const { execucoesPorHora, execucoesPorHoraIp, tokensPorHora } = this.config.limites;
    const sessao = this.sessao(cliente.sessao);
    const doIp = this.porIp.get(cliente.ip) ?? [];
    const rodando = [...this.vivas.values()].filter((v) => v.sessao === cliente.sessao && v.execucao.estado.status === "executando").length;
    if (rodando >= SIMULTANEAS_POR_SESSAO) return "Espere uma das execuções em andamento terminar.";
    if (sessao.execucoes.length >= execucoesPorHora || doIp.length >= execucoesPorHoraIp) return "Você chegou ao limite de execuções por hora.";
    if (somar(sessao) >= tokensPorHora) return "Você chegou ao limite de tokens por hora.";
    sessao.execucoes.push(Date.now());
    this.porIp.set(cliente.ip, [...doIp, Date.now()]);
    return undefined;
  }

  private esquecer(limiar: number) {
    for (const [ip, quando] of this.porIp) {
      const recentes = quando.filter((q) => q > limiar);
      if (recentes.length > 0) this.porIp.set(ip, recentes);
      else this.porIp.delete(ip);
    }
    const emUso = new Set([...this.vivas.values()].map((v) => v.sessao));
    for (const [id, s] of this.sessoes) {
      s.execucoes = s.execucoes.filter((q) => q > limiar);
      s.tokens = s.tokens.filter((t) => t.quando > limiar);
      if (s.execucoes.length === 0 && s.tokens.length === 0 && !emUso.has(id)) this.sessoes.delete(id);
    }
  }
}

const somar = (s: Sessao) => {
  const limiar = Date.now() - HORA;
  return s.tokens.reduce((t, x) => (x.quando > limiar ? t + x.quantos : t), 0);
};
