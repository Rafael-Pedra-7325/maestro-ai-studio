import { ferramentaPorNome, type Campo } from "./catalogo.ts";
import { lacunas } from "./dados.ts";
import { Fluxo, type Bloco, type Fio } from "./esquemas.ts";
import { planejar } from "./planejar.ts";
import { tituloDoBloco } from "./titulos.ts";

export type Problema = { nivel: "erro" | "aviso"; mensagem: string; blocoId?: string };
export type Porta = { id: string; rotulo: string };

/** Portas de saída com nome. Lista vazia significa porta única. */
export function portasDe(bloco: Bloco): Porta[] {
  if (bloco.tipo === "condicao") return [{ id: "sim", rotulo: "sim" }, { id: "nao", rotulo: "não" }];
  if (bloco.tipo === "classificar") return bloco.config.categorias.map((c) => ({ id: c.id, rotulo: c.id.replaceAll("_", " ") }));
  return [];
}

export function antecessores(fios: Fio[], blocoId: string): Set<string> {
  const vistos = new Set<string>();
  const visitar = [blocoId];
  while (visitar.length > 0) {
    const atual = visitar.pop()!;
    for (const f of fios) {
      if (f.para === atual && !vistos.has(f.de)) {
        vistos.add(f.de);
        visitar.push(f.de);
      }
    }
  }
  return vistos;
}

/** Campos que podem chegar até um bloco, para o editor sugerir em vez de o visitante adivinhar. */
export function camposQueChegam(fluxo: Pick<Fluxo, "blocos" | "fios">, blocoId: string): Campo[] {
  const antes = antecessores(fluxo.fios, blocoId);
  const campos = new Map<string, string>([
    ["mensagem", "Mensagem do cliente"],
    ["texto", "Texto do bloco anterior"],
  ]);
  for (const bloco of fluxo.blocos) {
    if (!antes.has(bloco.id)) continue;
    if (bloco.tipo === "classificar") {
      campos.set("categoria", "Categoria escolhida");
      campos.set("confianca", "Confiança da categoria");
      campos.set("pediu_pessoa", "Cliente pediu uma pessoa");
    }
    if (bloco.tipo === "pessoa") campos.set("decisao", "Última fala da pessoa");
    const nomes = bloco.tipo === "agente" ? bloco.config.ferramentas : bloco.tipo === "ferramenta" ? [bloco.config.ferramenta] : [];
    for (const nome of nomes) for (const c of ferramentaPorNome(nome)?.devolve ?? []) campos.set(c.campo, c.rotulo);
  }
  return [...campos].map(([campo, rotulo]) => ({ campo, rotulo }));
}

