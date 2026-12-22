import { buscarCampo, comoNumero, emReais, mostrar, portasDe, ROTULO_OPERADOR, type Bloco, type EstadoBloco } from "@maestro/contratos";

const casas = (v: number, n: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: n, maximumFractionDigits: n });

export const duracao = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${casas(ms / 1000, 2)} s`);
export const segundos = (ms: number) => `${casas(ms / 1000, 2)} s`;
export const tokens = (n: number) => `${n.toLocaleString("pt-BR")} tokens`;
export const custo = (v: number) => `US$ ${casas(v, v > 0 && v < 0.00005 ? 6 : 4)}`;
/** "R$ 612,00" nunca se parte entre duas linhas. */
export const semQuebra = (texto: string) => texto.replaceAll("R$ ", "R$\u00a0");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Campos que guardam dinheiro. O resto dos números aparece como número. */
const DINHEIRO = new Set(["valor", "total", "preco"]);
export function valorDoCampo(campo: string, valor: unknown): string {
  const numero = DINHEIRO.has(campo) ? comoNumero(valor) : undefined;
  if (numero !== undefined) return emReais(numero);
  if (campo === "confianca" && typeof valor === "number") return casas(valor, 2);
  return mostrar(valor);
}

/** A segunda linha do bloco: a configuração antes de rodar, o que aconteceu depois. */
export function legenda(bloco: Bloco, estado: EstadoBloco | undefined, rodou: boolean): string {
  if (!rodou) {
    switch (bloco.tipo) {
      case "mensagem":
        return "chega pelo chat";
      case "classificar":
        return plural(bloco.config.categorias.length, "categoria", "categorias");
      case "agente":
        return bloco.config.ferramentas.length === 0 ? "sem ferramentas" : plural(bloco.config.ferramentas.length, "ferramenta", "ferramentas");
      case "ferramenta":
        return bloco.config.ferramenta;
      case "condicao":
        return `${bloco.config.campo} ${ROTULO_OPERADOR[bloco.config.operador]} ${bloco.config.operador === "existe" ? "" : bloco.config.valor}`.trim();
      case "pessoa":
        return "pausa e espera alguém";
      case "resposta":
        return "vai para o cliente";
    }
  }
  if (!estado) return "aguardando";
  if (estado.status === "pulado") return "não acionado";
  if (estado.status === "falhou") return "falhou";
  if (estado.status === "pausado") return "pausado, estado salvo";
  if (estado.status === "executando") return bloco.tipo === "agente" && estado.ferramentas.length > 0 ? `usou ${estado.ferramentas.at(-1)!.ferramenta}` : "trabalhando";
  switch (bloco.tipo) {
    case "mensagem":
      return "chegou pelo chat";
    case "classificar":
      return `${portasDe(bloco).find((p) => p.id === estado.escolha)?.rotulo ?? estado.escolha}, ${valorDoCampo("confianca", estado.saida?.dados.confianca)}`;
    case "agente":
      return estado.ferramentas.length === 0 ? "respondeu direto" : plural(estado.ferramentas.length, "ferramenta usada", "ferramentas usadas");
    case "ferramenta":
      return "concluída";
    case "condicao": {
      const valor = valorDoCampo(bloco.config.campo, buscarCampo(estado.entrada?.dados, bloco.config.campo));
      const resposta = estado.escolha === "sim" ? "sim" : "não";
      return valor && valor !== resposta ? `${resposta}, ${valor}` : resposta;
    }
    case "pessoa":
      return "pessoa respondeu";
    case "resposta":
      return "enviada";
  }
}
