import { Evento, Fluxo, type Aviso, type Pedido } from "@maestro/contratos";
import { Execucao } from "@motor/execucao.ts";
import { ModeloSimulado } from "@motor/modelos/simulado.ts";
import { CHAVE_EXECUCAO, guardar, lembrar, podeExecutar, resumo, useLoja, type ExecucaoNaTela, type Origem } from "../estado/loja.ts";
import { gravacaoDe, MODELOS } from "../estado/modelos.ts";
import { relogio } from "../estado/relogio.ts";
import { Conexao } from "./conexao.ts";

const CHAVE_SESSAO = "maestro.sessao";
const URL_API: string | undefined = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:3333" : undefined);
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let conexao: Conexao | undefined;
/** Motor rodando nesta aba, quando a API não está disponível. */
let motor: Execucao | undefined;

const atual = () => useLoja.getState().execucao;

function mostrar(execucao: ExecucaoNaTela) {
  useLoja.setState({ execucao });
  guardar(CHAVE_EXECUCAO, execucao);
}

let fila: { id: string; evento: Evento }[] = [];

/** Junta os eventos do mesmo instante numa entrega só. Desenhar a cada um atrasaria o motor desta aba. */
function receber(id: string, evento: Evento) {
  if (fila.push({ id, evento }) === 1) setTimeout(entregar);
}

function entregar() {
  const chegaram = fila;
  fila = [];
  const execucao = atual();
  if (!execucao) return;
  const eventos = [...execucao.eventos];
  for (const { id, evento } of chegaram) {
    if (id !== execucao.id || evento.seq <= eventos.length) continue;
    if (evento.seq > eventos.length + 1) {
      // Buraco na numeração: pede de novo a partir do último que chegou.
      conexao?.enviar({ tipo: "acompanhar", execucaoId: id, desde: eventos.length });
      break;
    }
    eventos.push(evento);
    if (evento.tipo === "aviso") useLoja.getState().avisar(evento.texto);
    if (evento.tipo === "execucao_falhou") useLoja.getState().avisar(evento.erro);
  }
  if (eventos.length > execucao.eventos.length) mostrar({ ...execucao, eventos });
}

/** O mesmo motor da API, só que aqui, no modo simulado, a partir dos eventos que a tela já tem. */
function ligarMotor(execucao: ExecucaoNaTela): Execucao {
  motor = new Execucao(execucao, execucao.eventos, {
    modelo: new ModeloSimulado(dormir),
    agora: () => performance.now(),
    dormir,
    tetoTokens: 80_000,
    gravar: (evento) => receber(execucao.id, evento),
  });
  return motor;
}

const relatar = (e: unknown) => {
  console.error(e);
  useLoja.getState().avisar("A execução parou por um erro inesperado. Tente executar de novo.");
};

function continuarNoNavegador(execucao: ExecucaoNaTela) {
  const local = { ...execucao, origem: "navegador" as const };
  mostrar(local);
  return ligarMotor(local);
}

export async function executar() {
  const { fluxo, modeloId, problemas, api } = useLoja.getState();
  if (!podeExecutar(problemas)) return;
  const entrada = fluxo.blocos.find((b) => b.tipo === "mensagem");
  const mensagem = entrada?.config.exemplo.trim();
  if (!mensagem) return useLoja.getState().avisar("Escreva a mensagem do cliente antes de executar.");

  const id = crypto.randomUUID();
  const comecar = (origem: Origem, eventos: Evento[] = []) => {
    motor = undefined;
    useLoja.setState({ atendendo: false, recado: null });
    relogio.comecar(origem !== "gravada");
    const execucao = { id, fluxo, mensagem, origem, eventos };
    mostrar(execucao);
    return execucao;
  };

  if (api === "pronta") {
    comecar("api");
    if (conexao?.enviar({ tipo: "executar", execucaoId: id, fluxo, mensagem })) return;
  }
  const original = MODELOS.find((m) => m.id === modeloId)?.fluxo;
  if (original && JSON.stringify(original) === JSON.stringify(fluxo)) {
    const gravada = await gravacaoDe(modeloId).catch(() => undefined);
    if (gravada?.length) return void comecar("gravada", gravada);
  }
  const execucao = comecar("navegador");
  // Deixa a tela desenhar primeiro, para esse tempo não entrar na conta do primeiro bloco.
  setTimeout(() => ligarMotor(execucao).rodar().catch(relatar));
}

