// Grava docs/maestro.gif a partir do site servido em http://localhost:5173 (npm run dev:web).
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import gifenc from "gifenc";
import { PNG } from "pngjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;
const [L, A] = [1200, 750];
const navegador = await chromium.launch({ channel: process.env.CANAL ?? "chrome" });
const page = await navegador.newPage({ viewport: { width: L, height: A } });
await page.goto("http://localhost:5173/");
await page.locator(".react-flow__node").first().waitFor();

const gif = GIFEncoder();
let paleta: number[][] | undefined;
async function quadro(espera: number) {
  const { data } = PNG.sync.read(await page.screenshot());
  const rgba = new Uint8ClampedArray(data);
  paleta ??= quantize(rgba, 128);
  gif.writeFrame(applyPalette(rgba, paleta), L, A, { palette: gif.bytesView().length === 0 ? paleta : undefined, delay: espera });
}
const executar = () => page.getByRole("button", { name: "Executar fluxo" }).click();
/** Fotografa em ritmo de câmera lenta até a condição valer. */
async function filmar(ate: () => Promise<boolean>) {
  while (!(await ate())) await quadro(110);
}

await quadro(1200);
await executar();
// Meia velocidade: 1× vai para 2× e depois para 0,5×.
await page.locator(".velocidade").click({ clickCount: 2 });
await filmar(() => page.locator('[data-id="resposta"]', { hasText: "enviada" }).isVisible());
await quadro(1000);
await page.locator(".nomes button", { hasText: "gerar_segunda_via" }).click();
await quadro(1800);
await page.locator(".abas").getByRole("button", { name: "Conversa" }).click();
await page.getByRole("button", { name: "Cobrança em dobro" }).click();
await quadro(700);
await executar();
await filmar(() => page.locator(".guia-pessoa").isVisible());
await quadro(1200);
await page.locator(".guia-pessoa button").click();
await quadro(1000);
await page.getByLabel("Responda como atendente").fill("Oi! Já vi a duplicidade aqui e estornei a segunda cobrança.");
await page.keyboard.press("Enter");
await page.locator(".atendimento .fala-pessoa").waitFor();
await quadro(2400);
gif.finish();
mkdirSync("docs", { recursive: true });
writeFileSync("docs/maestro.gif", gif.bytes());
console.log(`docs/maestro.gif: ${(gif.bytes().length / 1024 / 1024).toFixed(1)} MB`);
await navegador.close();
