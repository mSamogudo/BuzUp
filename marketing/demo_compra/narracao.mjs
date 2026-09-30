/* O guiao da narracao: as falas, os tempos, e as legendas para gravar a ver.
 *
 * AS JANELAS NAO SAO AS MARCAS DA GRAVACAO. As marcas caem no INICIO de cada
 * accao — servem para saber onde o video esta, nao para medir fala. Amarrar a
 * narracao a elas dava seis falas de catorze a atropelar-se, incluindo uma de
 * dez palavras numa janela de oito decimos.
 *
 * Aqui as janelas sao escolhidas a ouvido sobre o video: juntam-se as accoes
 * curtas, parte-se a longa do formulario em duas, e deixa-se quatro decimos de
 * silencio entre falas. O orcamento e de 2,3 palavras por segundo, que e um
 * ritmo calmo em portugues.
 *
 * O video ganha 2s de cauda no fim (um fotograma congelado), porque a ultima
 * fala nao cabia nos 2,6s que sobravam.
 */
import { readFileSync, writeFileSync } from "node:fs";

const RITMO = 2.3;
const CAUDA = 2;

/** [inicio, fim, fala] — os tempos em segundos do video ja gravado. */
const GUIOES = {
  desktop: [
    [ 2.5,  7.5, "Comprar um bilhete começa por dizer para onde se vai."],
    [ 7.9, 12.2, "A lista filtra enquanto se escreve."],
    [12.6, 16.3, "A data. Só os dias com partida."],
    [16.7, 19.0, "Três campos."],
    [19.2, 22.3, "As partidas do dia, com preço."],
    [22.7, 27.5, "A planta. O cinzento já está ocupado."],
    [27.9, 30.1, "O botão acende."],
    [30.5, 40.0, "Nesta carreira o bilhete é nominal: pede o nome e o documento de quem viaja."],
    [40.5, 50.0, "E um contacto de emergência, que vai impresso no bilhete."],
    [50.5, 56.3, "Paga-se por carteira móvel. O PIN chega ao número indicado."],
    [56.7, 62.9, "Aceita os termos, e paga."],
    [63.3, 65.5, "Confirma no telemóvel."],
    [65.9, 70.0, "Bilhete emitido, com o QR para o embarque."],
  ],
  mobile: [
    [ 2.5,  8.7, "No telemóvel é o mesmo sistema, e o mesmo caminho."],
    [ 9.1, 13.2, "Origem e destino, com a lista a filtrar."],
    [13.6, 17.0, "A data. Só os dias com partida."],
    [17.4, 19.5, "Três campos."],
    [19.7, 24.5, "As partidas do dia, com os lugares que restam."],
    [24.9, 29.5, "A planta. O cinzento já está ocupado."],
    [29.9, 32.0, "O botão acende."],
    [32.4, 43.0, "Nesta carreira o bilhete é nominal: pede o nome e o documento de quem viaja."],
    [43.5, 52.9, "E um contacto de emergência, que vai impresso no bilhete."],
    [53.3, 58.6, "Paga-se por carteira móvel. O PIN chega ao número indicado."],
    [59.0, 66.5, "Aceita os termos, e paga."],
    [66.9, 69.6, "Confirma no telemóvel."],
    [70.0, 74.0, "Bilhete emitido, com o QR para o embarque."],
  ],
};

const hhmmss = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${r.toFixed(3).padStart(6,"0")}`.replace(".", ",");
};

for (const [modo, guiao] of Object.entries(GUIOES)) {
  const d = JSON.parse(readFileSync(`bruto-${modo}/marcas.json`, "utf8"));
  const total = d.duracao + CAUDA;

  const linhas = guiao.map(([ini, fim, fala]) => {
    const palavras = fala.split(/\s+/).length;
    const precisa = palavras / RITMO;
    return { ini, fim, fala, palavras, precisa, janela: fim - ini, apertado: precisa > (fim - ini) - 0.2 };
  });

  writeFileSync(`narracao-${modo}.srt`, linhas.map((l, i) =>
    `${i + 1}\n${hhmmss(l.ini)} --> ${hhmmss(Math.min(l.fim, total))}\n${l.fala}\n`).join("\n"));

  const tabela = linhas.map((l, i) => {
    const mm = String(Math.floor(l.ini / 60)).padStart(2, "0");
    const ss = (l.ini % 60).toFixed(1).padStart(4, "0");
    return `| ${String(i + 1).padStart(2)} | ${mm}:${ss} | ${l.janela.toFixed(1)}s | ${l.precisa.toFixed(1)}s | ${l.fala} |`;
  }).join("\n");

  writeFileSync(`guiao-${modo}.md`, `# Guião da narração — ${modo}

Vídeo com ${total.toFixed(1)}s (a gravação tem ${d.duracao.toFixed(1)}s e leva 2s de
cauda congelada no fim, para a última fala caber).

Grave **uma fala por ficheiro**, na ordem: \`01\`, \`02\`, … \`${linhas.length}\`. É muito
mais fácil do que uma gravação corrida — se errar numa, repete só essa, e eu
ponho cada uma no seu segundo exacto. O formato não importa (m4a, wav, mp3).

| # | Entra a | Janela | Leva | A dizer |
|---|---|---|---|---|
${tabela}

**Leva** é o tempo que a fala ocupa a 2,3 palavras por segundo — um ritmo
calmo. Todas cabem com folga; não precisa de correr.

## Como gravar

- Sala pequena com coisas moles à volta: cortinas, sofá, roupa. Casas de banho
  e cozinhas ecoam, e o eco não se tira depois.
- Telemóvel a um palmo e meio da boca e ligeiramente de lado — de frente, os
  "p" e os "b" estouram.
- Desligue o ar condicionado e a ventoinha antes de começar. O ruído de fundo
  constante é o que mais se nota no resultado.
- Uma respiração antes de cada fala, e um segundo de silêncio no fim. Eu corto.
- Se tropeçar, não pare a gravação: diga a frase outra vez. Eu fico com a boa.

## Quando tiver

Ponha os ficheiros numa pasta e diga-me onde. Eu alinho cada fala ao seu
segundo, normalizo o volume, e devolvo o vídeo com som.
`);
  const ap = linhas.filter((l) => l.apertado);
  console.log(`${modo}: ${linhas.length} falas, ${ap.length} apertadas` + (ap.length ? " → " + ap.map(l=>l.fala.slice(0,28)).join(" | ") : ""));
}
