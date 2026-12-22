import { portasDe, tituloDoBloco, type Bloco } from "@maestro/contratos";
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import { memo, useEffect } from "react";
import { useEstadoNoCursor, useLoja, useResumo } from "../estado/loja.ts";
import { useRelogio } from "../estado/relogio.ts";
import { duracao, legenda, tokens } from "../formato.ts";

export type No = Node<{ rotulo: string }, "bloco">;

/** Situação de um bloco no instante do cursor. Só "chega" quando o ponto dourado chega. */
export function useSituacao(bloco: Bloco | undefined) {
  const cursor = useEstadoNoCursor();
  const { coreografia } = useResumo();
  const chega = bloco ? coreografia.chegadas[bloco.id] : undefined;
  const chegou = useRelogio((r) => chega === undefined || r.t >= chega);
  const doCursor = bloco ? cursor.blocos[bloco.id] : undefined;
  const estado = chegou ? doCursor : undefined;
  return { estado, rodou: cursor.status !== "vazia", legenda: bloco ? legenda(bloco, estado, cursor.status !== "vazia") : "" };
}

export const BlocoNo = memo(function BlocoNo({ id, selected }: NodeProps<No>) {
  const bloco = useLoja((s) => s.fluxo.blocos.find((b) => b.id === id));
  const nivel = useLoja((s) => (s.problemas.some((p) => p.blocoId === id && p.nivel === "erro") ? "erro" : s.problemas.some((p) => p.blocoId === id) ? "aviso" : ""));
  const { estado, rodou, legenda } = useSituacao(bloco);
  const atualizar = useUpdateNodeInternals();
  const portas = bloco ? portasDe(bloco) : [];
  const chavePortas = portas.map((p) => p.id).join();
  useEffect(() => atualizar(id), [atualizar, id, chavePortas]);
  if (!bloco) return null;

  const status = estado?.status ?? (rodou ? "aguardando" : "parado");
  const mostraTempo = estado?.fim !== undefined && estado.status === "terminou" && (estado.tokens > 0 || estado.ferramentas.length > 0);
  return (
    <div className={`bloco tipo-${bloco.tipo}`} data-status={status} data-selecionado={selected || undefined}>
      {bloco.tipo !== "mensagem" && <Handle type="target" position={Position.Left} />}
      <div className="bloco-topo">
        <div>
          <strong>{tituloDoBloco(bloco)}</strong>
          <span>{legenda}</span>
        </div>
        {nivel && <i className={`marca marca-${nivel}`} title={nivel === "erro" ? "Este bloco tem um erro" : "Este bloco tem um aviso"} />}
      </div>
      {portas.map((p) => (
        <div key={p.id} className="porta" data-escolhida={estado?.escolha === p.id || undefined}>
          {p.rotulo}
          <Handle type="source" id={p.id} position={Position.Right} />
        </div>
      ))}
      {portas.length === 0 && bloco.tipo !== "resposta" && <Handle type="source" position={Position.Right} />}
      {mostraTempo && (
        <div className="bloco-medidas">
          {duracao(estado.fim! - estado.inicio)}
          {estado.tokens > 0 && `, ${tokens(estado.tokens)}`}
        </div>
      )}
    </div>
  );
});
