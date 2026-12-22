import { tituloDoBloco } from "@maestro/contratos";
import { useEffect, useRef, useState } from "react";
import { useEstadoNoCursor, useLoja } from "../estado/loja.ts";
import { devolver, falar } from "../execucao/maestro.ts";
import { legenda } from "../formato.ts";
import { Falas } from "./Conversa.tsx";
import { Icone } from "./Icone.tsx";

/** À esquerda o chat, à direita o fluxo parado no ponto exato, com o resumo para quem assume. */
export function Atendimento({ blocoId }: { blocoId: string }) {
  const execucao = useLoja((s) => s.execucao)!;
  const estado = useEstadoNoCursor();
  const [texto, setTexto] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    campo.current?.focus();
  }, []);
  const pausado = estado.blocos[blocoId];
  const respondeu = (pausado?.falas.length ?? 0) > 0;
  const fechar = () => useLoja.setState({ atendendo: false });

  const enviar = () => {
    if (!texto.trim()) return;
    falar(blocoId, texto.trim());
    setTexto("");
  };

  return (
    <section className="atendimento" aria-label="Atendimento por uma pessoa" onKeyDown={(e) => e.key === "Escape" && fechar()}>
      <div className="atendimento-chat">
        <header>
          <h2>Visitante</h2>
          <button type="button" className="botao-icone" onClick={fechar} aria-label="Voltar ao editor"><Icone nome="fechar" /></button>
        </header>
        <Falas />
        <form
          className="escrever"
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          <label htmlFor="resposta-pessoa">Responda como atendente</label>
          <div className="caixa caixa-pessoa">
            <textarea
              id="resposta-pessoa"
              ref={campo}
              rows={2}
              maxLength={1000}
              placeholder="Oi! Já vi o seu caso aqui."
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  enviar();
                }
              }}
            />
            <button type="submit" disabled={!texto.trim()} aria-label="Enviar resposta"><Icone nome="enviar" /></button>
          </div>
        </form>
      </div>
      <div className="atendimento-trilha">
        <h2>O fluxo pausou aqui</h2>
        <ol>
          {estado.ordem.map((id) => {
            const bloco = execucao.fluxo.blocos.find((b) => b.id === id)!;
            return (
              <li key={id} className={`tipo-${bloco.tipo}`} aria-current={id === blocoId ? "step" : undefined}>
                <strong>{tituloDoBloco(bloco)}</strong>
                <span>{legenda(bloco, estado.blocos[id], true)}</span>
              </li>
            );
          })}
        </ol>
        <div className="resumo">
          <h3>Resumo para quem assume</h3>
          {pausado?.resumo?.map((linha) => <p key={linha}>{linha}</p>)}
        </div>
        <button type="button" className="botao botao-pessoa" disabled={!respondeu} onClick={() => devolver(blocoId)}>
          Devolver ao fluxo
        </button>
        {!respondeu && <small>Responda ao cliente para devolver a conversa.</small>}
      </div>
    </section>
  );
}
