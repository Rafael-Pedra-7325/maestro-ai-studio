# Maestro

Estúdio visual onde agentes de IA são montados por blocos e executados ao vivo. A mensagem percorre os fios na tela, e a execução inteira vira uma partitura que pode ser pausada, rebobinada e inspecionada.

![Uma mensagem percorre o fluxo, a partitura mostra cada passo e uma pessoa assume a conversa](docs/maestro.gif)

## Rodar

Precisa do Node 22.13 ou mais novo.

```bash
npm install
npm run dev
```

Abra http://localhost:5173. Não precisa de chave: sem ela, tudo roda no modo simulado.

Para usar um modelo real, copie `api/.env.example` para `api/.env` e preencha `LLM_API_KEY` e `LLM_MODELO`. Depois, trocar só `MAESTRO_MODO` entre `simulado` e `real` muda quem responde no mesmo fluxo. `LLM_BASE_URL` aponta para o Gemini, para o NexusGate ou para outro servidor compatível com OpenAI.

## O que dá para fazer

- Montar fluxos arrastando blocos, com desfazer, validação ao vivo e exportação em JSON
- Começar de três modelos prontos: triagem de suporte, vendas com vários agentes e pedido por mensagem solta
- Clicar em qualquer nota da partitura para ver entrada, saída, prompt, tokens, custo e tempo
- Rebobinar: a tela inteira volta ao instante do cursor
- Assumir a conversa quando o fluxo pausa e pede uma pessoa, com um resumo do caso
- Usar só o teclado: setas movem o bloco, Enter abre os detalhes, e o painel liga blocos sem arrastar

## Como funciona

| Pasta | O que tem |
| --- | --- |
| `contratos/` | Esquemas Zod, `planejar`, validação e a soma dos eventos. Usado no site e na API |
| `api/` | Servidor Fastify, SQLite e o motor em `api/src/motor` |
| `web/` | Editor em React e React Flow |
| `fluxos/` | Os três modelos prontos |
| `testes/` | Testes do motor, da API e da tela, e as medições |

**O fluxo é um grafo sem ciclos.** `planejar` ordena os blocos em ondas, e cada onda roda em paralelo. Repetição só existe dentro do agente, com número máximo de passos, então todo fluxo termina.

**O estado é a soma dos eventos.** Cada passo é uma linha no SQLite. A partitura, a volta no tempo, a reconexão e a retomada leem a mesma lista. Respostas do modelo e ferramentas já gravadas não são chamadas de novo depois de uma queda.

**O motor roda em dois lugares.** Ele não depende do Node, então a página usa o mesmo código. Enquanto a API acorda, um modelo pronto sem edição toca uma execução gravada, e um fluxo editado roda no próprio navegador, no modo simulado.

**Segurança.** Condições são campo, operador e valor, sem `eval`. A ferramenta de HTTP só chama domínios de uma lista fixa e não segue redirecionamento. O servidor confere a origem do WebSocket e limita passos, tokens e execuções por sessão.

## Medições

| O que | Resultado | Como repetir |
| --- | --- | --- |
| Ordem de execução | 2.000 grafos aleatórios, nenhum bloco antes de quem o alimenta | `npm test` |
| Ciclos | Recusados no editor e na API | `npm test` e `npm run e2e` |
| Retomada | Mesmo resultado ao interromper em cada evento, em 4 cenários | `npm test` |
| Classificação, modo simulado | 66 de 100 mensagens rotuladas | `npm run avaliar` |
| Memória da API | Pico de 105 MB com 20 execuções simultâneas | `npm run build -w api` e `npm run memoria` |

O modo simulado classifica por palavras-chave, e mensagem sem nenhuma palavra conhecida cai na primeira categoria. Com `LLM_API_KEY` e `LLM_MODELO` no ambiente, `npm run avaliar` mede o modelo real. Memória medida no Windows 11 com Node 26.

## Testar

```bash
npm test
npx playwright install chromium
npm run e2e
```

Com o Chrome já instalado, defina `CANAL=chrome` no ambiente e pule a segunda linha.

Depois de mudar um modelo pronto ou o motor, rode `npm run gravar` para refazer a demonstração. `npm run gif` refaz a imagem deste arquivo, com `npm run dev:web` aberto.

## Publicar no Render

O `render.yaml` cria os dois serviços. Confira as duas URLs depois da criação: `VITE_API_URL` no site e `ORIGEM_PERMITIDA` na API. A API grátis dorme após 15 minutos sem uso, e o SQLite some quando ela reinicia.

Clientes, faturas, planos e pedidos são fictícios. Tokens e custo do modo simulado são estimativas.
