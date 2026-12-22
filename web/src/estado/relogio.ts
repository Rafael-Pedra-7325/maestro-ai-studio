import { useSyncExternalStore } from "react";

/**
 * O tempo da partitura. Tudo na tela é função dele: rebobinar é só mudar `t`.
 * Fica fora do React porque muda a cada quadro; quem precisa assina e lê.
 */
class Relogio {
  t = 0;
  /** Instante do último evento recebido. */
  total = 0;
  /** Até o último ponto chegar ao fim do fio. */
  fim = 0;
  tocando = false;
  aoVivo = false;
  velocidade = 1;
  private correndo = false;
  private quadro = 0;
  private anterior = 0;
  private readonly ouvintes = new Set<() => void>();

  assinar = (ouvinte: () => void) => {
    this.ouvintes.add(ouvinte);
    return () => void this.ouvintes.delete(ouvinte);
  };
  private avisar() {
    for (const o of this.ouvintes) o();
  }

  /** Execução nova: ao vivo acompanha os eventos; gravada toca do começo. */
  comecar(aoVivo: boolean) {
    this.t = this.fim = 0;
    this.total = aoVivo ? 0 : Infinity;
    this.aoVivo = aoVivo;
    this.tocando = true;
    this.velocidade = 1;
    this.ligar();
  }

  informar(total: number, fim: number, correndo: boolean) {
    const mudou = total !== this.total || correndo !== this.correndo;
    // Quem está no fim acompanha o que chega. Quem rebobinou fica onde está.
    if (mudou && this.t >= this.total) this.aoVivo = this.tocando = true;
    Object.assign(this, { total, fim: Math.max(total, fim), correndo });
    if (this.aoVivo) this.t = Math.max(this.t, total);
    if (this.tocando) this.ligar();
    this.avisar();
  }

  /** Mostra a execução inteira já parada no fim. */
  irAoFim() {
    this.aoVivo = this.correndo;
    this.tocando = this.correndo;
    this.t = this.fim;
    if (this.tocando) this.ligar();
    this.avisar();
  }

  irPara(t: number) {
    if (t >= this.total) return this.irAoFim();
    this.aoVivo = this.tocando = false;
    this.t = Math.max(0, t);
    this.avisar();
  }

  tocar() {
    if (this.t >= this.total && !this.correndo) this.t = 0;
    this.tocando = true;
    this.ligar();
    this.avisar();
  }

  pausar() {
    this.aoVivo = this.tocando = false;
    this.avisar();
  }

  mudarVelocidade(v: number) {
    this.velocidade = v;
    this.avisar();
  }

  private ligar() {
    if (this.quadro) return;
    this.anterior = performance.now();
    this.quadro = requestAnimationFrame(this.passo);
  }

  private passo = (agora: number) => {
    this.quadro = 0;
    if (!this.tocando) return;
    const andou = Math.min(1000, Math.max(0, agora - this.anterior));
    this.anterior = agora;
    this.t += andou * (this.aoVivo ? 1 : this.velocidade);
    if (this.correndo && this.t >= this.total) this.aoVivo = true;
    if (!this.correndo && this.t >= this.fim) {
      this.t = this.fim;
      this.tocando = false;
      this.aoVivo = false;
    } else this.quadro = requestAnimationFrame(this.passo);
    this.avisar();
  };
}

export const relogio = new Relogio();

/** Só renderiza de novo quando o valor escolhido muda. Escolha sempre um valor primitivo. */
export function useRelogio<T extends string | number | boolean>(escolher: (r: Relogio) => T): T {
  return useSyncExternalStore(relogio.assinar, () => escolher(relogio));
}
