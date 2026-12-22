import { describe, expect, it } from "vitest";
import { criariaCiclo, planejar } from "@maestro/contratos";

const bloco = (id: string) => ({ id, tipo: "agente" });

/** Gerador com semente fixa: a falha de hoje se repete amanhã. */
function sorteador(semente: number) {
  let s = semente;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("planejar", () => {
  it("resolve o losango do PDF em quatro ondas", () => {
    const fios = [["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"], ["d", "e"]].map(([de, para]) => ({ de: de!, para: para! }));
    expect(planejar(["a", "b", "c", "d", "e"].map(bloco), fios)).toEqual([["a"], ["b", "c"], ["d"], ["e"]]);
  });

  it("recusa ciclos", () => {
    const fios = [{ de: "a", para: "b" }, { de: "b", para: "c" }, { de: "c", para: "b" }];
    expect(() => planejar(["a", "b", "c"].map(bloco), fios)).toThrow("O fluxo tem um ciclo.");
  });

  it("em 2.000 grafos aleatórios, nenhum bloco vem antes de quem o alimenta", () => {
    const sortear = sorteador(42);
    for (let n = 0; n < 2000; n++) {
      const ids = Array.from({ length: 1 + Math.floor(sortear() * 30) }, (_, i) => `b${i}`);
      const embaralhados = ids.map((id) => ({ id, p: sortear() })).sort((x, y) => x.p - y.p).map((x) => x.id);
      const densidade = sortear() * 0.4;
      const fios: { de: string; para: string }[] = [];
      embaralhados.forEach((de, i) => embaralhados.slice(i + 1).forEach((para) => sortear() < densidade && fios.push({ de, para })));

      const ondas = planejar(ids.map(bloco), fios);
      const onda = new Map(ondas.flatMap((o, i) => o.map((id) => [id, i] as const)));
      expect(ondas.flat().toSorted()).toEqual(ids.toSorted());
      for (const f of fios) expect(onda.get(f.de)!).toBeLessThan(onda.get(f.para)!);

      if (fios.length > 0) {
        const f = fios[Math.floor(sortear() * fios.length)]!;
        expect(criariaCiclo(fios, f.para, f.de)).toBe(true);
        expect(() => planejar(ids.map(bloco), [...fios, { de: f.para, para: f.de }])).toThrow("ciclo");
      }
    }
  });
});
