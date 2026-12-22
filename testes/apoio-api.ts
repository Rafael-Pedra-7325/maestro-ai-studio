import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import WebSocket from "ws";
import type { Aviso, Evento } from "@maestro/contratos";
import { criarApp } from "../api/src/app.ts";
import { lerConfig } from "../api/src/config.ts";

export const ORIGEM = "http://localhost:5173";
export const EM_DOBRO = "Fui cobrado duas vezes no mesmo mês. Quero falar com uma pessoa.";
export let pasta: string;
export const fechar: (() => unknown)[] = [];

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), "maestro-"));
});
afterEach(async () => {
  for (const f of fechar.splice(0).reverse()) await f();
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

export async function ligar(extra: Record<string, string> = {}) {
  const app = await criarApp(lerConfig({ BANCO: join(pasta, "teste.sqlite"), ORIGEM_PERMITIDA: ORIGEM, RITMO_SIMULADO: "0.2", ...extra }));
  const url = await app.listen({ port: 0, host: "127.0.0.1" });
  let aberto = true;
  const desligar = async () => {
    if (aberto) await app.close();
    aberto = false;
  };
  fechar.push(desligar);
  return { url, desligar };
}

export async function entrar(url: string, sessao: string = randomUUID(), origem = ORIGEM) {
  const ws = new WebSocket(`${url.replace("http", "ws")}/ao-vivo`, { origin: origem });
  const avisos: Aviso[] = [];
  const ouvintes = new Set<() => void>();
  ws.on("message", (m) => {
    avisos.push(JSON.parse(String(m)) as Aviso);
    ouvintes.forEach((o) => o());
  });
  await new Promise<void>((ok, erro) => ws.once("open", ok).once("error", erro));
  fechar.push(() => ws.terminate());
  const ate = (condicao: () => boolean) =>
    new Promise<void>((ok, falha) => {
      const alarme = setTimeout(() => falha(new Error(`Não chegou a tempo. Último: ${JSON.stringify(avisos.at(-1))?.slice(0, 300)}`)), 15_000);
      const conferir = () => {
        if (!condicao()) return;
        clearTimeout(alarme);
        ouvintes.delete(conferir);
        ok();
      };
      ouvintes.add(conferir);
      conferir();
    });
  const enviar = (pedido: object) => ws.send(JSON.stringify(pedido));
  const eventos = () => avisos.flatMap((a) => (a.tipo === "evento" ? [a.evento] : []));
  const chegou = (tipo: Evento["tipo"]) => ate(() => eventos().some((e) => e.tipo === tipo));
  const erro = async () => {
    await ate(() => avisos.some((a) => a.tipo === "erro"));
    return avisos.find((a) => a.tipo === "erro")!;
  };
  enviar({ tipo: "entrar", sessao });
  await ate(() => avisos.some((a) => a.tipo === "pronto"));
  return { ws, avisos, enviar, eventos, chegou, erro, ate, sessao };
}

export const sequencia = (eventos: Evento[]) => eventos.map((e) => e.seq);
export const deUmA = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
