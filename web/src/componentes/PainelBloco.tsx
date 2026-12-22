import {
  camposQueChegam, criariaCiclo, ferramentaPorNome, FERRAMENTAS, LIMITES_FLUXO, NOME_DO_TIPO, Operador, portasDe, ROTULO_OPERADOR, tituloDoBloco,
  type Bloco, type BlocoDe, type Fio,
} from "@maestro/contratos";
import { useId, type ReactNode } from "react";
import { useLoja } from "../estado/loja.ts";
import { DetalheExecucao } from "./DetalheExecucao.tsx";
import { Icone } from "./Icone.tsx";

function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      {children(id)}
      {ajuda && <small>{ajuda}</small>}
    </div>
  );
}

function Lacunas({ blocoId, aoEscolher }: { blocoId: string; aoEscolher: (lacuna: string) => void }) {
  const fluxo = useLoja((s) => s.fluxo);
  return (
    <div className="lacunas" role="group" aria-label="Inserir campo">
      {camposQueChegam(fluxo, blocoId).map((c) => (
        <button key={c.campo} type="button" title={c.rotulo} onClick={() => aoEscolher(`{{${c.campo}}}`)}>{c.campo}</button>
      ))}
    </div>
  );
}

function Ajustes({ bloco }: { bloco: Bloco }) {
  const editar = useLoja((s) => s.editar);
  const fluxo = useLoja((s) => s.fluxo);
  /** Troca parte da configuração mantendo o tipo do bloco. */
  const mudar = <T extends Bloco>(b: T, config: Partial<T["config"]>, campo: string) => editar({ ...b, config: { ...b.config, ...config } } as T, campo);

  switch (bloco.tipo) {
    case "mensagem":
      return (
        <Campo rotulo="Mensagem do cliente" ajuda="É esta mensagem que entra quando você executa o fluxo.">
          {(id) => <textarea id={id} rows={4} maxLength={LIMITES_FLUXO.mensagem} value={bloco.config.exemplo} onChange={(e) => mudar(bloco, { exemplo: e.target.value }, "exemplo")} />}
        </Campo>
      );
    case "classificar":
      return <AjustesClassificar bloco={bloco} />;
    case "agente": {
      const { ferramentas, instrucoes, maxPassos } = bloco.config;
      return (
        <>
          <Campo rotulo="Instruções">
            {(id) => <textarea id={id} rows={6} maxLength={LIMITES_FLUXO.instrucoes} value={instrucoes} onChange={(e) => mudar(bloco, { instrucoes: e.target.value }, "instrucoes")} />}
          </Campo>
          <fieldset className="campo">
            <legend>Ferramentas que ele pode usar</legend>
            <div className="opcoes">
              {FERRAMENTAS.map((f) => (
                <label key={f.nome} title={f.descricao}>
                  <input
                    type="checkbox"
                    checked={ferramentas.includes(f.nome)}
                    onChange={(e) => mudar(bloco, { ferramentas: e.target.checked ? [...ferramentas, f.nome] : ferramentas.filter((n) => n !== f.nome) }, `ferramenta:${f.nome}`)}
                  />
                  {f.titulo}
                </label>
              ))}
            </div>
          </fieldset>
          <Campo rotulo={`Máximo de passos: ${maxPassos}`} ajuda="Cada resposta do modelo é um passo. No último ele é obrigado a concluir.">
            {(id) => <input id={id} type="range" min={1} max={LIMITES_FLUXO.passosPorAgente} value={maxPassos} onChange={(e) => mudar(bloco, { maxPassos: Number(e.target.value) }, "passos")} />}
          </Campo>
        </>
      );
    }
    case "ferramenta": {
      const ferramenta = ferramentaPorNome(bloco.config.ferramenta);
      return (
        <>
          <Campo rotulo="Ferramenta" ajuda={ferramenta?.descricao}>
            {(id) => (
              <select id={id} value={bloco.config.ferramenta} onChange={(e) => mudar(bloco, { ferramenta: e.target.value, argumentos: {} }, "ferramenta")}>
                {FERRAMENTAS.map((f) => <option key={f.nome} value={f.nome}>{f.titulo}</option>)}
              </select>
            )}
          </Campo>
          {Object.keys(ferramenta?.parametros.shape ?? {}).map((nome) => {
            const valor = bloco.config.argumentos[nome] ?? "";
            const trocar = (novo: string) => mudar(bloco, { argumentos: { ...bloco.config.argumentos, [nome]: novo } }, `argumento:${nome}`);
            return (
              <div key={nome}>
                <Campo rotulo={nome}>{(id) => <input id={id} value={valor} maxLength={300} onChange={(e) => trocar(e.target.value)} />}</Campo>
                <Lacunas blocoId={bloco.id} aoEscolher={trocar} />
              </div>
            );
          })}
        </>
      );
    }
    case "condicao": {
      const campos = camposQueChegam(fluxo, bloco.id);
      const { campo, operador, valor } = bloco.config;
      return (
        <>
          <Campo rotulo="Campo">
            {(id) => (
              <select id={id} value={campo} onChange={(e) => mudar(bloco, { campo: e.target.value }, "campo")}>
                {!campos.some((c) => c.campo === campo) && <option value={campo}>{campo} (não chega até aqui)</option>}
                {campos.map((c) => <option key={c.campo} value={c.campo}>{c.rotulo}</option>)}
              </select>
            )}
          </Campo>
          <Campo rotulo="Comparação">
            {(id) => (
              <select id={id} value={operador} onChange={(e) => mudar(bloco, { operador: Operador.parse(e.target.value) }, "operador")}>
                {Operador.options.map((o) => <option key={o} value={o}>{ROTULO_OPERADOR[o]}</option>)}
              </select>
            )}
          </Campo>
          {operador !== "existe" && (
            <Campo rotulo="Valor" ajuda='Número, texto ou "sim" e "não".'>
              {(id) => <input id={id} data-foco="condicao" value={valor} maxLength={120} onChange={(e) => mudar(bloco, { valor: e.target.value }, "valor")} />}
            </Campo>
          )}
        </>
      );
    }
    case "pessoa":
      return (
        <Campo rotulo="O que falta decidir" ajuda="Entra no resumo de quem assume a conversa.">
          {(id) => <textarea id={id} rows={3} maxLength={200} value={bloco.config.pendencia} onChange={(e) => mudar(bloco, { pendencia: e.target.value }, "pendencia")} />}
        </Campo>
      );
    case "resposta":
      return (
        <>
          <Campo rotulo="Texto da resposta" ajuda="Use {{campo}} para inserir dados e {{campo | reais}} para dinheiro.">
            {(id) => <textarea id={id} rows={4} maxLength={LIMITES_FLUXO.instrucoes} value={bloco.config.modelo} onChange={(e) => mudar(bloco, { modelo: e.target.value }, "modelo")} />}
          </Campo>
          <Lacunas blocoId={bloco.id} aoEscolher={(l) => mudar(bloco, { modelo: `${bloco.config.modelo} ${l}`.trim() }, "modelo")} />
        </>
      );
  }
}

