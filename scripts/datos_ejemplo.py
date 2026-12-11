#!/usr/bin/env python3
"""Genera datos FICTICIOS para probar la web en local sin descargar nada.

  python3 scripts/datos_ejemplo.py --salida site/data
  python3 -m http.server -d site 8000
"""
import argparse
import json
import os
import random
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agregados  # noqa: E402

ORGANOS = [
    ("Ayuntamiento de Villanueva del Ejemplo", "28001"), ("Diputación Provincial de Muestra", "41001"),
    ("Consejería de Sanidad Ficticia", "46001"), ("Ajuntament de Poble d'Exemple", "08001"),
    ("Ministerio de Pruebas", "28010"), ("Universidad de Datos Abiertos", "18001"),
    ("Concello de Exemplo", "15001"), ("Cabildo de Isla Inventada", "38001"),
    ("Ayuntamiento de Ciudad Demo", "50001"), ("Servicio de Salud Imaginario", "33001"),
]
EMPRESAS = [(f"EMPRESA DE PRUEBA {i} SL", f"B{10000000 + i}") for i in range(1, 31)]
OBJETOS = [
    ("Obras de urbanización de la calle Mayor", ["45233140"], "3"), ("Servicio de limpieza de edificios", ["90911200"], "2"),
    ("Suministro de equipos informáticos", ["30213000"], "1"), ("Mantenimiento de ascensores", ["50750000"], "2"),
    ("Servicio de catering escolar", ["55524000"], "2"), ("Suministro de material sanitario", ["33140000"], "1"),
    ("Alumbrado público LED", ["34928500", "31527200"], "1"), ("Desarrollo de software de gestión", ["72212000"], "2"),
    ("Servicio de seguridad privada", ["79710000"], "2"), ("Redacción de proyecto de rehabilitación", ["71240000"], "2"),
    ("Mantenimiento de zonas verdes", ["77313000"], "2"), ("Transporte escolar", ["60130000"], "2"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", default="site/data")
    ap.add_argument("--n", type=int, default=1500)
    args = ap.parse_args()
    rnd = random.Random(7)
    ahora = datetime.now(timezone.utc)
    hist = {}
    regs = []
    for i in range(args.n):
        org, cp = rnd.choice(ORGANOS)
        obj, cpv, tipo = rnd.choice(OBJETOS)
        dias = rnd.randint(0, 700)
        pub = (ahora - timedelta(days=dias)).date()
        imp = round(rnd.choice([15000, 40000, 90000, 200000, 600000, 2500000]) * rnd.uniform(0.6, 1.4), 2)
        r = {"id": str(100000 + i), "src": "placsp", "t": f"{obj} (ejemplo {i})", "url": "https://contrataciondelsectorpublico.gob.es",
             "org": org, "cp": cp, "tipo": tipo, "proc": rnd.choice(["1", "1", "9", "9", "3", "4"]), "imp": imp,
             "cpv": cpv, "pub": pub.isoformat(), "exp": f"EXP-{i}"}
        if dias < 25:
            r["st"] = "PUB"
            r["fin"] = (pub + timedelta(days=rnd.randint(10, 35))).isoformat()
        elif dias < 60 and rnd.random() < 0.4:
            r["st"] = "EV"
        else:
            r["st"] = "ADJ"
            fadj = pub + timedelta(days=rnd.randint(30, 90))
            r["fadj"] = min(fadj, ahora.date()).isoformat()
            ganadores = rnd.sample(EMPRESAS[: 8 if rnd.random() < 0.6 else 30], rnd.choice([1, 1, 1, 2]))
            b = rnd.uniform(0, 0.35)
            total = round(imp * (1 - b), 2)
            r["ad"] = [[n, nif, round(total / len(ganadores), 2)] for n, nif in ganadores]
            r["adj"] = [g[0] for g in ganadores]
            r["impAdj"] = total
            r["nof"] = rnd.choice([1, 1, 2, 3, 4, 6, 9])
        r["upd"] = (r.get("fadj") or r["pub"]) + "T10:00:00+01:00"
        regs.append(r)
    agregados.fusionar(hist, regs)
    os.makedirs(args.salida, exist_ok=True)
    recientes = [r for r in regs if r["st"] != "ADJ" or (r.get("fadj") or "") >= (ahora - timedelta(days=30)).date().isoformat()]
    with open(os.path.join(args.salida, "licitaciones.json"), "w", encoding="utf-8") as f:
        json.dump({"generado": ahora.isoformat(timespec="seconds"), "marcas": {}, "errores": [], "total": len(recientes),
                   "items": recientes}, f, ensure_ascii=False)
    agregados.generar(hist, args.salida, ahora)
    print(f"Datos de ejemplo en {args.salida}: {len(recientes)} licitaciones recientes, {len(hist)} en histórico")


if __name__ == "__main__":
    main()
