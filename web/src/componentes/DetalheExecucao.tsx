import type { EventoDe, MensagemModelo, Pacote } from "@maestro/contratos";
import { useLoja, useResumo } from "../estado/loja.ts";
import { custo, duracao, segundos, tokens, valorDoCampo } from "../formato.ts";

const PAPEIS: Record<MensagemModelo["papel"], string> = { sistema: "Instruções", usuario: "Entrada", assistente: "Modelo", ferramenta: "Ferramenta" };

/** [{ produto: "café", quantidade: 3 }] vira "produto café, quantidade 3", um item por linha. */
const emLinhas = (lista: Record<string, unknown>[]) =>
  lista.map((item, i) => <div key={i}>{Object.entries(item).map(([c, v]) => `${c} ${valorDoCampo(c, v)}`).join(", ")}</div>);

const Dados = ({ dados }: { dados: Record<string, unknown> }) => (
  <dl className="dados">
    {Object.entries(dados)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([campo, valor]) => (
        <div key={campo}>
          <dt>{campo}</dt>
          <dd>{Array.isArray(valor) && typeof valor[0] === "object" ? emLinhas(valor as Record<string, unknown>[]) : valorDoCampo(campo, valor)}</dd>
        </div>
      ))}
  </dl>
);

function PacoteNaTela({ titulo, pacote }: { titulo: string; pacote: Pacote }) {
  const { mensagem: _, ...dados } = pacote.dados;
  return (
    <section>
      <h3>{titulo}</h3>
      <p className="texto-pacote">{pacote.texto}</p>
      {Object.keys(dados).length > 0 && <Dados dados={dados} />}
    </section>
  );
}

const Prompt = ({ passo }: { passo: EventoDe<"modelo_respondeu"> }) => (
  <details>
    <summary>Ver prompt enviado</summary>
    {passo.prompt.map((m, i) => (
      <div key={i} className="prompt">
        <b>{PAPEIS[m.papel]}</b>
        <pre>{m.conteudo || m.chamadas?.map((c) => `${c.nome}(${JSON.stringify(c.argumentos)})`).join("\n")}</pre>
      </div>
    ))}
  </details>
);

export function DetalheExecucao({ blocoId }: { blocoId: string }) {
  const chamada = useLoja((s) => s.chamada);
  const { estado } = useResumo();
  const bloco = estado.blocos[blocoId];
  if (estado.status === "vazia") return <p className="vazio">Execute o fluxo para ver o que este bloco recebeu e respondeu.</p>;
  if (!bloco) return <p className="vazio">A execução ainda não chegou neste bloco.</p>;
  if (bloco.status === "pulado") return <p className="vazio">Este bloco não foi acionado: o fluxo seguiu por outro caminho.</p>;

  return (
    <div className="detalhe">
      <dl className="numeros">
        <div><dt>Começou em</dt><dd>{segundos(bloco.inicio)}</dd></div>
        <div><dt>Demorou</dt><dd>{bloco.fim === undefined ? "em andamento" : duracao(bloco.fim - bloco.inicio)}</dd></div>
        {bloco.tokens > 0 && <div><dt>Gastou</dt><dd>{tokens(bloco.tokens)}</dd></div>}
        {bloco.tokens > 0 && <div><dt>Custou</dt><dd>{custo(bloco.custo)}</dd></div>}
      </dl>
      {bloco.erro && <p className="problema problema-erro">{bloco.erro}</p>}
      {bloco.entrada && <PacoteNaTela titulo="Recebeu" pacote={bloco.entrada} />}
      {bloco.respostasModelo.length === 0 && bloco.ferramentas.map((f) => <Chamada key={f.chamadaId} chamada={f} escolhida={chamada === f.chamadaId} />)}
      {bloco.respostasModelo.map((passo) => (
        <section key={passo.passo} className="passo">
          <h3>Passo {passo.passo}<small>{duracao(passo.ms)}, {tokens(passo.tokensEntrada + passo.tokensSaida)}, {passo.modelo}</small></h3>
          {passo.conteudo && <p className="texto-pacote">{passo.conteudo}</p>}
          <Prompt passo={passo} />
          {passo.chamadas.map((c) => {
            const feita = bloco.ferramentas.find((f) => f.chamadaId === c.id);
            return feita && <Chamada key={c.id} chamada={feita} escolhida={chamada === c.id} />;
          })}
        </section>
      ))}
      {bloco.resumo && (
        <section>
          <h3>Resumo para quem assume</h3>
          {bloco.resumo.map((l) => <p key={l}>{l}</p>)}
        </section>
      )}
      {bloco.saida && <PacoteNaTela titulo="Respondeu" pacote={bloco.saida} />}
    </div>
  );
}

const Chamada = ({ chamada: f, escolhida }: { chamada: EventoDe<"ferramenta_chamada">; escolhida: boolean }) => (
  <div className="chamada" data-escolhida={escolhida || undefined} ref={(el) => void (escolhida && el?.scrollIntoView({ block: "nearest" }))}>
    <h4>{f.ferramenta}<small>{duracao(f.ms)}</small></h4>
    <b>Pediu</b>
    {Object.keys(f.argumentos).length > 0 ? <Dados dados={f.argumentos} /> : <p>sem argumentos</p>}
    <b>{f.ok ? "Devolveu" : "Falhou"}</b>
    <Dados dados={f.resultado} />
  </div>
);