/** A mesma validação roda a cada tecla no editor e de novo na API antes de executar. */
export function validarFluxo(entrada: unknown): Problema[] {
  const lido = Fluxo.safeParse(entrada);
  if (!lido.success) {
    const blocos = (entrada as { blocos?: { id?: string }[] } | null)?.blocos;
    return lido.error.issues.map((i) => ({
      nivel: "erro",
      mensagem: /^(Invalid|Too|Expected|Unrecog)/.test(i.message) ? `Valor inválido em ${i.path.join(".") || "fluxo"}.` : i.message,
      blocoId: i.path[0] === "blocos" && typeof i.path[1] === "number" ? blocos?.[i.path[1]]?.id : undefined,
    }));
  }

  const { blocos, fios } = lido.data;
  const problemas: Problema[] = [];
  const erro = (mensagem: string, blocoId?: string) => problemas.push({ nivel: "erro", mensagem, blocoId });
  const aviso = (mensagem: string, blocoId?: string) => problemas.push({ nivel: "aviso", mensagem, blocoId });
  const porId = new Map(blocos.map((b) => [b.id, b]));

  if (porId.size < blocos.length) erro("Há dois blocos com o mesmo identificador.");
  if (new Set(fios.map((f) => f.id)).size < fios.length) erro("Há dois fios com o mesmo identificador.");

  let fiosQuebrados = false;
  const ligacoes = new Set<string>();
  for (const fio of fios) {
    const de = porId.get(fio.de);
    const para = porId.get(fio.para);
    if (!de || !para) {
      erro("Há um fio ligado a um bloco que não existe.");
      fiosQuebrados = true;
      continue;
    }
    const portas = portasDe(de);
    if (portas.length > 0 ? !portas.some((p) => p.id === fio.saida) : fio.saida !== undefined) {
      erro(`Um fio sai de uma porta que "${tituloDoBloco(de)}" não tem.`, de.id);
    }
    const chave = `${fio.de}|${fio.saida ?? ""}|${fio.para}`;
    if (ligacoes.has(chave)) erro(`"${tituloDoBloco(de)}" e "${tituloDoBloco(para)}" têm fios repetidos.`, de.id);
    ligacoes.add(chave);
    if (para.tipo === "mensagem") erro("Nada pode entrar no bloco de mensagem.", para.id);
    if (de.tipo === "resposta") erro("O bloco de resposta é o fim do fluxo.", de.id);
  }

  if (!fiosQuebrados) {
    try {
      planejar(blocos, fios);
    } catch (e) {
      erro((e as Error).message);
    }
  }

  const entradas = blocos.filter((b) => b.tipo === "mensagem");
  if (entradas.length === 0) erro("Falta o bloco de mensagem, por onde o fluxo começa.");
  if (entradas.length > 1) erro("O fluxo só pode ter um bloco de mensagem.", entradas[1]!.id);
  if (!blocos.some((b) => b.tipo === "resposta")) erro("Falta um bloco de resposta para o fluxo terminar.");

  for (const bloco of blocos) {
    const titulo = tituloDoBloco(bloco);
    if (bloco.tipo !== "mensagem" && !fios.some((f) => f.para === bloco.id)) {
      aviso(`"${titulo}" não recebe nenhum fio e não vai rodar.`, bloco.id);
    }
    const portas = portasDe(bloco);
    if (portas.length > 0) {
      for (const p of portas) {
        if (!fios.some((f) => f.de === bloco.id && f.saida === p.id)) aviso(`A saída "${p.rotulo}" de "${titulo}" está solta.`, bloco.id);
      }
      if (new Set(portas.map((p) => p.id)).size < portas.length) erro(`"${titulo}" tem categorias repetidas.`, bloco.id);
    } else if (bloco.tipo !== "resposta" && !fios.some((f) => f.de === bloco.id)) {
      aviso(`"${titulo}" não leva a lugar nenhum.`, bloco.id);
    }

    if (bloco.tipo === "agente") {
      for (const f of bloco.config.ferramentas) if (!ferramentaPorNome(f)) erro(`A ferramenta "${f}" não existe no catálogo.`, bloco.id);
    }
    if (bloco.tipo === "ferramenta") {
      const ferramenta = ferramentaPorNome(bloco.config.ferramenta);
      if (!ferramenta) erro(`A ferramenta "${bloco.config.ferramenta}" não existe no catálogo.`, bloco.id);
      else {
        for (const [nome, esquema] of Object.entries(ferramenta.parametros.shape)) {
          const opcional = (esquema as { safeParse(v: unknown): { success: boolean } }).safeParse(undefined).success;
          if (!opcional && !bloco.config.argumentos[nome]?.trim()) erro(`Preencha "${nome}" em "${titulo}".`, bloco.id);
        }
      }
    }
    if (bloco.tipo === "condicao" && bloco.config.operador !== "existe" && bloco.config.valor === "") {
      erro(`Preencha o valor de comparação em "${titulo}".`, bloco.id);
    }

    const usados =
      bloco.tipo === "condicao"
        ? [bloco.config.campo]
        : bloco.tipo === "resposta"
          ? lacunas(bloco.config.modelo)
          : bloco.tipo === "ferramenta"
            ? Object.values(bloco.config.argumentos).flatMap(lacunas)
            : [];
    if (usados.length > 0) {
      const chegam = new Set(camposQueChegam(lido.data, bloco.id).map((c) => c.campo));
      for (const campo of new Set(usados)) {
        if (!chegam.has(campo.split(".")[0]!)) aviso(`O campo "${campo}" não chega até "${titulo}".`, bloco.id);
      }
    }
  }
  return problemas;
}

export const temErro = (problemas: Problema[]) => problemas.some((p) => p.nivel === "erro");
