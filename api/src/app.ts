import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { Pedido, type Aviso } from "@maestro/contratos";
import Fastify, { type FastifyServerOptions } from "fastify";
import { z } from "zod";
import { Banco } from "./banco.ts";
import type { Config } from "./config.ts";
import { Gerente, type Cliente } from "./gerente.ts";

/** Primeira mensagem do WebSocket. O identificador vai no corpo, não na URL, para não parar em logs. */
const Entrada = z.object({ tipo: z.literal("entrar"), sessao: z.uuid() });
const PEDIDOS_POR_SEGUNDO = 10;

function lerJson(bruto: string): unknown {
  try {
    return JSON.parse(bruto);
  } catch {
    return undefined;
  }
}

export async function criarApp(config: Config, logger: FastifyServerOptions["logger"] = false) {
  // O Render fica na frente como proxy: confiar em um salto dá o IP real do visitante.
  const app = Fastify({ logger, trustProxy: (_endereco, salto) => salto < 1, bodyLimit: 1024 });
  const banco = new Banco(config.banco);
  const gerente = new Gerente(banco, config, (e) => app.log.error(e));

  await app.register(cors, { origin: [...config.origens] });
  await app.register(websocket, { options: { maxPayload: 160_000 } });

  app.get("/saude", () => ({ ok: true, modo: gerente.modo }));

  app.get(
    "/ao-vivo",
    {
      websocket: true,
      // CORS não protege WebSocket: a origem precisa ser conferida aqui.
      preValidation: async (req, res) => {
        if (!config.origens.has(req.headers.origin ?? "")) await res.code(403).send({ erro: "Origem não permitida." });
      },
    },
    (socket, req) => {
      const enviar = (aviso: Aviso) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(aviso));
      };
      let cliente: Cliente | undefined;
      let janela = 0;
      let nesta = 0;

      socket.on("message", (bruto: Buffer) => {
        const agora = Math.floor(Date.now() / 1000);
        if (agora !== janela) [janela, nesta] = [agora, 0];
        if (++nesta > PEDIDOS_POR_SEGUNDO) return enviar({ tipo: "erro", codigo: "limite", mensagem: "Muitos pedidos de uma vez." });

        const conteudo = lerJson(bruto.toString());
        if (!cliente) {
          const entrada = Entrada.safeParse(conteudo);
          if (!entrada.success) return socket.close(1008, "Entre primeiro.");
          cliente = { sessao: entrada.data.sessao, ip: req.ip, enviar };
          return enviar({ tipo: "pronto", modo: gerente.modoDaSessao(cliente.sessao) });
        }
        const pedido = Pedido.safeParse(conteudo);
        if (!pedido.success) {
          const id = z.object({ execucaoId: z.string().max(60) }).safeParse(conteudo);
          return enviar({ tipo: "erro", codigo: "pedido_invalido", mensagem: "O pedido não segue o formato esperado.", execucaoId: id.data?.execucaoId });
        }
        try {
          gerente.atender(cliente, pedido.data);
        } catch (e) {
          app.log.error(e);
          enviar({ tipo: "erro", codigo: "interno", mensagem: "Algo falhou no servidor.", execucaoId: pedido.data.execucaoId });
        }
      });
      socket.on("close", () => cliente && gerente.sair(cliente));
    },
  );

  app.addHook("onClose", () => {
    gerente.fechar();
    banco.fechar();
  });
  gerente.retomarAbertas();
  return app;
}
