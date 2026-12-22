import type { TipoBloco } from "@maestro/contratos";
import { Icone } from "./Icone.tsx";

export const TIPO_ARRASTADO = "application/x-maestro-bloco";

const BLOCOS: { tipo: TipoBloco; nome: string; ajuda: string }[] = [
  { tipo: "classificar", nome: "Classificar", ajuda: "A IA escolhe uma categoria e o caminho do fluxo" },
  { tipo: "agente", nome: "Agente", ajuda: "A IA responde e pode usar ferramentas" },
  { tipo: "ferramenta", nome: "Ferramenta", ajuda: "Chama uma ferramenta do catálogo" },
  { tipo: "condicao", nome: "Condição", ajuda: "Compara um campo e escolhe sim ou não" },
  { tipo: "pessoa", nome: "Pessoa", ajuda: "Pausa o fluxo e passa a conversa para alguém" },
  { tipo: "mensagem", nome: "Mensagem", ajuda: "Por onde o fluxo começa" },
  { tipo: "resposta", nome: "Resposta", ajuda: "O que o cliente recebe" },
];

export const Paleta = ({ aoEscolher }: { aoEscolher: (tipo: TipoBloco) => void }) => (
  <aside className="paleta" aria-label="Blocos">
    {BLOCOS.map(({ tipo, nome, ajuda }) => (
      <button
        key={tipo}
        type="button"
        className={`peca tipo-${tipo}`}
        title={`${ajuda}. Arraste para a tela ou clique.`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(TIPO_ARRASTADO, tipo);
          e.dataTransfer.effectAllowed = "copy";
        }}
        onClick={() => aoEscolher(tipo)}
      >
        <Icone nome={tipo} tamanho={20} />
        {nome}
      </button>
    ))}
  </aside>
);
