import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { memo, useEffect, useRef } from "react";
import { duracaoDoFio } from "../estado/coreografia.ts";
import { useLoja, useResumo } from "../estado/loja.ts";
import { relogio, useRelogio } from "../estado/relogio.ts";
import { Icone } from "./Icone.tsx";

export type FioNaTela = Edge<Record<string, never>, "vivo">;

/** O ponto dourado é posição, não animação: vem do relógio, então pausa e volta junto com a partitura. */
export const FioVivo = memo(function FioVivo(p: EdgeProps<FioNaTela>) {
  const [caminho, meioX, meioY] = getBezierPath({ ...p, curvature: 0.35 });
  const { coreografia } = useResumo();
  const sai = coreografia.fios[p.id];
  const aceso = useRelogio((r) => sai !== undefined && r.t >= sai);
  const ponto = useRef<SVGCircleElement>(null);
  const linha = useRef<SVGPathElement>(null);

  useEffect(() => {
    const posicionar = () => {
      const c = ponto.current;
      const l = linha.current;
      if (!c || !l) return;
      const parte = sai === undefined ? -1 : (relogio.t - sai) / (duracaoDoFio() || 1);
      const visivel = duracaoDoFio() > 0 && parte > 0 && parte < 1;
      c.style.visibility = visivel ? "visible" : "hidden";
      if (!visivel) return;
      const onde = l.getPointAtLength(l.getTotalLength() * parte);
      c.setAttribute("cx", String(onde.x));
      c.setAttribute("cy", String(onde.y));
    };
    posicionar();
    return relogio.assinar(posicionar);
  }, [sai, caminho]);

  return (
    <>
      <BaseEdge path={caminho} interactionWidth={18} className={`fio${aceso ? " fio-aceso" : ""}${p.selected ? " fio-escolhido" : ""}`} />
      <path ref={linha} d={caminho} fill="none" stroke="none" />
      <circle ref={ponto} r="6.5" className="ponto" style={{ visibility: "hidden" }} />
      {p.selected && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="fio-apagar nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${meioX}px, ${meioY}px)` }}
            onClick={() => useLoja.getState().remover([], [p.id])}
            aria-label="Remover ligação"
          >
            <Icone nome="fechar" tamanho={14} />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
