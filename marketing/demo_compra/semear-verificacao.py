"""Poe a base de desenvolvimento em TODOS os estados que a compra e o checkout
conseguem mostrar, para se poder verificar cada um sem esperar por sorte.

Os dados de arranque davam uma partida por rota urbana e nenhuma com planta de
lugares: a lista tinha uma linha so, a planta nunca abria, e os estados de
"poucos lugares", "esgotado" e "tudo esgotado" nao apareciam nunca.

O que fica semeado, e onde se ve:

  IP1  Maputo – Inhambane   interprovincial, bilhete nominal, planta 2+2 (53)
       - AMANHA: quatro partidas, uma com muitos lugares, uma com 4 (ambar),
         uma esgotada (vermelho) e uma com a planta meio ocupada
       - DEPOIS DE AMANHA: TODAS esgotadas -> o aviso de dia cheio
       - regresso no mesmo dia -> permite comprar ida e volta
  IN1  Maputo – Nelspruit   internacional, documento conferido na fronteira
  L5   Baixa – Aeroporto    urbana, sem planta: o checkout so pede o nome
       - seis partidas ao longo do dia, para a lista ter varias linhas

Idempotente: correr duas vezes nao duplica nada. Para limpar, ver o fim.
"""
from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from apps.fares.models import FareProduct, FareRule
from apps.guest_checkouts.models import GuestCheckout
from apps.routes.models import Route, RouteStop, Stop
from apps.trips.models import Trip, Vehicle

AGORA = timezone.localtime()
MEIA_NOITE = AGORA.replace(hour=0, minute=0, second=0, microsecond=0)
AMANHA = MEIA_NOITE + timedelta(days=1)
DEPOIS = MEIA_NOITE + timedelta(days=2)
PRODUTO = FareProduct.objects.filter(name__icontains="simples").first() or FareProduct.objects.first()

# Marca as reservas que este script cria, para as poder apagar depois sem
# tocar em nada que tenha sido comprado a mao durante a verificacao.
MARCA = "SEMENTE-VERIFICACAO"


def paragem(codigo, nome, lat, lon):
    s, _ = Stop.objects.get_or_create(code=codigo, defaults={"name": nome, "latitude": lat, "longitude": lon})
    return s


def rota(codigo, nome, tipo, paragens):
    r, nova = Route.objects.get_or_create(code=codigo, defaults={"name": nome, "service_type": tipo})
    if r.service_type != tipo:
        r.service_type = tipo
        r.save(update_fields=["service_type"])
    for i, s in enumerate(paragens):
        RouteStop.objects.get_or_create(
            route=r, stop=s, direction="outbound",
            defaults={"sequence": i + 1, "distance_from_start_km": i * 110},
        )
    # O regresso e a mesma sequencia ao contrario: sem ele, "ida e volta" nao
    # encontra nada para a volta e o passo fica vazio.
    for i, s in enumerate(reversed(paragens)):
        RouteStop.objects.get_or_create(
            route=r, stop=s, direction="inbound",
            defaults={"sequence": i + 1, "distance_from_start_km": i * 110},
        )
    print(f"{'criada ' if nova else'existia'} rota {r.code} — {r.name} ({r.service_type}), lugar marcado: {r.requires_seat_selection}")
    return r


def viatura(matricula, lugares, disposicao="2+2", fila_fundo=0):
    v, nova = Vehicle.objects.get_or_create(
        registration=matricula,
        defaults={"make": "Marcopolo", "model_name": "Paradiso",
                  "seated_capacity": lugares, "standing_capacity": 0,
                  "seat_layout": disposicao, "last_row_seats": fila_fundo},
    )
    if (v.seated_capacity, v.seat_layout, v.last_row_seats) != (lugares, disposicao, fila_fundo):
        v.seated_capacity, v.seat_layout, v.last_row_seats = lugares, disposicao, fila_fundo
        v.save(update_fields=["seated_capacity", "seat_layout", "last_row_seats"])
    print(f"{'criada ' if nova else'ajustada'} viatura {v.registration}: {lugares} lugares {disposicao}, fila do fundo {fila_fundo}")
    return v


def tarifa(r, valor):
    t, nova = FareRule.objects.get_or_create(
        route=r, fare_product=PRODUTO, passenger_class="standard", calculation_method="fixed",
        defaults={"fixed_amount": Decimal(valor), "priority": 10},
    )
    if t.fixed_amount != Decimal(valor):
        t.fixed_amount = Decimal(valor)
        t.save(update_fields=["fixed_amount"])
    print(f"{'criada ' if nova else'ajustada'} tarifa {r.code}: {t.fixed_amount} MZN")


