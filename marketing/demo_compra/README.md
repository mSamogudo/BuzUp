# Compra de bilhete — sequência para vídeo

Trinta e dois fotogramas do sistema **a correr**, não maquetas: `/comprar` e `/checkout`
do frontend contra o backend com os dados de arranque. Capturados com
`captura.mjs` (Playwright + Chromium), a 2× para aguentarem escala num vídeo.

| | Janela | Ficheiro |
|---|---|---|
| `web/` | 1440 × 900 (imagens 2880 × 1800) | portal web no computador |
| `mobile/` | 390 × 844 (imagens 780 × 1688) | o mesmo sistema num telemóvel |

`contacto-web.png` e `contacto-mobile.png` mostram as dez de cada lote numa
imagem só, para escolher o alinhamento sem abrir ficheiro a ficheiro.

## A sequência, e o que dizer em cada uma

| # | Fotograma | O que se vê | Legenda sugerida |
|---|---|---|---|
| 01 | `pesquisa-vazia` | o formulário limpo, com os cinco passos no topo | "A compra começa com uma pergunta: para onde vai?" |
| 02 | `origem-lista` | escreve "Baixa", a lista filtra | "Escreve a paragem. O sistema procura enquanto escreve." |
| 03 | `destino-lista` | escreve "Aeroporto" | "E o destino." |
| 04 | `calendario` | o calendário aberto, dias passados apagados | "A data. Só os dias com partida ficam activos." |
| 05 | `pesquisa-preenchida` | percurso e data postos, botão aceso | "Três campos, e nada mais." |
| 06 | `partidas` | a partida do dia, viatura, lugares livres, preço | "As partidas reais do dia, com lugares e preço." |
| 07 | `lugares` | a planta 2+2, com o resumo da viagem por cima | "A planta do autocarro, banco a banco." |
| 08 | `lugar-escolhido` | o lugar fica azul e o botão acende | "Escolhe onde quer ir sentado." |
| 09 | `checkout` | quem viaja, pagamento e resumo lado a lado | "Tudo numa página: quem viaja, como paga, quanto custa." |
| 10 | `documento` | a lista de tipos de documento | "O bilhete é nominal." |
| 11 | `passageiro` | nome, documento e contacto de emergência | "Numa interprovincial o documento é conferido." |
| 12 | `pagamento` | M-Pesa escolhido, número e email | "M-Pesa ou e-Mola. O PIN chega ao número indicado." |
| 13 | `pronto-a-pagar` | termos aceites, "Pagar 12,00 MZN" aceso | "Aceita os termos, e paga." |
| 14 | `a-confirmar` | o pedido em curso | "O PIN chega ao telemóvel." |
| 15 | `estado-final` | "Bilhete emitido", referência e total pago | "Pago. O bilhete fica no telemóvel." |
| 16 | `bilhete` | o PDF: nome, percurso, validade e QR | "É este o QR que se mostra ao embarcar." |

## Gravar o vídeo (com o rato, e sem cortes)

O `gravar.mjs` grava a compra como **vídeo**, não como fotografias. Três coisas
que as fotografias não davam:

- **O rato.** O cursor real do Playwright não é gravado; desenha-se um e
  move-se por interpolação, para quem vê seguir o gesto em vez de o adivinhar.
  O clique deixa um anel.
- **A página inteira.** Uma fotografia do viewport corta o que está abaixo da
  dobra; aqui rola-se devagar até ao fim de cada ecrã e volta-se ao topo.
- **O tempo.** A leitura precisa de pausas, e uma pausa é uma coisa que só um
  vídeo tem.

```bash
cd marketing/demo_compra && node gravar.mjs desktop && node gravar.mjs mobile
```

O Playwright escreve `.webm` em `bruto-desktop/` e `bruto-mobile/`, com um
`marcas.json` ao lado que diz a que segundo começa cada passo. Depois:

```bash
cd marketing/demo_compra && ffmpeg -i bruto-desktop/*.webm -vf "fps=30,format=yuv420p" -c:v libx264 -preset slow -crf 17 -movflags +faststart compra-web.mp4 -y
```

