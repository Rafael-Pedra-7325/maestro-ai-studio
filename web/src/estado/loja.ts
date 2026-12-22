import { criariaCiclo, estadoVazio, Fluxo, reduzir, temErro, validarFluxo, type Bloco, type EstadoExecucao, type Evento, type Fio, type Problema, type TipoBloco } from "@maestro/contratos";
import { create } from "zustand";
import { AdicionarBloco, EditarBloco, historicoVazio, LigarFio, MoverBlocos, registrar, Remover, Renomear, type Comando, type Historico } from "./comandos.ts";
import { coreografar, type Coreografia } from "./coreografia.ts";
import { blocoNovo, MODELOS } from "./modelos.ts";
import { relogio, useRelogio } from "./relogio.ts";

export type Origem = "api" | "navegador" | "gravada";
export type ExecucaoNaTela = { id: string; fluxo: Fluxo; mensagem: string; origem: Origem; eventos: Evento[] };
export type SituacaoApi = "ausente" | "acordando" | "pronta" | "fora";

const CHAVE_FLUXO = "maestro.fluxo";
const CHAVE_EXECUCAO = "maestro.execucao";

export function guardar(chave: string, valor: unknown) {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // Sem espaço ou em janela restrita, o estúdio funciona igual, só não lembra depois.
  }
}
export function lembrar(chave: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(chave) ?? "null");
  } catch {
    return null;
  }
}

function fluxoInicial(): { fluxo: Fluxo; modeloId: string } {
  const salvo = lembrar(CHAVE_FLUXO) as { fluxo?: unknown; modeloId?: string } | null;
  const lido = Fluxo.safeParse(salvo?.fluxo);
  return lido.success ? { fluxo: lido.data, modeloId: salvo?.modeloId ?? "" } : { fluxo: MODELOS[0]!.fluxo, modeloId: MODELOS[0]!.id };
}

type Loja = {
  fluxo: Fluxo;
  modeloId: string;
  /** Muda quando o fluxo inteiro é trocado, para a tela reenquadrar. */
  enquadrar: number;
  historico: Historico;
  problemas: Problema[];
  selecionado: string | null;
  aba: "conversa" | "bloco";
  visao: "ajustes" | "execucao";
  /** Chamada de ferramenta escolhida na partitura. */
  chamada: string | null;
  execucao: ExecucaoNaTela | null;
  api: SituacaoApi;
  modoApi: "simulado" | "real";
  recado: string | null;
  atendendo: boolean;
  dicas: { inspecionou: boolean; mudou: boolean };

  fazer(comando: Comando): void;
  desfazer(): void;
  refazer(): void;
  adicionar(tipo: TipoBloco, posicao: Bloco["posicao"]): void;
  mover(para: Map<string, Bloco["posicao"]>, peloTeclado?: boolean): void;
  ligar(de: string, para: string, saida?: string): void;
  remover(blocos: string[], fios?: string[]): void;
  editar(bloco: Bloco, campo: string, fios?: Fio[]): void;
  renomear(nome: string): void;
  trocarFluxo(fluxo: Fluxo, modeloId: string): void;
  selecionar(id: string | null, visao?: Loja["visao"], chamada?: string | null): void;
  avisar(recado: string | null): void;
};

const inicial = fluxoInicial();
let apagarRecado: ReturnType<typeof setTimeout> | undefined;

