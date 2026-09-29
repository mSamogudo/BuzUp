/* Percorre a compra de bilhete a serio, no sistema a correr, e guarda um PNG
 * por passo. Nao e uma maqueta: e o `/comprar` e o `/checkout` do frontend
 * contra o backend com os dados de arranque.
 *
 * Correr:  node captura.mjs desktop   |   node captura.mjs mobile
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const MODO = process.argv[2] === "mobile" ? "mobile" : "desktop";
const RAIZ = process.argv[3] || "/home/edircio-bachita/GitHub/BuzUp/marketing/demo_compra";
const PASTA = join(RAIZ, MODO === "mobile" ? "mobile" : "web");
mkdirSync(PASTA, { recursive: true });

// `width`/`height` a solta NAO sao opcoes de contexto do Playwright — vao
// dentro de `viewport`. Postas por fora sao ignoradas em silencio, e os dois
// lotes sairam a 1280x720 quando eu julgava estar a medir 1440 e 390.
const VISTA = MODO === "mobile"
  ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

const BASE = "http://localhost:3008";
// A carreira interprovincial: e a unica com lugar marcado, e sem ela o passo
// "Lugares" aparecia na barra de progresso e nunca abria.
//
// O que se ESCREVE e o que se CLICA sao coisas diferentes: ha uma paragem
// urbana chamada so "Junta", e escrever "Junta" trazia as duas — o `.first()`
// apanhava a errada e a pesquisa nao devolvia partida nenhuma.
const ORIGEM = { escrever: "Maputo", opcao: /^Maputo — Junta/ };
const DESTINO = { escrever: "Inhambane", opcao: /^Inhambane/ };

let n = 0;
const passos = [];

async function tirar(pagina, nome, nota) {
  n += 1;
  const ficheiro = join(PASTA, `${String(n).padStart(2, "0")}-${nome}.png`);
  // `animations: disabled` congela transicoes a meio caminho, que e o que
  // costuma sair tremido numa sequencia montada em video.
  await pagina.screenshot({ path: ficheiro, animations: "disabled" });
  passos.push({ n, nome, nota, ficheiro });
  console.log(`  ${String(n).padStart(2, "0")}  ${nome.padEnd(26)} ${nota}`);
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...VISTA, locale: "pt-PT", timezoneId: "Africa/Maputo" });
  const pagina = await ctx.newPage();
  pagina.setDefaultTimeout(15000);

  // O `/media` do Django sai com o endereco INTERNO do contentor
  // (`http://backend:8000/...`), porque o proxy do Vite poe `changeOrigin`
  // e o Django constroi a URL absoluta a partir do Host que recebe. O browser
  // nao resolve `backend`, e o logotipo da marca entra partido. Aqui
  // reencaminha-se; a correccao de fundo e no `vite.config`, nao neste script.
  await pagina.route("http://backend:8000/**", (rota) =>
    rota.continue({ url: rota.request().url().replace("http://backend:8000", "http://localhost:8008") }));

  console.log(`\n${MODO.toUpperCase()} — ${VISTA.viewport.width}x${VISTA.viewport.height}\n`);

  // ── 1. O formulario vazio ────────────────────────────────────────────
  await pagina.goto(`${BASE}/comprar`, { waitUntil: "networkidle" });
  await pagina.waitForSelector("#o");
  await esperar(700);
  await tirar(pagina, "pesquisa-vazia", "o passageiro chega a compra");

  // ── 2. A origem, com a lista aberta ──────────────────────────────────
  await pagina.click("#o");
  await pagina.type("#o", ORIGEM.escrever, { delay: 80 });
  await pagina.waitForSelector(".bzbk-combo-opt");
  await esperar(300);
  await tirar(pagina, "origem-lista", "escreve a paragem de partida");

  await pagina.locator(".bzbk-combo-opt", { hasText: ORIGEM.opcao }).first().click();
  await esperar(250);

  // ── 3. O destino, com a lista aberta ─────────────────────────────────
  await pagina.click("#d");
  await pagina.type("#d", DESTINO.escrever, { delay: 80 });
  await pagina.waitForSelector(".bzbk-combo-opt");
  await esperar(300);
  await tirar(pagina, "destino-lista", "escreve a paragem de chegada");

  await pagina.locator(".bzbk-combo-opt", { hasText: DESTINO.opcao }).first().click();
  await esperar(250);

  // ── 4. O calendario aberto ───────────────────────────────────────────
  await pagina.click(".campo-data-botao");
  await pagina.waitForSelector("[role='dialog'] table, .rdp", { timeout: 8000 });
  await esperar(400);
  await tirar(pagina, "calendario", "escolhe o dia da viagem");

  // Amanha, para a partida ainda estar por sair.
  const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
  const dia = String(amanha.getDate());
  await pagina.locator("[role='dialog'] button.rdp-day_button:not([disabled])")
    .filter({ hasText: new RegExp(`^${dia}$`) }).first().click();
  await esperar(400);

  await tirar(pagina, "pesquisa-preenchida", "percurso e data escolhidos");

  // ── 5. As partidas ───────────────────────────────────────────────────
  await pagina.getByRole("button", { name: /Procurar partidas|Search/i }).click();
  await pagina.waitForSelector(".bzbk-trip", { timeout: 15000 });
  await esperar(500);
  await tirar(pagina, "partidas", "o sistema mostra as partidas do dia");

  // ── 6. A planta do autocarro ─────────────────────────────────────────
  await pagina.locator(".bzbk-trip").first().click();
  await pagina.waitForSelector(".bzbk-legenda", { timeout: 15000 });
  await esperar(700);
  await tirar(pagina, "lugares", "a planta, com o resumo por cima");

  // Um lugar a meio do autocarro, dos que estao livres. No telemovel a planta
  // e alta e o banco fica fora da vista: sem o `scrollIntoView` o clique nao
  // chegava a acontecer e o botao ficava em "Falta escolher 1".
  const banco = pagina.locator("button:not([disabled])").filter({ hasText: /^6C$/ }).first();
  if (await banco.count()) {
    await banco.scrollIntoViewIfNeeded();
    await banco.click();
    await esperar(600);
  }
  const seguir = pagina.getByRole("button", { name: /Continuar/i }).first();
  if (!(await seguir.count())) {
    // Rede de seguranca: qualquer banco livre serve para a sequencia.
    const livre = pagina.locator(".bzbk-seat:not([disabled]), button:not([disabled])")
      .filter({ hasText: /^\d+[A-E]$/ }).first();
    await livre.scrollIntoViewIfNeeded();
    await livre.click();
    await esperar(600);
  }
  await pagina.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await esperar(300);
  await tirar(pagina, "lugar-escolhido", "o lugar fica azul e o botao acende");

  // ── 7. O checkout ────────────────────────────────────────────────────
  await pagina.getByRole("button", { name: /Continuar/i }).first().click();
  await pagina.waitForURL(/\/checkout/, { timeout: 15000 });
  await pagina.waitForSelector(".bzbk-title, .bzbk-h2", { timeout: 15000 });
  await esperar(900);
  await tirar(pagina, "checkout", "quem viaja, pagamento e resumo");

  // ── 7. Os dados de quem viaja ────────────────────────────────────────
  // Valores de TESTE, numa instalacao de desenvolvimento. Nenhum dado real
  // de pessoa entra aqui: nome inventado, numero da gama de testes, e um
  // email em `.test`, que e um dominio reservado e nao chega a lado nenhum.
  // O BILHETE DESTA CARREIRA E NOMINAL: alem do nome pede documento e contacto
  // de emergencia. Numa carreira urbana bastava o nome, e por isso o botao de
  // pagar ficava travado aqui sem se perceber porque.
  await pagina.fill("#nome-0", "Marta Sitoe");
  await esperar(250);
  const tipoDoc = pagina.locator("[data-slot='select-trigger']").first();
  if (await tipoDoc.count()) {
    await tipoDoc.click();
    await esperar(350);
    await tirar(pagina, "documento", "o tipo de documento");
    await pagina.getByRole("option", { name: /Bilhete de Identidade|Identity card/i }).first().click();
    await esperar(300);
  }
  await pagina.fill("#doc-0", "110100234567A");
  await pagina.fill("#emg-nome", "Hélder Chaúque");
  await pagina.fill("#emg-tel", "847654321");
  await esperar(350);
  await tirar(pagina, "passageiro", "nome, documento e contacto de emergencia");

  // ── 8. O metodo de pagamento ─────────────────────────────────────────
  const mpesa = pagina.locator(".bzbk-method", { hasText: /M-Pesa/i }).first();
  if (await mpesa.count()) { await mpesa.scrollIntoViewIfNeeded(); await mpesa.click(); await esperar(250); }
  await pagina.fill("#ph", "841234567");
  await pagina.fill("#em", "passageiro.teste@exemplo.test");
  await esperar(400);
  await tirar(pagina, "pagamento", "M-Pesa, e o numero que recebe o PIN");

  // ── 9. Os termos, que libertam o botao ───────────────────────────────
  const termos = pagina.locator("input[type='checkbox']").first();
  if (await termos.count()) { await termos.scrollIntoViewIfNeeded(); await termos.check({ force: true }); await esperar(400); }
  await pagina.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await esperar(600);
  await tirar(pagina, "pronto-a-pagar", "termos aceites, o botao acende");

  // ── 10. O pedido de pagamento ────────────────────────────────────────
  // So com PAGAR=1. O backend de desenvolvimento nao tem credenciais do
  // M-Pesa (MPESA_API_KEY vazia), por isso isto responde "Falha ao iniciar
  // pagamento" — um fotograma de erro nao serve para o video. Com o provedor
  // em MOCK, passa a dar o bilhete emitido e vale a pena guardar.
  const pagar = pagina.getByRole("button", { name: /Pagar/i }).first();
  if (process.env.PAGAR === "1" && await pagar.count() && await pagar.isEnabled()) {
    await pagar.click();
    await esperar(2500);
    await tirar(pagina, "a-confirmar", "o passageiro confirma no telemovel");
    await esperar(6000);
    await tirar(pagina, "estado-final", "o que o sistema responde");
  }

  // ── 11. O bilhete em si ──────────────────────────────────────────────
  // O ecra final diz "bilhete emitido"; quem ve o video quer ver o bilhete.
  // Nao e um botao de descarga — e uma ligacao que abre o PDF noutro
  // separador. Le-se o `href` e vai-se buscar o ficheiro directamente.
  const lig = pagina.locator("a.bzbk-btn[href]").first();
  if (await lig.count()) {
    try {
      let url = await lig.getAttribute("href");
      if (url.startsWith("/")) url = BASE + url;
      url = url.replace("http://backend:8000", "http://localhost:8008");
      const resp = await ctx.request.get(url);
      if (!resp.ok()) throw new Error(`HTTP ${resp.status()}`);
      const pdf = join(PASTA, "bilhete.pdf");
      writeFileSync(pdf, await resp.body());
      n += 1;
      const base = join(PASTA, `${String(n).padStart(2, "0")}-bilhete`);
      execFileSync("pdftoppm", ["-png", "-r", "160", "-f", "1", "-l", "1", "-singlefile", pdf, base]);
      passos.push({ n, nome: "bilhete", nota: "o PDF com o QR" });
      console.log(`  ${String(n).padStart(2, "0")}  ${"bilhete".padEnd(26)} o PDF com o QR`);
    } catch (e) { console.log(`  --  bilhete                    nao saiu: ${e.message.split("\n")[0]}`); }
  } else { console.log("  --  bilhete                    nao ha ligacao para o PDF"); }

  console.log(`\n${n} imagens em ${PASTA}\n`);
  await browser.close();
  return passos;
}

main().catch((e) => { console.error("PAROU:", e.message); process.exit(1); });
