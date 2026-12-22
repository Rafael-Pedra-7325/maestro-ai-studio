/** Lista fixa. A ferramenta de HTTP não chama nenhum outro endereço. */
export const DOMINIOS_PERMITIDOS: ReadonlySet<string> = new Set(["viacep.com.br", "brasilapi.com.br"]);
const TAMANHO_MAXIMO = 50_000;

export async function buscarPermitido(endereco: string, sinal: AbortSignal, buscar: typeof fetch = fetch): Promise<unknown> {
  const url = new URL(endereco);
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || !DOMINIOS_PERMITIDOS.has(url.hostname)) {
    throw new Error(`O domínio ${url.hostname} não está na lista permitida.`);
  }
  // redirect: "error" impede que um domínio permitido leve a outro que não está na lista.
  const resposta = await buscar(url.href, { signal: sinal, redirect: "error", headers: { accept: "application/json" } });
  if (!resposta.ok) throw new Error(`O serviço externo respondeu com erro ${resposta.status}.`);
  const texto = await resposta.text();
  if (texto.length > TAMANHO_MAXIMO) throw new Error("A resposta do serviço externo é grande demais.");
  return JSON.parse(texto);
}
