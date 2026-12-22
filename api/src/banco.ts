import { DatabaseSync } from "node:sqlite";
import { Evento, Fluxo } from "@maestro/contratos";

export type Registro = { id: string; sessao: string; fluxo: Fluxo; mensagem: string };

/** Um evento por linha. Não existe coluna de estado: o estado é a soma dos eventos. */
export class Banco {
  private readonly db: DatabaseSync;
  private readonly sql;

  constructor(arquivo: string) {
    this.db = new DatabaseSync(arquivo);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS execucoes (
        id TEXT PRIMARY KEY, sessao TEXT NOT NULL, fluxo TEXT NOT NULL, mensagem TEXT NOT NULL, criada INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS eventos (
        execucao TEXT NOT NULL REFERENCES execucoes(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL, tipo TEXT NOT NULL, conteudo TEXT NOT NULL,
        PRIMARY KEY (execucao, seq)
      ) STRICT, WITHOUT ROWID;
    `);
    this.sql = {
      criar: this.db.prepare("INSERT INTO execucoes (id, sessao, fluxo, mensagem, criada) VALUES (?, ?, ?, ?, ?)"),
      ler: this.db.prepare("SELECT id, sessao, fluxo, mensagem FROM execucoes WHERE id = ?"),
      gravar: this.db.prepare("INSERT INTO eventos (execucao, seq, tipo, conteudo) VALUES (?, ?, ?, ?)"),
      eventos: this.db.prepare("SELECT conteudo FROM eventos WHERE execucao = ? ORDER BY seq"),
      abertas: this.db.prepare(
        "SELECT id FROM execucoes e WHERE NOT EXISTS (SELECT 1 FROM eventos v WHERE v.execucao = e.id AND v.tipo IN ('execucao_terminou', 'execucao_falhou'))",
      ),
      limpar: this.db.prepare("DELETE FROM execucoes WHERE criada < ?"),
    };
  }

  criar(r: Registro) {
    this.sql.criar.run(r.id, r.sessao, JSON.stringify(r.fluxo), r.mensagem, Date.now());
  }
  ler(id: string): Registro | undefined {
    const linha = this.sql.ler.get(id) as { id: string; sessao: string; fluxo: string; mensagem: string } | undefined;
    return linha && { ...linha, fluxo: Fluxo.parse(JSON.parse(linha.fluxo)) };
  }
  gravar(execucao: string, evento: Evento) {
    this.sql.gravar.run(execucao, evento.seq, evento.tipo, JSON.stringify(evento));
  }
  eventos(execucao: string): Evento[] {
    return this.sql.eventos.all(execucao).map((l) => Evento.parse(JSON.parse(String(l.conteudo))));
  }
  abertas(): string[] {
    return this.sql.abertas.all().map((l) => String(l.id));
  }
  limparAntigas(antesDe: number) {
    this.sql.limpar.run(antesDe);
  }
  fechar() {
    this.db.close();
  }
}
