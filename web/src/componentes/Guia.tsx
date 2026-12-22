import { useEstadoNoCursor, useLoja, useResumo } from "../estado/loja.ts";
import { useRelogio } from "../estado/relogio.ts";
import { assumir } from "../execucao/maestro.ts";
import { usePausa } from "./Conversa.tsx";

/** Uma frase por vez, conforme o que já aconteceu. É o primeiro minuto guiado do visitante. */
export function Guia({ leitura = false }: { leitura?: boolean }) {
  const estado = useEstadoNoCursor();
  const { estado: inteiro } = useResumo();
  const parado = useRelogio((r) => !r.tocando);
  const dicas = useLoja((s) => s.dicas);
  const execucao = useLoja((s) => s.execucao);
  const condicao = useLoja((s) => s.fluxo.blocos.find((b) => b.tipo === "condicao" && b.config.campo === "valor" && b.config.valor === "500"));
  const pausa = usePausa();

  const abrirCondicao = () => {
    useLoja.getState().selecionar(condicao!.id, "ajustes");
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-foco="condicao"]')?.select());
  };

  if (pausa) {
    return (
      <p className="guia guia-pessoa">
        O fluxo pausou e pede uma pessoa.
        <button type="button" className="botao botao-pessoa" onClick={() => assumir(pausa)}>Assumir a conversa</button>
      </p>
    );
  }
  if (!execucao) return <p className="guia">Aperte Executar fluxo e acompanhe a mensagem pelos fios.</p>;
  if (estado.status !== "terminada" || inteiro.status !== "terminada" || !parado) return null;
  if (!dicas.inspecionou) return <p className="guia">{leitura ? "Toque em um bloco" : "Clique numa nota da partitura"} para ver entrada, saída e prompt.</p>;
  if (!leitura && !dicas.mudou && condicao) {
    return (
      <p className="guia">
        Agora mude o limite de 500 para 200 e execute de novo.
        <button type="button" className="botao botao-leve" onClick={abrirCondicao}>Abrir condição</button>
      </p>
    );
  }
  return null;
}
