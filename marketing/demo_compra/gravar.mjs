/* Grava a compra como VIDEO, e nao como uma sequencia de fotografias.
 *
 * Tres coisas que as fotografias nao davam:
 *  - o rato. O cursor real do Playwright nao e gravado, por isso desenha-se um
 *    e move-se por interpolacao: quem ve o video segue o gesto, nao adivinha.
 *  - a pagina inteira. Uma fotografia do viewport corta o que esta abaixo da
 *    dobra; aqui rola-se devagar ate ao fim de cada ecra.
 *  - o tempo. A leitura precisa de pausas, e uma pausa e uma coisa que so um
 *    video tem.
 *
 * Correr:  node gravar.mjs [desktop|mobile]
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MODO = process.argv[2] === "mobile" ? "mobile" : "desktop";
const RAIZ = "/home/edircio-bachita/GitHub/BuzUp/marketing/demo_compra";
const SAIDA = join(RAIZ, `bruto-${MODO}`);
mkdirSync(SAIDA, { recursive: true });

const VISTA = MODO === "mobile" ? { width: 430, height: 932 } : { width: 1920, height: 1080 };
const BASE = "http://localhost:3008";

const marcas = [];
let t0 = 0;
const agora = () => Date.now() - t0;
const marcar = (texto) => { marcas.push({ t: agora() / 1000, texto }); console.log(`  ${(agora()/1000).toFixed(1).padStart(5)}s  ${texto}`); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* O cursor desenhado. Vai num `addInitScript` para sobreviver as navegacoes —
   posto so uma vez, desaparecia assim que a pagina mudava. */
const CURSOR = `
(() => {
  if (window.__cursor) return;
  window.__cursor = true;
  const por = () => {
    if (document.getElementById("rato")) return;
    const c = document.createElement("div");
    c.id = "rato";
    c.style.cssText = "position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transition:transform .05s linear;will-change:transform";
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))"><path d="M5 2l6.5 17 2.2-7.3L21 9.5z" fill="#fff" stroke="#0D3B66" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    const anel = document.createElement("div");
    anel.id = "rato-anel";
    anel.style.cssText = "position:fixed;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #2D8CF0;opacity:0;z-index:2147483646;pointer-events:none";
    document.body.appendChild(anel);
    addEventListener("mousemove", (e) => {
      c.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)";
      anel.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)";
    }, true);
    addEventListener("mousedown", () => {
      anel.animate([{ opacity: .9, scale: .4 }, { opacity: 0, scale: 1.4 }], { duration: 420, easing: "ease-out" });
    }, true);
  };
  if (document.body) por(); else addEventListener("DOMContentLoaded", por);
})();`;

