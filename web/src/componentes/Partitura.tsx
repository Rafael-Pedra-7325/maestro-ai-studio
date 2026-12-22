import { tituloDoBloco, type EstadoBloco, type EstadoExecucao, type TipoBloco } from "@maestro/contratos";
import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useEstadoNoCursor, useLoja, useResumo } from "../estado/loja.ts";
import { relogio, useRelogio } from "../estado/relogio.ts";
import { estreita } from "../tela.ts";
import { custo, duracao, segundos, tokens } from "../formato.ts";
import { Icone } from "./Icone.tsx";

type Nota = {
  chave: string;
  blocoId: string;
  chamadaId?: string;
  titulo: string;
  tipo: TipoBloco;
  inicio: number;
  fim?: number;
  dentro?: string;
  aoLado?: string;
  fermata?: boolean;
};

function escrever(estado: EstadoExecucao, titulos: Map<string, { titulo: string; tipo: TipoBloco }>): Nota[] {
  return estado.ordem.flatMap((id) => {
    const b: EstadoBloco = estado.blocos[id]!;
    const { titulo, tipo } = titulos.get(id)!;
    const pausa = b.resumo !== undefined;
    const nota: Nota = {
      chave: id,
      blocoId: id,
      titulo,
      tipo,
      inicio: b.inicio,
      fim: b.fim ?? (b.status === "pausado" ? b.inicio : undefined),
      dentro: b.tokens > 0 ? tokens(b.tokens) : undefined,
      aoLado: pausa ? (b.status === "pausado" ? "em espera" : "pessoa respondeu") : b.status === "falhou" ? "falhou" : undefined,
      fermata: pausa,
    };
    return [
      nota,
      ...b.ferramentas.map((f): Nota => ({
        chave: `${id}:${f.chamadaId}`,
        blocoId: id,
        chamadaId: f.chamadaId,
        titulo: f.ferramenta,
        tipo: "ferramenta",
        inicio: Math.max(0, f.t - f.ms),
        fim: f.t,
        aoLado: f.ok ? duracao(f.ms) : "falhou",
      })),
    ];
  });
}

const ESCALAS = [2500, 5000, 10_000, 20_000, 40_000, 80_000];
/** Oito linhas cabem com folga. Fluxos maiores apertam um pouco antes de precisar rolar. */
const alturaDaLinha = (linhas: number) => Math.max(20, Math.min(27, Math.floor(208 / linhas)));
const VELOCIDADES = [0.5, 1, 2];

/** Fermata: o sinal de pausa da partitura marca onde o fluxo esperou uma pessoa. */
const Fermata = () => (
  <svg className="fermata" width="26" height="18" viewBox="0 0 26 18" aria-hidden="true">
    <path d="M2 16C2 7 7 2.5 13 2.5S24 7 24 16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="13" cy="13.5" r="2.6" fill="currentColor" />
  </svg>
);