export const useLoja = create<Loja>()((set, get) => {
  const mudarFluxo = (fluxo: Fluxo, historico: Historico) => {
    const { selecionado } = get();
    set({
      fluxo,
      historico,
      problemas: validarFluxo(fluxo),
      ...(selecionado && !fluxo.blocos.some((b) => b.id === selecionado) ? { selecionado: null, aba: "conversa" as const } : {}),
    });
    guardar(CHAVE_FLUXO, { fluxo, modeloId: get().modeloId });
  };
  const idNovo = (base: string) => `${base}-${crypto.randomUUID().slice(0, 6)}`;

  return {
    ...inicial,
    enquadrar: 0,
    historico: historicoVazio(),
    problemas: validarFluxo(inicial.fluxo),
    selecionado: null,
    aba: "conversa",
    visao: "ajustes",
    chamada: null,
    execucao: null,
    api: "ausente",
    modoApi: "simulado",
    recado: null,
    atendendo: false,
    dicas: { inspecionou: false, mudou: false },

    fazer(comando) {
      mudarFluxo(comando.aplicar(get().fluxo), registrar(get().historico, comando, Date.now()));
    },
    desfazer() {
      const { historico: h, fluxo } = get();
      const comando = h.passado.at(-1);
      if (comando) mudarFluxo(comando.reverter(fluxo), { passado: h.passado.slice(0, -1), futuro: [comando, ...h.futuro], quando: 0 });
    },
    refazer() {
      const { historico: h, fluxo } = get();
      const [comando, ...futuro] = h.futuro;
      if (comando) mudarFluxo(comando.aplicar(fluxo), { passado: [...h.passado, comando], futuro, quando: 0 });
    },

    adicionar(tipo, posicao) {
      if (tipo === "mensagem" && get().fluxo.blocos.some((b) => b.tipo === "mensagem")) {
        return get().avisar("O fluxo já tem um bloco de mensagem.");
      }
      const id = idNovo(tipo);
      get().fazer(new AdicionarBloco(blocoNovo(tipo, id, posicao)));
      get().selecionar(id, "ajustes");
    },
    mover(para, peloTeclado = false) {
      const { fluxo, fazer } = get();
      const de = new Map(fluxo.blocos.filter((b) => para.has(b.id)).map((b) => [b.id, b.posicao]));
      const mudou = [...para].some(([id, p]) => de.get(id)?.x !== p.x || de.get(id)?.y !== p.y);
      if (mudou) fazer(new MoverBlocos(de, para, peloTeclado));
    },
    ligar(de, para, saida) {
      const { fluxo, fazer, avisar } = get();
      const destino = fluxo.blocos.find((b) => b.id === para);
      const origem = fluxo.blocos.find((b) => b.id === de);
      if (!destino || !origem) return;
      if (destino.tipo === "mensagem") return avisar("Nada pode entrar no bloco de mensagem: é por ele que o fluxo começa.");
      if (origem.tipo === "resposta") return avisar("A resposta é o fim do fluxo.");
      if (criariaCiclo(fluxo.fios, de, para)) return avisar("Essa ligação fecharia um ciclo, e o fluxo nunca terminaria.");
      if (fluxo.fios.some((f) => f.de === de && f.para === para && f.saida === saida)) return avisar("Esses blocos já estão ligados.");
      fazer(new LigarFio({ id: idNovo("fio"), de, para, ...(saida ? { saida } : {}) }));
    },
    remover(blocos, fios = []) {
      if (blocos.length + fios.length > 0) get().fazer(new Remover(new Set(blocos), new Set(fios)));
    },
    editar(bloco, campo, fios) {
      const { fluxo, fazer, dicas } = get();
      const antes = fluxo.blocos.find((b) => b.id === bloco.id);
      if (!antes) return;
      fazer(new EditarBloco(antes, bloco, campo, fluxo.fios, fios ?? fluxo.fios));
      if (bloco.tipo === "condicao" && !dicas.mudou) set({ dicas: { ...dicas, mudou: true } });
    },
    renomear(nome) {
      get().fazer(new Renomear(get().fluxo.nome, nome));
    },
    trocarFluxo(fluxo, modeloId) {
      set({ modeloId, execucao: null, atendendo: false, selecionado: null, aba: "conversa", enquadrar: get().enquadrar + 1 });
      guardar(CHAVE_EXECUCAO, null);
      mudarFluxo(fluxo, historicoVazio());
    },

    selecionar(id, visao, chamada = null) {
      const { dicas } = get();
      set({
        selecionado: id,
        chamada,
        aba: id ? "bloco" : "conversa",
        ...(visao ? { visao } : {}),
        ...(visao === "execucao" ? { dicas: { ...dicas, inspecionou: true } } : {}),
      });
    },
    avisar(recado) {
      clearTimeout(apagarRecado);
      set({ recado });
      if (recado) apagarRecado = setTimeout(() => set({ recado: null }), 6000);
    },
  };
});

const VAZIO = estadoVazio();
const PARADO: Coreografia = { fios: {}, chegadas: {}, fim: 0 };
const resumos = new WeakMap<Evento[], { estado: EstadoExecucao; coreografia: Coreografia }>();

/** Estado com tudo o que já chegou, sem olhar para o cursor. */
export function resumo(execucao: ExecucaoNaTela | null) {
  if (!execucao) return { estado: VAZIO, coreografia: PARADO };
  let r = resumos.get(execucao.eventos);
  if (!r) {
    const estado = reduzir(execucao.eventos);
    r = { estado, coreografia: coreografar(execucao.fluxo, estado) };
    resumos.set(execucao.eventos, r);
  }
  return r;
}
export const useResumo = () => resumo(useLoja((s) => s.execucao));

let cortado: { eventos: Evento[]; corte: number; estado: EstadoExecucao } | undefined;

/** Estado no instante do cursor. É isto que faz a volta no tempo valer para a tela inteira. */
export function useEstadoNoCursor(): EstadoExecucao {
  const eventos = useLoja((s) => s.execucao?.eventos);
  const corte = useRelogio((r) => (!eventos ? 0 : r.aoVivo || r.t >= r.total ? eventos.length : eventos.findLastIndex((e) => e.t <= r.t) + 1));
  if (!eventos) return VAZIO;
  if (corte === eventos.length) return resumo(useLoja.getState().execucao).estado;
  if (cortado?.eventos !== eventos || cortado.corte !== corte) cortado = { eventos, corte, estado: reduzir(eventos.slice(0, corte)) };
  return cortado.estado;
}

useLoja.subscribe((agora, antes) => {
  if (agora.execucao === antes.execucao) return;
  const { estado, coreografia } = resumo(agora.execucao);
  relogio.informar(estado.t, coreografia.fim, estado.status === "executando");
});

export const podeExecutar = (problemas: Problema[]) => !temErro(problemas);
export { CHAVE_EXECUCAO };
