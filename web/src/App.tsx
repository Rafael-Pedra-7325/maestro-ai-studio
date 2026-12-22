import { useEffect, useState, useSyncExternalStore } from "react";
import { Atendimento } from "./componentes/Atendimento.tsx";
import { BotaoExecutar } from "./componentes/BotaoExecutar.tsx";
import { Conversa, usePausa } from "./componentes/Conversa.tsx";
import { Guia } from "./componentes/Guia.tsx";
import { Leitura } from "./componentes/Leitura.tsx";
import { PainelBloco } from "./componentes/PainelBloco.tsx";
import { Palco } from "./componentes/Palco.tsx";
import { Partitura } from "./componentes/Partitura.tsx";
import { Topo } from "./componentes/Topo.tsx";
import { useLoja } from "./estado/loja.ts";
import { estreita } from "./tela.ts";

const useTelaEstreita = () =>
  useSyncExternalStore(
    (avisar) => {
      estreita.addEventListener("change", avisar);
      return () => estreita.removeEventListener("change", avisar);
    },
    () => estreita.matches,
  );

function Validacao() {
  const problemas = useLoja((s) => s.problemas);
  const [aberta, setAberta] = useState(false);
  const erros = problemas.filter((p) => p.nivel === "erro").length;
  const avisos = problemas.length - erros;
  if (problemas.length === 0) return <span className="validacao">Fluxo válido</span>;
  const partes = [erros && `${erros} ${erros === 1 ? "erro" : "erros"}`, avisos && `${avisos} ${avisos === 1 ? "aviso" : "avisos"}`].filter(Boolean);
  return (
    <div className="validacao" onKeyDown={(e) => e.key === "Escape" && setAberta(false)}>
      <button type="button" aria-expanded={aberta} className={erros ? "com-erro" : "com-aviso"} onClick={() => setAberta(!aberta)}>{partes.join(" e ")}</button>
      {aberta && (
        <ul>
          {problemas.map((p, i) => (
            <li key={i} className={`problema problema-${p.nivel}`}>
              {p.blocoId ? (
                <button
                  type="button"
                  onClick={() => {
                    useLoja.getState().selecionar(p.blocoId!, "ajustes");
                    setAberta(false);
                  }}
                >
                  {p.mensagem}
                </button>
              ) : (
                p.mensagem
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Estudio() {
  const nome = useLoja((s) => s.fluxo.nome);
  const aba = useLoja((s) => s.aba);
  return (
    <div className="estudio">
      <Topo />
      <div className="palco">
        <header className="palco-topo">
          <input className="nome-fluxo" aria-label="Nome do fluxo" value={nome} maxLength={80} onChange={(e) => useLoja.getState().renomear(e.target.value)} />
          <Validacao />
          <BotaoExecutar />
        </header>
        <Palco />
        <Guia />
      </div>
      <aside className="painel" aria-label="Painel lateral">
        <div className="abas" role="group" aria-label="Painel">
          <button type="button" aria-pressed={aba === "conversa"} onClick={() => useLoja.setState({ aba: "conversa" })}>Conversa</button>
          <button type="button" aria-pressed={aba === "bloco"} onClick={() => useLoja.setState({ aba: "bloco" })}>Bloco</button>
        </div>
        {aba === "conversa" ? <Conversa /> : <PainelBloco />}
      </aside>
      <Partitura />
    </div>
  );
}

export function App() {
  const leitura = useTelaEstreita();
  const recado = useLoja((s) => s.recado);
  const atendendo = useLoja((s) => s.atendendo);
  const pausa = usePausa();

  useEffect(() => {
    const atalhos = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      // Dentro de um campo de texto, Ctrl+Z desfaz o texto do próprio campo.
      if (!(e.ctrlKey || e.metaKey) || alvo.matches("input, textarea, select")) return;
      const tecla = e.key.toLowerCase();
      const { desfazer, refazer } = useLoja.getState();
      if (tecla === "z") e.shiftKey ? refazer() : desfazer();
      else if (tecla === "y") refazer();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", atalhos);
    return () => window.removeEventListener("keydown", atalhos);
  }, []);

  return (
    <>
      {leitura ? <Leitura /> : <Estudio />}
      {atendendo && pausa && <Atendimento blocoId={pausa} />}
      <div className="recado" role="status">{recado && <p>{recado}</p>}</div>
    </>
  );
}