export function Partitura() {
  const execucao = useLoja((s) => s.execucao);
  const escolhido = useLoja((s) => (s.visao === "execucao" ? (s.chamada ? `${s.selecionado}:${s.chamada}` : s.selecionado) : null));
  const fluxo = useLoja((s) => s.fluxo);
  const { estado, coreografia } = useResumo();
  const noCursor = useEstadoNoCursor();
  const tocando = useRelogio((r) => r.tocando);
  const aoVivo = useRelogio((r) => r.aoVivo);
  const velocidade = useRelogio((r) => r.velocidade);
  const area = useRef<HTMLDivElement>(null);
  const pistas = useRef<HTMLDivElement>(null);

  const notas = useMemo(
    () => (execucao ? escrever(estado, new Map(execucao.fluxo.blocos.map((b) => [b.id, { titulo: tituloDoBloco(b), tipo: b.tipo }]))) : []),
    [execucao, estado],
  );
  const correndo = estado.status === "executando";
  const escala = useRelogio((r) => (correndo ? (ESCALAS.find((e) => e >= r.t * 1.02) ?? r.t * 1.2) : Math.max(estado.t * 1.03, 400)));

  useEffect(() => {
    const desenhar = () => area.current?.style.setProperty("--t", String(Math.min(relogio.t, Math.max(relogio.total, correndo ? relogio.t : 0)) / escala));
    desenhar();
    return relogio.assinar(desenhar);
  }, [escala, correndo]);

  const instantes = useMemo(() => [...new Set(notas.flatMap((n) => [n.inicio, ...(n.fim === undefined ? [] : [n.fim])]))].sort((a, b) => a - b), [notas]);
  const pular = (sentido: 1 | -1) => {
    const t = relogio.t;
    const alvo = sentido === 1 ? instantes.find((i) => i > t + 1) : instantes.findLast((i) => i < Math.min(t, relogio.total) - 1);
    relogio.irPara(alvo ?? (sentido === 1 ? relogio.total : 0));
  };
  const arrastar = (e: PointerEvent) => {
    if (!execucao || (e.type === "pointermove" && !(e.buttons & 1))) return;
    if ((e.target as HTMLElement).closest(".nota") && e.type === "pointerdown") return;
    const r = pistas.current!.getBoundingClientRect();
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    relogio.irPara(((e.clientX - r.left) / r.width) * escala);
  };
  const teclar = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") pular(1);
    else if (e.key === "ArrowLeft") pular(-1);
    else if (e.key === "Home") relogio.irPara(0);
    else if (e.key === "End") relogio.irAoFim();
    else return;
    e.preventDefault();
  };
  const abrir = (n: Nota) => {
    if (!correndo) relogio.irPara(Math.max(n.inicio, n.chamadaId ? n.fim! : (coreografia.chegadas[n.blocoId] ?? 0)));
    useLoja.getState().selecionar(n.blocoId, "execucao", n.chamadaId ?? null);
  };

  return (
    <section className="partitura" aria-label="Partitura da execução">
      <header>
        <h2>Partitura da execução</h2>
        <div className="transporte" role="group" aria-label="Reprodução">
          <button type="button" onClick={() => relogio.irPara(0)} disabled={!execucao} aria-label="Voltar ao início"><Icone nome="inicio" /></button>
          <button type="button" onClick={() => pular(-1)} disabled={!execucao} aria-label="Passo anterior"><Icone nome="anterior" /></button>
          <button type="button" className="tocar" onClick={() => (tocando ? relogio.pausar() : relogio.tocar())} disabled={!execucao} aria-label={tocando ? "Pausar" : "Tocar"}>
            <Icone nome={tocando ? "pausar" : "tocar"} />
          </button>
          <button type="button" onClick={() => pular(1)} disabled={!execucao} aria-label="Próximo passo"><Icone nome="seguinte" /></button>
          <button
            type="button"
            className="velocidade"
            onClick={() => relogio.mudarVelocidade(VELOCIDADES[(VELOCIDADES.indexOf(velocidade) + 1) % VELOCIDADES.length]!)}
            disabled={!execucao}
            aria-label={`Velocidade ${velocidade.toLocaleString("pt-BR")} vezes`}
          >
            {velocidade.toLocaleString("pt-BR")}×
          </button>
          {correndo && !aoVivo && (
            <button type="button" className="ao-vivo" onClick={() => relogio.irAoFim()}>
              Voltar ao vivo
            </button>
          )}
        </div>
        {execucao && (
          <p className="medidas">
            <Tempo /> <span>{tokens(noCursor.tokens)}</span> <span>{custo(noCursor.custo)}</span>
            {estado.modo === "simulado" && <small>tokens e custo estimados</small>}
          </p>
        )}
      </header>

      {!execucao ? (
        <div className="pauta-vazia">
          {fluxo.blocos.slice(0, 5).map((b) => (
            <div key={b.id}><span>{tituloDoBloco(b)}</span></div>
          ))}
          <p>Aperte Executar fluxo. Cada bloco vira uma nota aqui, com tempo, tokens e custo.</p>
        </div>
      ) : (
        <div className="pauta" ref={area} style={{ "--altura": `${alturaDaLinha(notas.length)}px` } as CSSProperties}>
          <div className="nomes">
            {notas.map((n) => (
              <button key={n.chave} type="button" data-ferramenta={n.chamadaId ? true : undefined} aria-pressed={escolhido === n.chave} onClick={() => abrir(n)}>
                {n.titulo}
              </button>
            ))}
          </div>
          <div className="pistas" ref={pistas} onPointerDown={arrastar} onPointerMove={arrastar}>
            {notas.map((n) => (
              <div className="pista" key={n.chave}>
                <NotaNaPista nota={n} escala={escala} escolhida={escolhido === n.chave} aoAbrir={() => abrir(n)} />
              </div>
            ))}
            <div
              className="cursor"
              role="slider"
              tabIndex={0}
              aria-label="Instante da execução"
              aria-valuemin={0}
              aria-valuemax={Math.round(estado.t)}
              aria-valuenow={Math.round(Math.min(relogio.t, estado.t))}
              aria-valuetext={segundos(Math.min(relogio.t, estado.t))}
              onKeyDown={teclar}
            />
          </div>
        </div>
      )}
    </section>
  );
}

function NotaNaPista({ nota: n, escala, escolhida, aoAbrir }: { nota: Nota; escala: number; escolhida: boolean; aoAbrir: () => void }) {
  const tocada = useRelogio((r) => r.t >= n.inicio);
  const largura = n.fim === undefined ? undefined : (n.fim - n.inicio) / escala;
  // Texto que não cabe na nota vai para o lado dela.
  const cabe = largura === undefined || largura > (estreita.matches ? 0.32 : 0.09);
  const aoLado = n.aoLado ?? (cabe ? undefined : n.dentro);
  const naBorda = (n.fim ?? n.inicio) / escala > (estreita.matches ? 0.7 : 0.88);
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`nota tipo-${n.tipo}`}
      data-fermata={n.fermata || undefined}
      data-borda={naBorda || undefined}
      data-futura={!tocada || undefined}
      data-escolhida={escolhida || undefined}
      style={{ left: `${(n.inicio / escala) * 100}%`, width: largura === undefined ? `calc((var(--t) - ${n.inicio / escala}) * 100%)` : `${largura * 100}%` }}
      title={`${n.titulo}, ${n.fim === undefined ? "em andamento" : duracao(n.fim - n.inicio)}`}
      onClick={aoAbrir}
    >
      {n.fermata ? <Fermata /> : cabe && n.dentro && <span>{n.dentro}</span>}
      {aoLado && <em>{aoLado}</em>}
    </button>
  );
}

function Tempo() {
  const { estado } = useResumo();
  const agora = useRelogio((r) => Math.floor((estado.status === "executando" && r.aoVivo ? r.t : Math.min(r.t, estado.t)) / 10) * 10);
  return (
    <span>
      {agora < estado.t - 10 ? `${segundos(agora)} de ` : ""}
      {segundos(Math.max(estado.t, estado.status === "executando" ? agora : 0))}
    </span>
  );
}
