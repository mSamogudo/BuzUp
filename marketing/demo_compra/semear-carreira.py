"""Semeia uma carreira INTERPROVINCIAL com planta de lugares.

Todas as sete rotas dos dados de arranque sao `urban`, e `urban` nao marca
lugar — por isso o passo "Lugares" aparecia na barra de progresso e nunca
abria. Aqui entra uma rota `interprovincial`, que e o que faz
`Route.requires_seat_selection` responder True, com uma viatura 2+2 de 53
lugares (12 filas de 4 mais a fila corrida de 5 ao fundo, como no desenho).

Idempotente: correr duas vezes nao duplica nada.
"""
from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from apps.fares.models import FareProduct, FareRule
from apps.routes.models import Route, RouteStop, Stop
from apps.trips.models import Trip, Vehicle

MARCA = "Semeado para a demonstracao da compra com lugar marcado."

# ── Paragens ──────────────────────────────────────────────────────────────
PARAGENS = [
    ("ST-MAPUTO-JUNTA", "Maputo — Junta", -25.8920, 32.5730),
    ("ST-MACIA", "Macia", -25.0270, 33.0980),
    ("ST-XAI-XAI", "Xai-Xai", -25.0519, 33.6442),
    ("ST-MAXIXE", "Maxixe", -23.8597, 35.3472),
    ("ST-INHAMBANE", "Inhambane", -23.8650, 35.3833),
]
paradas = []
for codigo, nome, lat, lon in PARAGENS:
    s, novo = Stop.objects.get_or_create(
        code=codigo, defaults={"name": nome, "latitude": lat, "longitude": lon},
    )
    paradas.append(s)
    print(("criada " if novo else "existia") + f" paragem {s.code} — {s.name}")

# ── Rota ──────────────────────────────────────────────────────────────────
rota, nova = Route.objects.get_or_create(
    code="IP1",
    defaults={
        "name": "Maputo – Inhambane",
        "service_type": "interprovincial",
        "description": MARCA,
    },
)
if not nova and rota.service_type != "interprovincial":
    rota.service_type = "interprovincial"
    rota.save(update_fields=["service_type"])
print(("criada " if nova else "existia") + f" rota {rota.code} — {rota.name} ({rota.service_type}), lugar marcado: {rota.requires_seat_selection}")

for i, s in enumerate(paradas):
    RouteStop.objects.get_or_create(
        route=rota, stop=s, direction="outbound",
        defaults={"sequence": i + 1, "distance_from_start_km": i * 120},
    )
print(f"paragens na rota: {RouteStop.objects.filter(route=rota).count()}")

# ── Viatura: 2+2, 53 lugares (12x4 + fila de 5) ───────────────────────────
viatura, nova = Vehicle.objects.get_or_create(
    registration="AIP-53-MP",
    defaults={
        "make": "Marcopolo", "model_name": "Paradiso",
        "seated_capacity": 53, "standing_capacity": 0,
        "seat_layout": "2+2", "last_row_seats": 5,
    },
)
if not nova:
    viatura.seated_capacity, viatura.seat_layout, viatura.last_row_seats = 53, "2+2", 5
    viatura.save(update_fields=["seated_capacity", "seat_layout", "last_row_seats"])
print(("criada " if nova else "actualizada") + f" viatura {viatura.registration}: {viatura.seated_capacity} lugares {viatura.seat_layout}, fila do fundo {viatura.last_row_seats}")

# ── Tarifa ────────────────────────────────────────────────────────────────
produto = FareProduct.objects.filter(name__icontains="simples").first() or FareProduct.objects.first()
tarifa, nova = FareRule.objects.get_or_create(
    route=rota, fare_product=produto, passenger_class="standard",
    calculation_method="fixed",
    defaults={"fixed_amount": Decimal("1250.00"), "priority": 10},
)
if not nova:
    tarifa.fixed_amount = Decimal("1250.00")
    tarifa.save(update_fields=["fixed_amount"])
print(("criada " if nova else "actualizada") + f" tarifa fixa {tarifa.fixed_amount} MZN")

# ── Partidas: as proximas duas semanas, duas por dia ──────────────────────
agora = timezone.localtime()
base = agora.replace(hour=0, minute=0, second=0, microsecond=0)
criadas = 0
for dia in range(0, 14):
    for hora, minuto in ((6, 30), (13, 0)):
        partida = base + timedelta(days=dia, hours=hora, minutes=minuto)
        if partida <= agora:
            continue
        _, nova = Trip.objects.get_or_create(
            route=rota, vehicle=viatura, planned_departure_at=partida,
            defaults={
                "direction": "outbound",
                "planned_arrival_at": partida + timedelta(hours=7),
                "status": "scheduled",
            },
        )
        criadas += int(nova)
print(f"partidas novas: {criadas} (total na rota: {Trip.objects.filter(route=rota).count()})")

# ── Conferencia ───────────────────────────────────────────────────────────
from apps.guest_checkouts.seatmap import seat_map
t = Trip.objects.filter(route=rota, planned_departure_at__gt=agora).order_by("planned_departure_at").first()
m = seat_map(t)
print(f"\nplanta da partida {t.id} ({timezone.localtime(t.planned_departure_at):%d/%m %H:%M}):")
print("  has_seat_map:", m["has_seat_map"], "| filas:", len(m["rows"]), "| lugares:", sum(len(r.get("left") or []) + len(r.get("right") or []) for r in m["rows"]))
print("  ultima fila:", m["rows"][-1])