/** Uma gravação que pausou vira execução viva assim que alguém assume a conversa. */
function comPessoa(naApi: (e: ExecucaoNaTela) => Pedido, aqui: (m: Execucao) => unknown) {
  const execucao = atual();
  if (!execucao) return;
  if (execucao.origem === "api") {
    if (!conexao?.enviar(naApi(execucao))) useLoja.getState().avisar("A API está reconectando. Tente de novo em alguns segundos.");
    return;
  }
  const vivo = execucao.origem === "navegador" && motor ? motor : continuarNoNavegador(execucao);
  if (execucao.origem === "gravada") relogio.irAoFim();
  Promise.resolve(aqui(vivo)).catch(relatar);
}

export const assumir = (blocoId: string) => {
  useLoja.setState({ atendendo: true });
  comPessoa((e) => ({ tipo: "assumir", execucaoId: e.id, blocoId }), (m) => m.assumir(blocoId));
};
export const falar = (blocoId: string, texto: string) =>
  comPessoa((e) => ({ tipo: "falar", execucaoId: e.id, blocoId, texto }), (m) => m.falar(blocoId, texto));
export const devolver = (blocoId: string) => {
  relogio.irAoFim();
  useLoja.setState({ atendendo: false, aba: "conversa" });
  comPessoa((e) => ({ tipo: "retomar", execucaoId: e.id, blocoId }), (m) => m.retomar(blocoId));
};

function aoReceber(aviso: Aviso) {
  const { avisar } = useLoja.getState();
  const execucao = atual();
  if (aviso.tipo === "pronto") {
    useLoja.setState({ modoApi: aviso.modo });
    // Voltou a conexão ou a aba foi reaberta: pede só os eventos que faltam.
    if (execucao?.origem === "api" && !["terminada", "falhou"].includes(resumo(execucao).estado.status)) {
      conexao!.enviar(
        execucao.eventos.length > 0
          ? { tipo: "acompanhar", execucaoId: execucao.id, desde: execucao.eventos.length }
          : { tipo: "executar", execucaoId: execucao.id, fluxo: execucao.fluxo, mensagem: execucao.mensagem },
      );
    }
    return;
  }
  if (aviso.tipo === "evento") return receber(aviso.execucaoId, aviso.evento);
  if (aviso.codigo === "nao_encontrada" && execucao && aviso.execucaoId === execucao.id) {
    // O SQLite do plano grátis some quando a API reinicia, mas a aba ainda tem os eventos.
    avisar("A API reiniciou e perdeu esta execução. Continuando daqui mesmo, no modo simulado.");
    return void continuarNoNavegador(execucao).rodar().catch(relatar);
  }
  if (execucao && aviso.execucaoId === execucao.id && execucao.eventos.length === 0) {
    useLoja.setState({ execucao: null });
    guardar(CHAVE_EXECUCAO, null);
  }
  avisar(aviso.mensagem);
}

function sessao(): string {
  const salva = lembrar(CHAVE_SESSAO);
  if (typeof salva === "string") return salva;
  const nova = crypto.randomUUID();
  guardar(CHAVE_SESSAO, nova);
  return nova;
}

function reabrir() {
  const salva = lembrar(CHAVE_EXECUCAO) as Partial<ExecucaoNaTela> | null;
  const fluxo = Fluxo.safeParse(salva?.fluxo);
  const eventos = Evento.array().safeParse(salva?.eventos);
  if (!salva?.id || !salva.mensagem || !salva.origem || !fluxo.success || !eventos.success) return;
  const execucao: ExecucaoNaTela = { id: salva.id, mensagem: salva.mensagem, origem: salva.origem, fluxo: fluxo.data, eventos: eventos.data };
  if (execucao.origem === "api" && !URL_API) execucao.origem = "navegador";
  useLoja.setState({ execucao });
  relogio.irAoFim();
  if (execucao.origem === "navegador") ligarMotor(execucao).rodar().catch(relatar);
}

let ligado = false;
export function ligar() {
  if (ligado) return;
  ligado = true;
  reabrir();
  if (!URL_API) return;
  useLoja.setState({ api: "acordando" });
  conexao = new Conexao(URL_API.replace(/\/$/, ""), sessao(), { aoReceber, aoMudar: (api) => useLoja.setState({ api }) });
  conexao.conectar();
}
