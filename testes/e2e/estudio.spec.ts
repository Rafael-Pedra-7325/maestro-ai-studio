import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { Fluxo, validarFluxo } from "@maestro/contratos";
import { criar } from "../apoio.ts";

const COM_API = "http://127.0.0.1:5181/";
const SEM_API = "http://127.0.0.1:5182/";

const bloco = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] .bloco`);
const executar = (page: Page) => page.getByRole("button", { name: "Executar fluxo" }).click();
const resposta = (page: Page) => page.locator(".painel .fala-ia").last();

/** Anota cada vez que um ponto aparece num fio. Ele passa rápido demais para conferir por amostragem. */
const vigiarPontos = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { pontos: number };
    w.pontos = 0;
    new MutationObserver((ms) => {
      for (const m of ms) if ((m.target as SVGElement).classList.contains("ponto") && (m.target as SVGElement).style.visibility === "visible") w.pontos++;
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["style"] });
  });
const pontosVistos = (page: Page) => page.evaluate(() => (window as unknown as { pontos: number }).pontos);

async function abrir(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  if (url === COM_API) await expect(page.locator(".situacao")).toContainText("API ao vivo");
}

for (const [nome, url] of [["com a API", COM_API], ["sem a API", SEM_API]] as const) {
  test(`o primeiro minuto do visitante, ${nome}`, async ({ page }) => {
    // 0 s: a página abre com um fluxo pronto
    await abrir(page, url);
    await expect(page.locator(".react-flow__node")).toHaveCount(8);
    await expect(page.locator(".validacao")).toHaveText("Fluxo válido");

    // 10 s: um clique e a mensagem anda pelos fios
    await vigiarPontos(page);
    await executar(page);
    await expect(resposta(page)).toContainText("R$ 312,00");

    expect(await pontosVistos(page)).toBeGreaterThan(0);

    // 25 s: a partitura mostra as duas ferramentas
    const nomes = page.locator(".nomes");
    await expect(nomes).toContainText("buscar_fatura");
    await expect(nomes).toContainText("gerar_segunda_via");
    await expect(bloco(page, "cobranca")).toContainText("2 ferramentas usadas");
    await page.locator(".nomes").getByRole("button", { name: "buscar_fatura" }).click();
    await expect(page.locator(".chamada[data-escolhida]")).toContainText("F-1987");

    // 40 s: muda a condição pelo caminho que a tela sugere e roda de novo
    await page.locator(".nota.tipo-condicao").click();
    await page.getByRole("button", { name: "Tocar" }).click();
    await page.getByRole("button", { name: "Abrir condição" }).click();
    await page.getByLabel("Valor", { exact: true }).fill("200");
    await expect(bloco(page, "condicao")).toContainText("Valor acima de 200?");
    await executar(page);

    // 60 s: o fluxo pausa e o próprio visitante assume
    await page.locator(".guia").getByRole("button", { name: "Assumir a conversa" }).click();
    const atendimento = page.locator(".atendimento");
    await expect(atendimento).toContainText("O fluxo pausou aqui");
    await expect(atendimento.locator(".resumo")).toContainText("Assunto: cobrança, R$ 312,00.");
    await expect(atendimento.getByRole("button", { name: "Devolver ao fluxo" })).toBeDisabled();
    await page.getByLabel("Responda como atendente").fill("Oi! Já resolvi por aqui.");
    await page.keyboard.press("Enter");
    await expect(atendimento.locator(".fala-pessoa")).toHaveText("Oi! Já resolvi por aqui.");
    await atendimento.getByRole("button", { name: "Devolver ao fluxo" }).click();
    await expect(atendimento).toBeHidden();
    await expect(bloco(page, "resposta")).toContainText("enviada");
    await expect(page.locator(".painel .divisa").last()).toContainText("encerrada");
  });
}

test("recarregar a página no meio não perde nenhum passo", async ({ page }) => {
  await abrir(page, COM_API);
  await executar(page);
  await expect(page.locator(".nomes")).toContainText("buscar_fatura");
  await page.reload();
  await expect(resposta(page)).toContainText("R$ 312,00");
  const seqs = await page.evaluate(() => (JSON.parse(localStorage.getItem("maestro.execucao")!) as { eventos: { seq: number }[] }).eventos.map((e) => e.seq));
  expect(seqs).toEqual(seqs.map((_, i) => i + 1));
  expect(seqs.length).toBeGreaterThan(18);
});

test("recarregar com o fluxo pausado mantém a pausa", async ({ page }) => {
  await abrir(page, SEM_API);
  await page.getByRole("button", { name: "Cobrança em dobro" }).click();
  await executar(page);
  await expect(bloco(page, "pessoa")).toContainText("pausado, estado salvo");
  await page.reload();
  await expect(bloco(page, "pessoa")).toContainText("pausado, estado salvo");
  await page.locator(".guia").getByRole("button", { name: "Assumir a conversa" }).click();
  await expect(page.locator(".resumo")).toContainText("O cliente pediu uma pessoa.");
});

test("rebobinar leva a tela inteira de volta", async ({ page }) => {
  await abrir(page, SEM_API);
  await executar(page);
  await expect(bloco(page, "resposta")).toContainText("enviada");
  await page.getByRole("button", { name: "Voltar ao início" }).click();
  await expect(bloco(page, "resposta")).toContainText("aguardando");
  await expect(page.locator(".painel .fala-ia")).toHaveCount(0);
  await page.getByRole("slider", { name: "Instante da execução" }).press("End");
  await expect(bloco(page, "resposta")).toContainText("enviada");
});

test("monta uma triagem do zero e exporta um JSON que o motor aceita", async ({ page }) => {
  await abrir(page, SEM_API);
  await page.locator(".react-flow__node").first().click();
  for (let n = await page.locator(".react-flow__node").count(); n > 0; n--) {
    await page.locator(".react-flow__node").first().focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Remover bloco" }).click();
    await expect(page.locator(".react-flow__node")).toHaveCount(n - 1);
  }
  await expect(page.locator(".validacao button")).toHaveClass("com-erro");
  await expect(page.getByRole("button", { name: "Executar fluxo" })).toBeDisabled();

  const paleta = page.locator(".paleta");
  const ligar = async (de: string, para: string, saida?: string) => {
    await page.locator(".react-flow__node").filter({ hasText: de }).first().focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Ajustes" }).click();
    await page.getByLabel(saida ? `Ligar a saída ${saida} a outro` : "Ligar este bloco a outro").selectOption({ label: para });
  };
  await paleta.getByRole("button", { name: "Mensagem" }).click();
  await paleta.getByRole("button", { name: "Classificar" }).click();
  for (const [nome, ferramenta] of [["Cobranças", "Buscar fatura"], ["Planos", "Buscar plano"], ["Suporte", "Consultar status"]] as const) {
    await paleta.getByRole("button", { name: "Agente" }).click();
    await page.getByLabel("Nome", { exact: true }).fill(nome);
    await page.getByLabel(ferramenta).check();
  }
  await paleta.getByRole("button", { name: "Condição" }).click();
  await paleta.getByRole("button", { name: "Pessoa" }).click();
  await paleta.getByRole("button", { name: "Resposta" }).click();

  await ligar("Mensagem", "Classificar");
  await ligar("Classificar", "Cobranças", "cobrança");
  await ligar("Classificar", "Planos", "vendas");
  await ligar("Classificar", "Suporte", "técnico");
  await ligar("Cobranças", "Valor acima de 500?");
  await ligar("Planos", "Valor acima de 500?");
  await ligar("Suporte", "Passar para humano");
  await ligar("Valor acima", "Passar para humano", "sim");
  await ligar("Valor acima", "Resposta", "não");
  await ligar("Passar para", "Resposta");
  await expect(page.locator(".validacao")).toHaveText("Fluxo válido");

  const baixar = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar" }).click();
  const fluxo = Fluxo.parse(JSON.parse(readFileSync(await (await baixar).path(), "utf8")));
  expect(validarFluxo(fluxo)).toEqual([]);
  expect((await criar(fluxo, "Quero a segunda via do boleto").rodar()).status).toBe("terminada");
});

test("arrasta um bloco da paleta, liga pela porta e desfaz tudo", async ({ page }) => {
  await abrir(page, SEM_API);
  const quadro = page.locator(".quadro");
  await page.locator(".paleta").getByRole("button", { name: "Agente" }).dragTo(quadro, { targetPosition: { x: 480, y: 60 } });
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  const novo = page.locator('.react-flow__node[data-id^="agente-"]');
  await expect(page.locator(".validacao button")).toHaveClass("com-aviso");

  const fios = page.locator(".react-flow__edge");
  await novo.locator(".react-flow__handle.source").dragTo(page.locator('.react-flow__node[data-id="condicao"] .react-flow__handle.target'));
  await expect(fios).toHaveCount(11);

  await quadro.click({ position: { x: 40, y: 40 } });
  await page.keyboard.press("Control+z");
  await expect(fios).toHaveCount(10);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".react-flow__node")).toHaveCount(8);
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("recusa ligação que fecharia um ciclo", async ({ page }) => {
  await abrir(page, SEM_API);
  await page.locator('.react-flow__node[data-id="condicao"] .porta .react-flow__handle').first().dragTo(page.locator('.react-flow__node[data-id="cobranca"] .react-flow__handle.target'));
  await expect(page.locator(".recado")).toContainText("fecharia um ciclo");
  await expect(page.locator(".react-flow__edge")).toHaveCount(10);
});

test("setas movem o bloco selecionado e Enter abre os detalhes", async ({ page }) => {
  await abrir(page, SEM_API);
  const no = page.locator('.react-flow__node[data-id="cobranca"]');
  const antes = (await no.boundingBox())!;
  await no.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await no.boundingBox())!.x).toBeGreaterThan(antes.x + 20);
  expect((await no.boundingBox())!.y).toBeGreaterThan(antes.y + 5);
  await page.keyboard.press("Enter");
  await expect(page.locator(".painel-bloco h2")).toBeFocused();
  await expect(page.locator(".painel-bloco h2")).toHaveText("Agente cobrança");
});

test("recusa arquivo inválido com explicação", async ({ page }) => {
  await abrir(page, SEM_API);
  await page.locator('input[type="file"]').setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"versao":1,"nome":"x","blocos":[],"fios":[]}') });
  await expect(page.locator(".recado")).toContainText("O fluxo está vazio.");
});

test("os outros modelos prontos rodam até o fim", async ({ page }) => {
  await abrir(page, COM_API);
  await page.getByRole("button", { name: "Vendas com vários agentes" }).click();
  await executar(page);
  await expect(resposta(page)).toContainText("R$ 9.669,60");
  await page.getByRole("button", { name: "Pedido por mensagem" }).click();
  await executar(page);
  await expect(resposta(page)).toContainText("Avenida Paulista");
});

test("com movimento reduzido, o fio acende sem o ponto andar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrir(page, SEM_API);
  await vigiarPontos(page);
  await executar(page);
  await expect(bloco(page, "resposta")).toContainText("enviada");
  await expect(page.locator(".fio-aceso")).toHaveCount(4);
  expect(await pontosVistos(page)).toBe(0);
});

test.describe("celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("vira leitura: lista, partitura e chat", async ({ page }) => {
    await page.goto(SEM_API);
    await expect(page.locator(".lista-fluxo li")).toHaveCount(8);
    await expect(page.locator(".react-flow")).toHaveCount(0);
    await executar(page);
    await expect(page.locator(".lista-fluxo")).toContainText("2 ferramentas usadas");
    await expect(page.locator(".lista-fluxo li").last()).toContainText("enviada");
    await page.getByRole("button", { name: "Partitura" }).click();
    await expect(page.locator(".nomes")).toContainText("buscar_fatura");
    await page.getByRole("button", { name: "Conversa", exact: true }).click();
    await expect(page.locator(".fala-ia").last()).toContainText("R$ 312,00");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