function AjustesClassificar({ bloco }: { bloco: BlocoDe<"classificar"> }) {
  const editar = useLoja((s) => s.editar);
  const fios = useLoja((s) => s.fluxo.fios);
  const { categorias, instrucoes } = bloco.config;
  const trocar = (novas: typeof categorias, campo: string, novosFios?: Fio[]) => editar({ ...bloco, config: { ...bloco.config, categorias: novas } }, campo, novosFios);
  const renomear = (i: number, texto: string) => {
    const antigo = categorias[i]!.id;
    const novo = texto.toLowerCase().replace(/[^\p{Ll}0-9]+/gu, "_").slice(0, 30);
    if (categorias.some((c, n) => n !== i && c.id === novo)) return;
    // Os fios acompanham o novo nome da porta.
    trocar(categorias.map((c, n) => (n === i ? { ...c, id: novo } : c)), `categoria:${i}`, fios.map((f) => (f.de === bloco.id && f.saida === antigo ? { ...f, saida: novo } : f)));
  };
  const criar = () => {
    let n = categorias.length + 1;
    while (categorias.some((c) => c.id === `categoria_${n}`)) n++;
    trocar([...categorias, { id: `categoria_${n}`, descricao: "" }], "criar");
  };
  return (
    <>
      <Campo rotulo="Instruções">
        {(id) => (
          <textarea id={id} rows={3} maxLength={LIMITES_FLUXO.instrucoes} value={instrucoes} onChange={(e) => editar({ ...bloco, config: { ...bloco.config, instrucoes: e.target.value } }, "instrucoes")} />
        )}
      </Campo>
      <fieldset className="campo">
        <legend>Categorias</legend>
        {categorias.map((c, i) => (
          <div className="categoria" key={i}>
            <input aria-label={`Nome da categoria ${i + 1}`} value={c.id} onChange={(e) => renomear(i, e.target.value)} />
            <button
              type="button"
              className="botao-icone"
              disabled={categorias.length <= 2}
              aria-label={`Remover categoria ${c.id}`}
              onClick={() => trocar(categorias.filter((_, n) => n !== i), "remover", fios.filter((f) => !(f.de === bloco.id && f.saida === c.id)))}
            >
              <Icone nome="fechar" tamanho={15} />
            </button>
            <input
              aria-label={`Quando usar ${c.id}`}
              placeholder="Quando usar"
              value={c.descricao}
              maxLength={200}
              onChange={(e) => trocar(categorias.map((x, n) => (n === i ? { ...x, descricao: e.target.value } : x)), `descricao:${i}`)}
            />
          </div>
        ))}
        {categorias.length < 8 && (
          <button type="button" className="botao botao-leve" onClick={criar}>
            <Icone nome="mais" tamanho={15} /> Criar categoria
          </button>
        )}
      </fieldset>
    </>
  );
}

