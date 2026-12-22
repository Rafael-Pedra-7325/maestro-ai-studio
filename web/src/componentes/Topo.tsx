import { Fluxo, temErro, validarFluxo } from "@maestro/contratos";
import { useRef } from "react";
import { useLoja } from "../estado/loja.ts";
import { MODELOS } from "../estado/modelos.ts";
import { Icone } from "./Icone.tsx";

const SITUACAO = {
  pronta: { classe: "ok", texto: "API ao vivo", ajuda: "O fluxo roda no servidor. Pode fechar a aba: a execução continua." },
  acordando: { classe: "espera", texto: "API acordando", ajuda: "O plano grátis leva cerca de um minuto. Enquanto isso, a demonstração roda aqui no navegador." },
  fora: { classe: "local", texto: "Sem API, rodando aqui", ajuda: "O motor está rodando no navegador, no modo simulado." },
  ausente: { classe: "local", texto: "Rodando no navegador", ajuda: "O motor está rodando no navegador, no modo simulado." },
};

export function Topo() {
  const { modeloId, api, modoApi, historico } = useLoja();
  const { trocarFluxo, desfazer, refazer, avisar } = useLoja.getState();
  const arquivo = useRef<HTMLInputElement>(null);
  const s = SITUACAO[api];

  const exportar = () => {
    const { fluxo } = useLoja.getState();
    const url = URL.createObjectURL(new Blob([JSON.stringify(fluxo, null, 2)], { type: "application/json" }));
    const nome = fluxo.nome.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "fluxo";
    Object.assign(document.createElement("a"), { href: url, download: `${nome}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importar = async (f: File | undefined) => {
    if (!f) return;
    let conteudo: unknown;
    try {
      conteudo = JSON.parse(await f.text());
    } catch {
      return avisar("Esse arquivo não é um JSON válido.");
    }
    const problemas = validarFluxo(conteudo);
    if (temErro(problemas)) return avisar(`Não deu para abrir: ${problemas.find((p) => p.nivel === "erro")!.mensagem}`);
    trocarFluxo(Fluxo.parse(conteudo), "");
  };

  return (
    <header className="topo">
      <h1>Maestro</h1>
      <nav aria-label="Modelos prontos">
        {MODELOS.map((m) => (
          <button key={m.id} type="button" aria-pressed={modeloId === m.id} onClick={() => trocarFluxo(m.fluxo, m.id)}>{m.nome}</button>
        ))}
      </nav>
      <span className={`situacao situacao-${s.classe}`} title={s.ajuda}>
        {s.texto}
        {api === "pronta" && `, modelo ${modoApi}`}
      </span>
      <div className="acoes">
        <button type="button" onClick={desfazer} disabled={historico.passado.length === 0} title={historico.passado.length ? `Desfazer: ${historico.passado.at(-1)!.rotulo}` : "Nada para desfazer"} aria-label="Desfazer"><Icone nome="desfazer" /></button>
        <button type="button" onClick={refazer} disabled={historico.futuro.length === 0} title="Refazer" aria-label="Refazer"><Icone nome="refazer" /></button>
        <button type="button" onClick={() => arquivo.current?.click()} title="Abrir um fluxo em JSON"><Icone nome="abrir" /> Abrir</button>
        <button type="button" onClick={exportar} title="Baixar este fluxo em JSON"><Icone nome="baixar" /> Exportar</button>
        <input
          ref={arquivo}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void importar(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </header>
  );
}
