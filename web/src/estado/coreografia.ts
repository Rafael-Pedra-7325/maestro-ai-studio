import type { EstadoExecucao, Fluxo } from "@maestro/contratos";

const consulta = window.matchMedia("(prefers-reduced-motion: reduce)");
export const menosMovimento = () => consulta.matches;
/** Quanto o ponto dourado leva para atravessar um fio. */
export const duracaoDoFio = () => (menosMovimento() ? 0 : 480);

export type Coreografia = { fios: Record<string, number>; chegadas: Record<string, number>; fim: number };

/**
 * Uma condição termina em zero milissegundos, mas o ponto precisa de tempo para ser visto.
 * Aqui cada ponto só sai depois que o anterior chegou. A partitura continua com os tempos reais.
 */
export function coreografar(fluxo: Fluxo, estado: EstadoExecucao): Coreografia {
  const c: Coreografia = { fios: {}, chegadas: {}, fim: estado.t };
  const dura = duracaoDoFio();
  for (const id of estado.ordem) {
    const bloco = estado.blocos[id]!;
    let chega = bloco.inicio;
    for (const fio of fluxo.fios) if (fio.para === id && c.fios[fio.id] !== undefined) chega = Math.max(chega, c.fios[fio.id]! + dura);
    c.chegadas[id] = chega;
    c.fim = Math.max(c.fim, chega);
    if (bloco.status !== "terminou") continue;
    const sai = Math.max(bloco.fim!, chega);
    for (const fio of fluxo.fios) if (fio.de === id && (fio.saida === undefined || fio.saida === bloco.escolha)) c.fios[fio.id] = sai;
  }
  return c;
}
