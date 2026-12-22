import { planejar, tituloDoBloco } from "@maestro/contratos";
import { useState } from "react";
import { useLoja } from "../estado/loja.ts";
import { MODELOS } from "../estado/modelos.ts";
import { useSituacao } from "./BlocoNo.tsx";
import { BotaoExecutar } from "./BotaoExecutar.tsx";
import { Conversa } from "./Conversa.tsx";
import { DetalheExecucao } from "./DetalheExecucao.tsx";
import { Guia } from "./Guia.tsx";
import { Icone } from "./Icone.tsx";
import { Partitura } from "./Partitura.tsx";

function Linha({ id }: { id: string }) {
  const bloco = useLoja((s) => s.fluxo.blocos.find((b) => b.id === id))!;
  const aberto = useLoja((s) => s.selecionado === id);
  const { estado, rodou, legenda } = useSituacao(bloco);
  return (
    <li className={`tipo-${bloco.tipo}`} data-status={estado?.status ?? (rodou ? "aguardando" : "parado")}>
      <button type="button" aria-expanded={aberto} onClick={() => useLoja.getState().selecionar(aberto ? null : id, "execucao")}>
        <Icone nome={bloco.tipo} />
        <span><strong>{tituloDoBloco(bloco)}</strong>{legenda}</span>
      </button>
      {aberto && <DetalheExecucao blocoId={id} />}
    </li>
  );
}

const ABAS = { fluxo: "Fluxo", partitura: "Partitura", conversa: "Conversa" };

/** No celular o editor vira leitura: fluxo em lista vertical, partitura e chat. */
export function Leitura() {
  const [aba, setAba] = useState<keyof typeof ABAS>("fluxo");
  const { blocos, fios } = useLoja((s) => s.fluxo);
  const modeloId = useLoja((s) => s.modeloId);
  const trocarFluxo = useLoja((s) => s.trocarFluxo);
  return (
    <div className="leitura">
      <header>
        <h1>Maestro</h1>
        <BotaoExecutar />
      </header>
      <main>
        {aba === "fluxo" && (
          <>
            <select
              aria-label="Modelo pronto"
              value={modeloId}
              onChange={(e) => {
                const m = MODELOS.find((x) => x.id === e.target.value);
                if (m) trocarFluxo(m.fluxo, m.id);
              }}
            >
              {!MODELOS.some((m) => m.id === modeloId) && <option value={modeloId}>Fluxo próprio</option>}
              {MODELOS.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <Guia leitura />
            <ol className="lista-fluxo">{planejar(blocos, fios).flat().map((id) => <Linha key={id} id={id} />)}</ol>
          </>
        )}
        {aba === "partitura" && <Partitura />}
        {aba === "conversa" && <Conversa leitura />}
      </main>
      <nav aria-label="Partes do estúdio">
        {Object.entries(ABAS).map(([id, nome]) => (
          <button key={id} type="button" aria-pressed={aba === id} onClick={() => setAba(id as keyof typeof ABAS)}>{nome}</button>
        ))}
      </nav>
    </div>
  );
}
