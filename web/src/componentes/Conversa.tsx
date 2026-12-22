import { useEffect, useRef, type ReactNode } from "react";
import { useEstadoNoCursor, useLoja, useResumo } from "../estado/loja.ts";
import { MODELOS } from "../estado/modelos.ts";
import { useRelogio } from "../estado/relogio.ts";
import { semQuebra } from "../formato.ts";
import { assumir, executar } from "../execucao/maestro.ts";
import { Icone } from "./Icone.tsx";

/** O bloco que está esperando gente, já com o ponto dourado parado nele. */
export function usePausa(): string | undefined {
  const estado = useEstadoNoCursor();
  const { coreografia } = useResumo();
  const id = estado.ordem.find((b) => estado.blocos[b]!.status === "pausado");
  const chegou = useRelogio((r) => id !== undefined && r.t >= (coreografia.chegadas[id] ?? 0));
  return chegou ? id : undefined;
}

export function Falas({ children }: { children?: ReactNode }) {
  const mensagem = useLoja((s) => s.execucao?.mensagem);
  const estado = useEstadoNoCursor();
  const fim = useRef<HTMLDivElement>(null);
  const pessoas = estado.ordem.map((id) => estado.blocos[id]!).filter((b) => b.resumo);
  const falasHumanas = pessoas.flatMap((p) => p.falas);
  const total = falasHumanas.length + estado.respostas.length + pessoas.length;
  useEffect(() => {
    // Sem chaves o efeito devolveria a Promise que o Chrome novo entrega aqui.
    void fim.current?.scrollIntoView({ block: "nearest" });
  }, [total]);

  if (!mensagem) return <div className="falas">{children}</div>;
  return (
    <div className="falas" aria-live="polite">
      <p className="fala fala-cliente">{mensagem}</p>
      {pessoas.map((p, i) => (
        <div key={i} className="falas-pessoa">
          {p.entrada!.texto !== mensagem && <p className="fala fala-ia">{semQuebra(p.entrada!.texto)}</p>}
          <p className="divisa">{p.assumido ? "Conversa assumida por uma pessoa" : "O fluxo pausou e pede uma pessoa"}</p>
          {p.falas.map((f, n) => (
            <p key={n} className="fala fala-pessoa">{f}</p>
          ))}
        </div>
      ))}
      {estado.respostas.filter((r) => !falasHumanas.includes(r) && !pessoas.some((p) => p.entrada!.texto === r)).map((r, i) => (
        <p key={i} className="fala fala-ia">{semQuebra(r)}</p>
      ))}
      {estado.status === "terminada" && pessoas.length > 0 && <p className="divisa">Conversa devolvida ao fluxo e encerrada</p>}
      {children}
      <div ref={fim} />
    </div>
  );
}

export function Conversa({ leitura = false }: { leitura?: boolean }) {
  const bloco = useLoja((s) => s.fluxo.blocos.find((b) => b.tipo === "mensagem"));
  const modeloId = useLoja((s) => s.modeloId);
  const execucao = useLoja((s) => s.execucao);
  const modo = useLoja((s) => s.modoApi);
  const editar = useLoja((s) => s.editar);
  const pausa = usePausa();
  const exemplos = MODELOS.find((m) => m.id === modeloId)?.exemplos ?? [];
  const texto = bloco?.config.exemplo ?? "";
  const escrever = (exemplo: string, campo: string) => bloco && editar({ ...bloco, config: { exemplo } }, campo);

  return (
    <div className="conversa">
      <Falas>
        {!execucao && <p className="vazio">A conversa aparece aqui. Escolha um exemplo ou escreva como se fosse o cliente.</p>}
        {pausa && <button type="button" className="botao botao-pessoa" onClick={() => assumir(pausa)}>Assumir a conversa</button>}
      </Falas>
      {bloco && (
        <form
          className="escrever"
          onSubmit={(e) => {
            e.preventDefault();
            void executar();
          }}
        >
          <label htmlFor={`mensagem${leitura ? "-leitura" : ""}`}>Mensagem do cliente</label>
          <div className="exemplos">
            {exemplos.map((x) => (
              <button key={x.rotulo} type="button" aria-pressed={x.texto === texto} onClick={() => escrever(x.texto, `exemplo:${x.rotulo}`)}>{x.rotulo}</button>
            ))}
          </div>
          <div className="caixa">
            <textarea
              id={`mensagem${leitura ? "-leitura" : ""}`}
              rows={3}
              maxLength={1000}
              value={texto}
              onChange={(e) => escrever(e.target.value, "exemplo")}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void executar();
                }
              }}
            />
            <button type="submit" aria-label="Enviar e executar o fluxo"><Icone nome="enviar" /></button>
          </div>
          <small>
            {modo === "real"
              ? "Não digite dados reais. O texto vai para um modelo externo, e no plano gratuito o provedor pode usá-lo."
              : "Não digite dados reais. Clientes, faturas e pedidos são fictícios."}
          </small>
        </form>
      )}
    </div>
  );
}
