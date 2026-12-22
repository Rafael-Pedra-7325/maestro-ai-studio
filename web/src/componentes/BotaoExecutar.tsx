import { podeExecutar, useLoja, useResumo } from "../estado/loja.ts";
import { executar } from "../execucao/maestro.ts";
import { Icone } from "./Icone.tsx";

export function BotaoExecutar() {
  const pode = useLoja((s) => podeExecutar(s.problemas));
  const { estado } = useResumo();
  const correndo = estado.status === "executando";
  return (
    <button type="button" className="botao botao-principal" disabled={!pode || correndo} onClick={() => void executar()}>
      <Icone nome="tocar" tamanho={16} /> {correndo ? "Executando" : "Executar fluxo"}
    </button>
  );
}
