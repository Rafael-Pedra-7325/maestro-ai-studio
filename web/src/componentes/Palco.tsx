import { tituloDoBloco, type TipoBloco } from "@maestro/contratos";
import { Background, BackgroundVariant, Controls, ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow } from "@xyflow/react";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useLoja } from "../estado/loja.ts";
import { BlocoNo, type No } from "./BlocoNo.tsx";
import { FioVivo, type FioNaTela } from "./FioVivo.tsx";
import { Paleta, TIPO_ARRASTADO } from "./Paleta.tsx";

const TIPOS_NO = { bloco: BlocoNo };
const TIPOS_FIO = { vivo: FioVivo };
const GRADE = 20;
const SETAS: Record<string, [number, number]> = { ArrowLeft: [-GRADE, 0], ArrowRight: [GRADE, 0], ArrowUp: [0, -GRADE], ArrowDown: [0, GRADE] };
const ENQUADRE = { padding: { x: "22px", y: "34px" }, maxZoom: 1.1 } as const;

function Quadro() {
  const { blocos, fios } = useLoja((s) => s.fluxo);
  const selecionado = useLoja((s) => s.selecionado);
  const enquadrar = useLoja((s) => s.enquadrar);
  const { ligar, mover, remover, adicionar, selecionar } = useLoja.getState();
  const { fitView, screenToFlowPosition } = useReactFlow<No, FioNaTela>();
  const prontos = useNodesInitialized();
  const area = useRef<HTMLDivElement>(null);
  const [nos, setNos] = useState<No[]>([]);
  const [linhas, setLinhas] = useState<FioNaTela[]>([]);

  // O fluxo é a verdade. Aqui fica só o que é da tela: seleção, medida e a posição durante o arraste.
  useEffect(() => {
    setNos((antes) =>
      blocos.map((b) => ({
        ...antes.find((n) => n.id === b.id),
        id: b.id,
        type: "bloco" as const,
        position: b.posicao,
        data: { rotulo: tituloDoBloco(b) },
        ariaLabel: `${tituloDoBloco(b)}. Setas movem, Enter abre os detalhes.`,
        selected: b.id === selecionado,
      })),
    );
  }, [blocos, selecionado]);
  useEffect(() => {
    setLinhas((antes) =>
      fios.map((f) => ({
        id: f.id,
        type: "vivo" as const,
        source: f.de,
        target: f.para,
        sourceHandle: f.saida ?? null,
        selected: antes.find((l) => l.id === f.id)?.selected,
      })),
    );
  }, [fios]);

  useEffect(() => {
    if (prontos) void fitView(ENQUADRE);
  }, [prontos, enquadrar, fitView]);
  useEffect(() => {
    const observador = new ResizeObserver(() => void fitView(ENQUADRE));
    if (area.current) observador.observe(area.current);
    return () => observador.disconnect();
  }, [fitView]);

  const teclado = (e: KeyboardEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>(".react-flow__node")?.dataset.id;
    const bloco = id && blocos.find((b) => b.id === id);
    if (!bloco) return;
    const passo = SETAS[e.key];
    if (passo) {
      e.preventDefault();
      if (selecionado !== id) selecionar(id);
      mover(new Map([[id, { x: bloco.posicao.x + passo[0], y: bloco.posicao.y + passo[1] }]]), true);
    } else if (e.key === "Enter") {
      e.preventDefault();
      selecionar(id);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(".painel-bloco h2")?.focus());
    }
  };

  const soltar = (e: DragEvent) => {
    const tipo = e.dataTransfer.getData(TIPO_ARRASTADO) as TipoBloco | "";
    if (!tipo) return;
    e.preventDefault();
    const onde = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    adicionar(tipo, { x: Math.round(onde.x - 85), y: Math.round(onde.y - 26) });
  };
  const adicionarNoMeio = (tipo: TipoBloco) => {
    const r = area.current!.getBoundingClientRect();
    const meio = screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height * 0.75 });
    // Vários cliques seguidos não empilham um bloco exatamente sobre o outro.
    const deslize = (blocos.length % 5) * 24;
    adicionar(tipo, { x: Math.round(meio.x - 85 + deslize), y: Math.round(meio.y + deslize) });
  };

  return (
    <>
      <Paleta aoEscolher={adicionarNoMeio} />
      <div className="quadro" ref={area} onKeyDown={teclado} onDragOver={(e) => e.preventDefault()} onDrop={soltar}>
        <ReactFlow
          nodes={nos}
          edges={linhas}
          nodeTypes={TIPOS_NO}
          edgeTypes={TIPOS_FIO}
          onNodesChange={(m) => setNos((n) => m.applyTo(n))}
          onEdgesChange={(m) => setLinhas((l) => m.applyTo(l))}
          onNodeClick={(_, no) => selecionar(no.id)}
          onPaneClick={() => selecionar(null)}
          onNodeDragStop={(_, _no, todos) => mover(new Map(todos.map((n) => [n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }])))}
          onConnect={(c) => ligar(c.source, c.target, c.sourceHandle ?? undefined)}
          onBeforeDelete={async ({ nodes, edges }) => {
            remover(nodes.map((n) => n.id), edges.map((l) => l.id));
            return false;
          }}
          deleteKeyCode={["Delete", "Backspace"]}
          disableKeyboardA11y
          connectionRadius={36}
          minZoom={0.3}
          maxZoom={1.8}
          forceColorMode="light"
          connectionLineStyle={{ stroke: "var(--vinho)", strokeWidth: 2 }}
        >
          <Background variant={BackgroundVariant.Dots} gap={GRADE} size={1.6} color="#e6d3d4" />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>
    </>
  );
}

export const Palco = () => (
  <ReactFlowProvider>
    <Quadro />
  </ReactFlowProvider>
);