def partida(r, v, quando, sentido="outbound", horas=6):
    t, _ = Trip.objects.get_or_create(
        route=r, vehicle=v, planned_departure_at=quando,
        defaults={"direction": sentido, "planned_arrival_at": quando + timedelta(hours=horas),
                  "status": "scheduled"},
    )
    return t


def ocupar(t, quantos, lugares=None):
    """Enche `quantos` lugares da partida com uma reserva paga.

    E assim que a lotacao se conta: `seats_taken` soma o `quantity` das
    reservas que bloqueiam, e a planta le o `seat` de cada passageiro. Sem
    reservas, toda a partida aparece vazia por mais que se mexa na viatura.
    """
    ref = f"{MARCA}-{t.id}"
    # Reescreve-se sempre. Sair mais cedo porque "ja existe" foi o que deixou
    # uma partida esgotada quando este script a queria meio ocupada.
    #
    # `delete()` neste modelo e SUAVE — marca `deleted_at` e a linha fica la.
    # Como a `reference` e unica, o insert seguinte batia na restricao. Tem de
    # ser apagado a serio, e pelo gestor que ve as linhas ja marcadas.
    for antigo in GuestCheckout.all_objects.filter(reference=ref):
        antigo.hard_delete()
    if quantos <= 0:
        return
    pessoas = [{"name": f"Lugar ocupado {i+1}", "seat": (lugares[i] if lugares and i < len(lugares) else None)}
               for i in range(quantos)]
    GuestCheckout.objects.create(
        reference=ref, payer_phone="840000000", buyer_name=MARCA,
        passengers=pessoas, route_code=t.route.code, route_name=t.route.name,
        quantity=quantos, unit_amount=Decimal("0.00"), total_amount=Decimal("0.00"),
        status=GuestCheckout.Status.PAID, trip=t,
    )


print("\n── Paragens ──────────────────────────────────────────────────────")
junta = paragem("ST-MAPUTO-JUNTA", "Maputo — Junta", -25.8920, 32.5730)
macia = paragem("ST-MACIA", "Macia", -25.0270, 33.0980)
xaixai = paragem("ST-XAI-XAI", "Xai-Xai", -25.0519, 33.6442)
maxixe = paragem("ST-MAXIXE", "Maxixe", -23.8597, 35.3472)
inhambane = paragem("ST-INHAMBANE", "Inhambane", -23.8650, 35.3833)
ressano = paragem("ST-RESSANO-GARCIA", "Ressano Garcia", -25.4419, 31.9906)
nelspruit = paragem("ST-NELSPRUIT", "Nelspruit", -25.4753, 30.9694)
print(f"paragens na base: {Stop.objects.count()}")

print("\n── IP1 · interprovincial, com planta ─────────────────────────────")
ip1 = rota("IP1", "Maputo – Inhambane", "interprovincial", [junta, macia, xaixai, maxixe, inhambane])
bus53 = viatura("AIP-53-MP", 53, "2+2", 5)
bus41 = viatura("AIP-41-MP", 41, "2+2", 5)
tarifa(ip1, "1250.00")

def tirar_duplicados(r):
    """Duas partidas a mesma hora na mesma rota aparecem como duas linhas
    iguais na lista, e quem esta a verificar apanha isso como defeito. O
    semeador anterior punha partidas diarias as 06:30 e 13:00; este quer as
    suas horas. Fica uma por hora — a mais antiga —, e so se removem as que
    nao tem reserva de ninguem alem deste script.
    """
    vistos, fora = {}, []
    for t in Trip.objects.filter(route=r, planned_departure_at__gt=AGORA).order_by("planned_departure_at", "id"):
        chave = (t.direction, t.planned_departure_at)
        if chave not in vistos:
            vistos[chave] = t
            continue
        alheias = GuestCheckout.all_objects.filter(trip=t).exclude(buyer_name=MARCA).exists()
        if alheias:
            continue
        fora.append(t)
    if fora:
        for antigo in GuestCheckout.all_objects.filter(trip__in=fora, buyer_name=MARCA):
            antigo.hard_delete()
        n = len(fora)
        Trip.objects.filter(pk__in=[t.pk for t in fora]).delete()
        print(f"removidas {n} partidas duplicadas de {r.code}")


def do_dia(r, dia, sentido="outbound"):
    """As partidas de uma rota num dia, seja quem for que as criou.

    O semeador anterior ja tinha posto partidas diarias na IP1, e a primeira
    versao disto criou as suas por cima: o dia que devia estar todo esgotado
    ficou com duas partidas livres do outro script. Trabalhar sobre o que ESTA
    la e a unica forma de o estado prometido ser o estado real.
    """
    fim = dia + timedelta(days=1)
    return list(Trip.objects.filter(
        route=r, direction=sentido,
        planned_departure_at__gte=dia, planned_departure_at__lt=fim,
    ).order_by("planned_departure_at"))


