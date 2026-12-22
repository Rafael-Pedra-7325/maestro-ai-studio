import type { Bloco, Fio, Fluxo } from "@maestro/contratos";

/** Command: cada edição sabe se aplicar e se desfazer. */
export interface Comando {
  readonly rotulo: string;
  aplicar(fluxo: Fluxo): Fluxo;
  reverter(fluxo: Fluxo): Fluxo;
  /** Une edições seguidas da mesma coisa: digitar uma frase desfaz de uma vez, não letra por letra. */
  juntar?(seguinte: Comando): Comando | undefined;
}

export class AdicionarBloco implements Comando {
  readonly rotulo = "adicionar bloco";
  constructor(private readonly bloco: Bloco) {}
  aplicar = (f: Fluxo): Fluxo => ({ ...f, blocos: [...f.blocos, this.bloco] });
  reverter = (f: Fluxo): Fluxo => ({ ...f, blocos: f.blocos.filter((b) => b.id !== this.bloco.id) });
}

export class LigarFio implements Comando {
  readonly rotulo = "ligar blocos";
  constructor(private readonly fio: Fio) {}
  aplicar = (f: Fluxo): Fluxo => ({ ...f, fios: [...f.fios, this.fio] });
  reverter = (f: Fluxo): Fluxo => ({ ...f, fios: f.fios.filter((x) => x.id !== this.fio.id) });
}

export class Remover implements Comando {
  readonly rotulo = "remover";
  private antes?: Pick<Fluxo, "blocos" | "fios">;
  constructor(
    private readonly blocos: ReadonlySet<string>,
    private readonly fios: ReadonlySet<string> = new Set(),
  ) {}
  aplicar = (f: Fluxo): Fluxo => {
    this.antes = { blocos: f.blocos, fios: f.fios };
    return {
      ...f,
      blocos: f.blocos.filter((b) => !this.blocos.has(b.id)),
      fios: f.fios.filter((x) => !this.fios.has(x.id) && !this.blocos.has(x.de) && !this.blocos.has(x.para)),
    };
  };
  reverter = (f: Fluxo): Fluxo => ({ ...f, ...this.antes });
}

type Posicoes = Map<string, Bloco["posicao"]>;

export class MoverBlocos implements Comando {
  readonly rotulo = "mover";
  constructor(
    private readonly de: Posicoes,
    private readonly para: Posicoes,
    private readonly peloTeclado = false,
  ) {}
  private colocar = (f: Fluxo, onde: Posicoes): Fluxo => ({
    ...f,
    blocos: f.blocos.map((b) => (onde.has(b.id) ? { ...b, posicao: onde.get(b.id)! } : b)),
  });
  aplicar = (f: Fluxo) => this.colocar(f, this.para);
  reverter = (f: Fluxo) => this.colocar(f, this.de);
  juntar(seguinte: Comando): Comando | undefined {
    const mesmos = seguinte instanceof MoverBlocos && this.peloTeclado && seguinte.peloTeclado && [...seguinte.para.keys()].join() === [...this.para.keys()].join();
    return mesmos ? new MoverBlocos(this.de, (seguinte as MoverBlocos).para, true) : undefined;
  }
}

/** Edita um bloco. Leva os fios junto, porque mexer nas categorias muda as portas de saída. */
export class EditarBloco implements Comando {
  readonly rotulo = "editar bloco";
  constructor(
    private readonly antes: Bloco,
    private readonly depois: Bloco,
    private readonly campo: string,
    private readonly fiosAntes: Fio[],
    private readonly fiosDepois: Fio[],
  ) {}
  private trocar = (f: Fluxo, bloco: Bloco, fios: Fio[]): Fluxo => ({
    ...f,
    // A posição fica a que estiver valendo: só o conteúdo é trocado.
    blocos: f.blocos.map((b) => (b.id === bloco.id ? { ...bloco, posicao: b.posicao } : b)),
    fios,
  });
  aplicar = (f: Fluxo) => this.trocar(f, this.depois, this.fiosDepois);
  reverter = (f: Fluxo) => this.trocar(f, this.antes, this.fiosAntes);
  juntar(seguinte: Comando): Comando | undefined {
    return seguinte instanceof EditarBloco && seguinte.depois.id === this.depois.id && seguinte.campo === this.campo
      ? new EditarBloco(this.antes, seguinte.depois, this.campo, this.fiosAntes, seguinte.fiosDepois)
      : undefined;
  }
}

export class Renomear implements Comando {
  readonly rotulo = "renomear fluxo";
  constructor(
    private readonly de: string,
    private readonly para: string,
  ) {}
  aplicar = (f: Fluxo): Fluxo => ({ ...f, nome: this.para });
  reverter = (f: Fluxo): Fluxo => ({ ...f, nome: this.de });
  juntar = (seguinte: Comando) => (seguinte instanceof Renomear ? new Renomear(this.de, seguinte.para) : undefined);
}

const JUNTAR_ATE = 1200;
const MAXIMO = 100;

export type Historico = { passado: Comando[]; futuro: Comando[]; quando: number };
export const historicoVazio = (): Historico => ({ passado: [], futuro: [], quando: 0 });

export function registrar(h: Historico, comando: Comando, agora: number): Historico {
  const ultimo = h.passado.at(-1);
  const junto = ultimo && agora - h.quando < JUNTAR_ATE ? ultimo.juntar?.(comando) : undefined;
  const passado = junto ? [...h.passado.slice(0, -1), junto] : [...h.passado, comando].slice(-MAXIMO);
  return { passado, futuro: [], quando: agora };
}
