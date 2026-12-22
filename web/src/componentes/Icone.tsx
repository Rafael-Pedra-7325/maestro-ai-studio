import type { TipoBloco } from "@maestro/contratos";

const TRACOS = {
  mensagem: "M4 5h16v11H9l-5 4V5Z M8 9.5h8 M8 12.5h5",
  classificar: "M4 12h5 M9 12c4 0 3-6 7-6h4 M9 12h11 M9 12c4 0 3 6 7 6h4",
  agente: "M12 3v3 M6 7.5h12v9H6z M9.5 11v2 M14.5 11v2 M9 20h6 M3.5 11v3 M20.5 11v3",
  ferramenta: "M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5L15 12l-3-3 2.5-2.5Z",
  condicao: "M12 3.5 20.5 12 12 20.5 3.5 12 12 3.5Z M9.8 10a2.2 2.2 0 1 1 3.2 2c-.7.4-1 .8-1 1.5 M12 16v.01",
  pessoa: "M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5",
  resposta: "M10 6 4 12l6 6 M4 12h9c4 0 7 2 7 6",
  tocar: "M7 5v14l11-7L7 5Z",
  pausar: "M8 5v14 M16 5v14",
  inicio: "M6 5v14 M18 6l-8 6 8 6V6Z",
  anterior: "M15 6l-6 6 6 6",
  seguinte: "M9 6l6 6-6 6",
  desfazer: "M9 7 5 11l4 4 M5 11h9a5 5 0 0 1 0 10h-3",
  refazer: "M15 7l4 4-4 4 M19 11h-9a5 5 0 0 0 0 10h3",
  baixar: "M12 4v11 M7.5 11l4.5 4.5 4.5-4.5 M5 20h14",
  abrir: "M12 16V5 M7.5 9.5 12 5l4.5 4.5 M5 20h14",
  apagar: "M5 7h14 M10 7V4.5h4V7 M7 7l1 13h8l1-13",
  fechar: "M6 6l12 12 M18 6 6 18",
  mais: "M12 5v14 M5 12h14",
  enviar: "M5 12h13 M12.5 6l6 6-6 6",
  recomecar: "M5 12a7 7 0 1 0 2-5 M5 4v4h4",
} as const;

export type NomeIcone = keyof typeof TRACOS;

export const Icone = ({ nome, tamanho = 18 }: { nome: NomeIcone | TipoBloco; tamanho?: number }) => (
  <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={TRACOS[nome]} />
  </svg>
);