```bash
cd marketing/demo_compra && ffmpeg -i bruto-mobile/*.webm -vf "fps=30,scale=1080:-2:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 17 -movflags +faststart compra-mobile.mp4 -y
```

O `crf 17` é praticamente sem perdas para texto; `23` corta o ficheiro a um
terço se precisar de o enviar por onde o tamanho conte.

## A narração

O `narracao.mjs` gera o guião e as legendas. **As janelas não são as marcas da
gravação** — essas caem no início de cada acção e servem para saber onde o
vídeo está, não para medir fala. Amarrar a narração a elas dava seis falas de
catorze a atropelar-se, incluindo uma de dez palavras numa janela de oito
décimos. As janelas do guião são escolhidas sobre o vídeo: juntam-se as acções
curtas, parte-se em duas a longa do formulário, e deixam-se quatro décimos de
silêncio entre falas. Orçamento: 2,3 palavras por segundo.

```bash
cd marketing/demo_compra && node narracao.mjs
```

Sai `guiao-desktop.md` e `guiao-mobile.md` (para ler), mais os `.srt`. O vídeo
leva 2s de cauda congelada no fim, porque a última fala não cabia nos 2,6s que
sobravam.

O **vídeo-guia** tem as falas escritas por cima, no momento em que entram —
grava-se a vê-lo:

```bash
cd marketing/demo_compra && ffmpeg -i compra-web.mp4 -vf "tpad=stop_mode=clone:stop_duration=2,subtitles=narracao-desktop.srt:force_style='FontName=DejaVu Sans,FontSize=10,PrimaryColour=&H00FFFFFF,OutlineColour=&H00663B0D,BackColour=&HB0663B0D,BorderStyle=3,Outline=2,Shadow=0,MarginV=28,Alignment=2',format=yuv420p" -c:v libx264 -preset medium -crf 20 guia-desktop.mp4 -y
```

O `FontSize` da ASS escala pela resolução base do libass (384 de largura), não
pela do vídeo: a 20 sai cinco vezes maior do que se espera, e tapa meio ecrã.

## Montar o vídeo a partir dos fotogramas (alternativa)

Cada fotograma 2,5 s. **O último não tem a forma dos outros**: é o bilhete em
PDF, 2458×3684 em retrato, contra os 2880×1800 em paisagem do resto. Com um
`scale=1920:-2` o ffmpeg reconfigura o filtro a meio e entrega esse fotograma
esmagado — o logótipo e o texto esticam-se ao dobro da largura. Por isso o
`force_original_aspect_ratio=decrease` e o `pad`: cada fotograma entra inteiro
numa tela fixa, e o que sobra fica no navy da marca.

```bash
cd marketing/demo_compra && ffmpeg -framerate 1/2.5 -pattern_type glob -i 'web/*.png' -vf "scale=1920:1200:force_original_aspect_ratio=decrease,pad=1920:1200:(ow-iw)/2:(oh-ih)/2:color=0x0D3B66,format=yuv420p" -r 30 compra-web.mp4 -y
```

Para o telemóvel, em vertical 1080×1920:

```bash
cd marketing/demo_compra && ffmpeg -framerate 1/2.5 -pattern_type glob -i 'mobile/*.png' -vf "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x0D3B66,format=yuv420p" -r 30 compra-mobile.mp4 -y
```

## O ambiente de desenvolvimento, como ficou

Três mudanças para estas imagens saírem com a marca certa e a compra completa.
As duas primeiras são de ambiente; a terceira é código.