def lotacao(t):
    return (t.vehicle.seated_capacity or 0) if t.vehicle else 0


tirar_duplicados(ip1)

# AMANHA: quatro partidas, uma por estado. Se ja existirem, usam-se essas.
for hora, minuto in ((6, 30), (9, 0), (13, 0), (17, 45)):
    alvo = AMANHA + timedelta(hours=hora, minutes=minuto)
    if not Trip.objects.filter(route=ip1, direction="outbound", planned_departure_at=alvo).exists():
        partida(ip1, bus41 if hora in (9, 13) else bus53, alvo)

amanha = do_dia(ip1, AMANHA)
if len(amanha) >= 4:
    poucos, esgotada, meia = amanha[1], amanha[2], amanha[3]
    ocupar(poucos, max(lotacao(poucos) - 4, 0))     # deixa 4 livres -> "So 4 lugares"
    ocupar(esgotada, lotacao(esgotada))             # 0 livres -> "Esgotado"
    ocupar(meia, 22, lugares=[                      # planta meio ocupada
        "1A","1B","2C","3B","4A","4C","5D","6B","7A","7D",
        "8C","9A","9B","10D","11B","12A","12C","13A","13B","13C","2A","5B"])
    horas = " · ".join(f"{timezone.localtime(t.planned_departure_at):%H:%M}" for t in amanha[:4])
    print(f"amanha ({AMANHA:%d/%m}): {len(amanha)} partidas ({horas}) — a 2a com 4 livres, a 3a esgotada, a 4a meio ocupada")

# DEPOIS DE AMANHA: TODAS esgotadas, para o aviso de dia cheio. Inclui as que
# o semeador anterior deixou la.
for h in (6, 11, 16):
    alvo = DEPOIS + timedelta(hours=h)
    if not Trip.objects.filter(route=ip1, direction="outbound", planned_departure_at=alvo).exists():
        partida(ip1, bus41, alvo)
depois = do_dia(ip1, DEPOIS)
for t in depois:
    ocupar(t, lotacao(t))
print(f"depois ({DEPOIS:%d/%m}): {len(depois)} partidas, TODAS esgotadas -> aviso de dia cheio")

# Regresso no mesmo dia, para a ida e volta ter o que mostrar.
for h in (7, 15):
    partida(ip1, bus53, AMANHA + timedelta(hours=h), sentido="inbound")
print(f"regresso: 07:00 e 15:00 de {AMANHA:%d/%m}")

print("\n── IN1 · internacional ───────────────────────────────────────────")
in1 = rota("IN1", "Maputo – Nelspruit", "international", [junta, ressano, nelspruit])
bus33 = viatura("AIN-33-MP", 33, "2+2", 5)
tarifa(in1, "2400.00")
for d in (1, 2, 3):
    partida(in1, bus33, MEIA_NOITE + timedelta(days=d, hours=5, minutes=30), horas=8)
print("tres partidas matinais nos proximos tres dias")

print("\n── L5 · urbana, sem planta ───────────────────────────────────────")
l5 = Route.objects.filter(code="L5").first()
if l5:
    bus45 = Vehicle.objects.filter(registration="AAB-14-MP").first() or viatura("AAB-14-MP", 45)
    for h in (6, 8, 10, 13, 16, 19):
        partida(l5, bus45, AMANHA + timedelta(hours=h), horas=1)
    print(f"seis partidas em {AMANHA:%d/%m}, das 06:00 as 19:00 — o checkout desta so pede o nome")

print("\n── Conferencia ───────────────────────────────────────────────────")
from apps.guest_checkouts.capacity import sale_state, seats_available
from apps.guest_checkouts.seatmap import seat_map
for t in Trip.objects.filter(route__in=[ip1, in1], planned_departure_at__gt=AGORA).order_by("planned_departure_at")[:12]:
    livres = seats_available(t)
    pode, motivo = sale_state(t)
    m = seat_map(t)
    print(f"  {t.route.code} {timezone.localtime(t.planned_departure_at):%d/%m %H:%M} {t.direction:9} "
          f"livres={str(livres):4} vende={str(pode):5} planta={str(m['has_seat_map']):5} {motivo}")

print(f"""
Para limpar as reservas que este script criou (e so essas):
  for g in GuestCheckout.all_objects.filter(buyer_name="{MARCA}"): g.hard_delete()
""")