/** Outra forma de ligar blocos, para quem usa teclado ou não quer arrastar. */
function Ligacoes({ bloco }: { bloco: Bloco }) {
  const { blocos, fios } = useLoja((s) => s.fluxo);
  const { ligar, remover } = useLoja.getState();
  if (bloco.tipo === "resposta") return null;
  const portas = portasDe(bloco);
  const saidas = portas.length > 0 ? portas : [{ id: undefined, rotulo: "" }];
  const nome = (id: string) => tituloDoBloco(blocos.find((b) => b.id === id)!);
  return (
    <fieldset className="campo">
      <legend>Leva para</legend>
      {saidas.map((p) => {
        const ligados = fios.filter((f) => f.de === bloco.id && f.saida === p.id);
        const possiveis = blocos.filter((b) => b.tipo !== "mensagem" && b.id !== bloco.id && !ligados.some((f) => f.para === b.id) && !criariaCiclo(fios, bloco.id, b.id));
        return (
          <div className="ligacao" key={p.id ?? "unica"}>
            {p.rotulo && <span>{p.rotulo}</span>}
            {ligados.map((f) => (
              <button key={f.id} type="button" className="destino" onClick={() => remover([], [f.id])} aria-label={`Desligar de ${nome(f.para)}`}>
                {nome(f.para)} <Icone nome="fechar" tamanho={13} />
              </button>
            ))}
            {possiveis.length > 0 && (
              <select value="" aria-label={`Ligar ${p.rotulo ? `a saída ${p.rotulo}` : "este bloco"} a outro`} onChange={(e) => ligar(bloco.id, e.target.value, p.id)}>
                <option value="" disabled>Ligar a…</option>
                {possiveis.map((b) => <option key={b.id} value={b.id}>{tituloDoBloco(b)}</option>)}
              </select>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

export function PainelBloco() {
  const bloco = useLoja((s) => s.fluxo.blocos.find((b) => b.id === s.selecionado));
  const problemas = useLoja((s) => s.problemas);
  const visao = useLoja((s) => s.visao);
  const { editar, remover } = useLoja.getState();
  if (!bloco) return <p className="vazio">Clique em um bloco para ajustar e ver o que ele recebeu e respondeu.</p>;
  const meus = problemas.filter((p) => p.blocoId === bloco.id);
  return (
    <div className={`painel-bloco tipo-${bloco.tipo}`}>
      <header>
        <Icone nome={bloco.tipo} tamanho={20} />
        <h2 tabIndex={-1}>{tituloDoBloco(bloco)}</h2>
        <button type="button" className="botao-icone" onClick={() => remover([bloco.id])} aria-label="Remover bloco"><Icone nome="apagar" /></button>
      </header>
      <div className="chaves" role="group" aria-label="O que mostrar">
        <button type="button" aria-pressed={visao === "ajustes"} onClick={() => useLoja.setState({ visao: "ajustes", chamada: null })}>Ajustes</button>
        <button type="button" aria-pressed={visao === "execucao"} onClick={() => useLoja.getState().selecionar(bloco.id, "execucao")}>Execução</button>
      </div>
      {visao === "execucao" ? (
        <DetalheExecucao blocoId={bloco.id} />
      ) : (
        <div className="ajustes">
          {meus.map((p) => <p key={p.mensagem} className={`problema problema-${p.nivel}`}>{p.mensagem}</p>)}
          <Campo rotulo="Nome">
            {(id) => (
              <input id={id} value={bloco.nome} maxLength={60} placeholder={bloco.nome ? NOME_DO_TIPO[bloco.tipo] : tituloDoBloco(bloco)} onChange={(e) => editar({ ...bloco, nome: e.target.value }, "nome")} />
            )}
          </Campo>
          <Ajustes bloco={bloco} />
          <Ligacoes bloco={bloco} />
        </div>
      )}
    </div>
  );
}