async function main() {
  const browser = await chromium.launch({ args: ["--force-device-scale-factor=1"] });
  const ctx = await browser.newContext({
    viewport: VISTA,
    recordVideo: { dir: SAIDA, size: VISTA },
    locale: "pt-PT", timezoneId: "Africa/Maputo",
    isMobile: MODO === "mobile", hasTouch: MODO === "mobile",
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(CURSOR);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  // O `/media` do Django sai com o endereco interno do contentor.
  await p.route("http://backend:8000/**", (r) =>
    r.continue({ url: r.request().url().replace("http://backend:8000", "http://localhost:8008") }));

  let rx = VISTA.width / 2, ry = VISTA.height / 2;

  /** Leva o rato de onde esta para onde vai, em passos visiveis. */
  async function mover(x, y, passos = 26) {
    const dx = (x - rx) / passos, dy = (y - ry) / passos;
    for (let i = 1; i <= passos; i += 1) {
      await p.mouse.move(rx + dx * i, ry + dy * i);
      await esperar(11);
    }
    rx = x; ry = y;
  }

  /** Aponta e clica, com um instante de pausa antes — o olho precisa de o ver
   *  chegar antes de a pagina mudar. */
  async function clicar(alvo, { pausa = 380 } = {}) {
    const el = typeof alvo === "string" ? p.locator(alvo).first() : alvo;
    await el.scrollIntoViewIfNeeded();
    await esperar(160);
    const c = await el.boundingBox();
    if (!c) throw new Error("sem caixa para clicar");
    await mover(Math.round(c.x + c.width / 2), Math.round(c.y + c.height / 2));
    await esperar(pausa);
    await el.click();
  }

  /** Rola ate ao fim da pagina e volta ao topo, devagar, para nada ficar por
   *  ver. `window.scrollTo` com `smooth` e o proprio browser a animar. */
  async function percorrer(pausa = 900) {
    const alturas = await p.evaluate(() => [document.body.scrollHeight, innerHeight]);
    if (alturas[0] <= alturas[1] + 40) { await esperar(pausa); return; }
    const passos = Math.ceil((alturas[0] - alturas[1]) / (alturas[1] * 0.75));
    for (let i = 1; i <= passos; i += 1) {
      await p.evaluate((y) => scrollTo({ top: y, behavior: "smooth" }), i * alturas[1] * 0.75);
      await esperar(pausa);
    }
    await esperar(400);
    await p.evaluate(() => scrollTo({ top: 0, behavior: "smooth" }));
    await esperar(900);
  }

  async function escrever(sel, texto) {
    await clicar(sel);
    await p.type(sel, texto, { delay: 110 });
    await esperar(420);
  }

  t0 = Date.now();
  console.log(`\nA GRAVAR — ${MODO} ${VISTA.width}x${VISTA.height}\n`);

  // ── 1. A pagina da compra ───────────────────────────────────────────
  await p.goto(`${BASE}/comprar`, { waitUntil: "networkidle" });
  await esperar(1400);
  marcar("Comprar um bilhete comeca por dizer para onde se vai.");
  await percorrer(800);

  // ── 2. Origem ───────────────────────────────────────────────────────
  marcar("Escreve-se a paragem de partida, e a lista filtra enquanto se escreve.");
  await escrever("#o", "Maputo");
  await p.waitForSelector(".bzbk-combo-opt");
  await esperar(500);
  await clicar(p.locator(".bzbk-combo-opt", { hasText: /^Maputo — Junta/ }).first());
  await esperar(500);

  // ── 3. Destino ──────────────────────────────────────────────────────
  marcar("E o destino.");
  await escrever("#d", "Inhambane");
  await p.waitForSelector(".bzbk-combo-opt");
  await esperar(500);
  await clicar(p.locator(".bzbk-combo-opt", { hasText: /^Inhambane/ }).first());
  await esperar(500);

  // ── 4. Data ─────────────────────────────────────────────────────────
  marcar("A data. So os dias com partida ficam activos.");
  await clicar(".campo-data-botao");
  await p.waitForSelector("[role='dialog'] .rdp-day_button");
  await esperar(900);
  const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
  await clicar(p.locator("[role='dialog'] button.rdp-day_button:not([disabled])")
    .filter({ hasText: new RegExp(`^${amanha.getDate()}$`) }).first());
  await esperar(700);

  // ── 5. Procurar ─────────────────────────────────────────────────────
  marcar("Tres campos, e nada mais.");
  await clicar(p.getByRole("button", { name: /Procurar partidas/i }));
  await p.waitForSelector(".bzbk-trip");
  await esperar(1200);
  marcar("As partidas reais do dia, com os lugares que restam e o preco.");
  await percorrer(1000);

  // ── 6. Escolher a partida ───────────────────────────────────────────
  await clicar(p.locator(".bzbk-trip").first());
  await p.waitForSelector(".bzbk-legend");
  await esperar(1200);
  marcar("A planta do autocarro. O cinzento ja esta ocupado.");
  await percorrer(1000);

  // ── 7. Escolher o lugar ─────────────────────────────────────────────
  const livre = p.locator("button:not([disabled])").filter({ hasText: /^\d+[A-E]$/ }).first();
  await clicar(livre);
  await esperar(900);
  marcar("Escolhido o lugar, o botao acende.");
  await clicar(p.getByRole("button", { name: /Continuar/i }));
  await p.waitForURL(/\/checkout/);
  await esperar(1500);

  // ── 8. Quem viaja ───────────────────────────────────────────────────
  marcar("Nesta carreira o bilhete e nominal: pede nome e documento.");
  await percorrer(1000);
  await escrever("#nome-0", "Marta Sitoe");
  const tipoDoc = p.locator("[data-slot='select-trigger']").first();
  if (await tipoDoc.count()) {
    await clicar(tipoDoc);
    await esperar(800);
    await clicar(p.getByRole("option", { name: /Bilhete de Identidade/i }).first());
    await esperar(600);
  }
  await escrever("#doc-0", "110100234567A");
  await escrever("#emg-nome", "Hélder Chaúque");
  await escrever("#emg-tel", "847654321");
  await esperar(600);

  // ── 9. Pagamento ────────────────────────────────────────────────────
  marcar("M-Pesa ou e-Mola. O PIN chega ao numero indicado.");
  const mpesa = p.locator(".bzbk-method", { hasText: /M-Pesa/i }).first();
  await clicar(mpesa);
  await esperar(500);
  await escrever("#ph", "841234567");
  const termos = p.locator("input[type='checkbox']").first();
  if (await termos.count()) {
    await termos.scrollIntoViewIfNeeded();
    const c = await termos.boundingBox();
    if (c) { await mover(Math.round(c.x + c.width / 2), Math.round(c.y + c.height / 2)); await esperar(320); }
    await termos.check({ force: true });
  }
  await esperar(800);
  marcar("Aceita os termos, e paga.");
  await percorrer(900);

  // ── 10. Pagar ───────────────────────────────────────────────────────
  const pagar = p.getByRole("button", { name: /Pagar/i }).first();
  await clicar(pagar);
  await esperar(2500);
  marcar("O pagamento confirma-se no telemovel.");
  await p.waitForSelector(".bzbk-done", { timeout: 30000 });
  await esperar(1800);
  marcar("Bilhete emitido. O QR vai no telemovel, e apresenta-se ao embarcar.");
  await percorrer(1100);
  await esperar(1500);

  const duracao = agora() / 1000;
  await ctx.close();
  await browser.close();
  writeFileSync(join(SAIDA, "marcas.json"), JSON.stringify({ modo: MODO, duracao, marcas }, null, 2));
  console.log(`\n${duracao.toFixed(1)}s gravados em ${SAIDA}\n`);
}

main().catch((e) => { console.error("PAROU:", e.message); process.exit(1); });
