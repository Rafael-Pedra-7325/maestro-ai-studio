type Bloco = { id: string; tipo: string };
type Fio = { de: string; para: string };

// Kahn: devolve ondas de blocos que podem rodar em paralelo
export function planejar(blocos: Bloco[], fios: Fio[]): string[][] {
  const entradas = new Map(blocos.map((b) => [b.id, 0]));
  for (const f of fios) entradas.set(f.para, entradas.get(f.para)! + 1);

  const ondas: string[][] = [];
  let prontos = blocos.filter((b) => entradas.get(b.id) === 0).map((b) => b.id);
  let vistos = 0;

  while (prontos.length > 0) {
    ondas.push(prontos);
    vistos += prontos.length;
    const proximos: string[] = [];
    for (const f of fios.filter((f) => prontos.includes(f.de))) {
      const faltam = entradas.get(f.para)! - 1;
      entradas.set(f.para, faltam);
      if (faltam === 0) proximos.push(f.para);
    }
    prontos = proximos;
  }
  if (vistos < blocos.length) throw new Error("O fluxo tem um ciclo.");
  return ondas;
}

/** Ligar `de` em `para` fecharia um ciclo? O editor pergunta antes de aceitar o fio. */
export function criariaCiclo(fios: Fio[], de: string, para: string): boolean {
  const visitar = [para];
  const vistos = new Set<string>();
  while (visitar.length > 0) {
    const atual = visitar.pop()!;
    if (atual === de) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    for (const f of fios) if (f.de === atual) visitar.push(f.para);
  }
  return false;
}