| O quê | Onde | Repor |
|---|---|---|
| Registo de marca → BusUp, com logótipo | base de dados de desenvolvimento | `docker exec -i buzup_backend_dev python manage.py loaddata /dev/stdin < .reposicao/marca-tpmtur.json` |
| `PAYMENT_GATEWAY_PROVIDER=MOCK` | `backend/.env` | `cp .reposicao/backend.env.antes ../../backend/.env` e recriar o contentor |
| A arte do bilhete segue a marca | `backend/apps/guest_checkouts/ticket_pdf.py` | `git checkout -- backend/apps/guest_checkouts/ticket_pdf.py` |
| Carreira IP1 Maputo–Inhambane, com planta de lugares | base de dados de desenvolvimento | ver `semear-carreira.py` |

O `.env` e a marca são locais — não entram no histórico. A terceira é uma
alteração a sério, e está por commitar: veja-a antes de decidir.

## A carreira com lugar marcado

As sete rotas dos dados de arranque são todas `urban`, e `urban` não marca
lugar — o passo "Lugares" aparecia na barra de progresso e nunca abria, porque
é o `service_type` da rota que manda (`Route.requires_seat_selection`).

O `semear-carreira.py` cria a **IP1 Maputo – Inhambane**, interprovincial, com
cinco paragens, uma viatura 2+2 de 53 lugares (doze filas de quatro mais a fila
corrida de cinco ao fundo, como no desenho), tarifa fixa de 1250 MZN e duas
partidas por dia durante duas semanas. É idempotente. Correr assim:

```bash
docker cp marketing/demo_compra/semear-carreira.py buzup_backend_dev:/app/semear.py && docker exec buzup_backend_dev python manage.py shell -c "exec(open('/app/semear.py').read())"
```

Nesta carreira o bilhete é nominal: além do nome pede tipo de documento, número
e contacto de emergência — é isso que os fotogramas 10 e 11 mostram.

## Base semeada para verificar a compra

O `semear-verificacao.py` põe a base em todos os estados que as duas páginas
conseguem mostrar, para não se depender de sorte. É idempotente.

```bash
docker cp marketing/demo_compra/semear-verificacao.py buzup_backend_dev:/app/sv.py && docker exec buzup_backend_dev python manage.py shell -c "exec(open('/app/sv.py').read())"
```

Onde ver cada estado, em <http://localhost:3008/comprar>:

| Para ver | Percurso | Data |
|---|---|---|
| Lotação farta, pouca e esgotada na mesma lista | Maputo — Junta → Inhambane | **amanhã** |
| O aviso de dia todo esgotado | Maputo — Junta → Inhambane | **depois de amanhã** |
| Planta meio ocupada (22 de 53 bancos) | idem, partida das **17:45** de amanhã | |
| Planta vazia | idem, partida das **06:30** | |
| Ida e volta | Maputo — Junta ⇄ Inhambane, regresso às 07:00 ou 15:00 | amanhã |
| Bilhete nominal (documento + contacto de emergência) | qualquer IP1 ou IN1 | |
| Checkout simples, só o nome | Baixa → Aeroporto (L5), seis partidas | amanhã |
| Internacional | Maputo — Junta → Nelspruit (IN1) | próximos 3 dias |

As reservas que enchem os lugares ficam marcadas com `buyer_name =
"SEMENTE-VERIFICACAO"`. Para as tirar sem mexer no que for comprado à mão
durante a verificação, o fim do script imprime o comando.

## O que ainda falta

**Não há escolha de lugar.** Repare que "Lugares" aparece na barra de progresso
mas nunca se abre: todas as viagens dos dados de arranque são `urban` com
`seat_selection` desligado. Para mostrar a planta é preciso semear uma viagem
interurbana com lugares marcados.

**A app nativa não está neste repositório.** O lote `mobile/` é este mesmo
sistema num ecrã de telemóvel, não a aplicação Android. Os ecrãs da app do
passageiro existem só como desenho, em `Apps BusUp.dc.html`.

**O logótipo da marca vem com o endereço interno do contentor.** O Django
constrói `http://backend:8000/media/...` porque o proxy do Vite põe
`changeOrigin: true` e reescreve o `Host`. No browser isso não resolve e o
logótipo entra partido — a captura reencaminha, mas quem abrir o site à mão
vê-o partido. A correcção é no `frontend/vite.config.ts`.
