#!/usr/bin/env python3
"""Carga inicial del histórico desde los ficheros ZIP que publica la Plataforma de
Contratación del Sector Público (un ZIP por mes en el año en curso y uno por año
en los anteriores). Se ejecuta una sola vez, o cuando quieras ampliar meses.

Uso:
  python3 scripts/cargar_historico.py --historico RUTA/historico.json --meses 24

Después, scripts/actualizar.py --historico RUTA/historico.json mantiene el histórico
al día con el feed y genera los ficheros resumidos para la web.
"""
import argparse
import io
import os
import sys
import tempfile
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agregados  # noqa: E402
from actualizar import ATOM, UA, parse_entry  # noqa: E402

BASE = "https://contrataciondelsectorpublico.gob.es/sindicacion/"
ZIPS = {
    "placsp": BASE + "sindicacion_643/licitacionesPerfilesContratanteCompleto3_{}.zip",
    "agregadas": BASE + "sindicacion_1044/PlataformasAgregadasSinMenores_{}.zip",
}


def bajar(url, destino):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=600) as r, open(destino, "wb") as f:
        total = 0
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
            total += len(b)
    print(f"  descargado {url} ({total >> 20} MB)", file=sys.stderr)


def procesar_zip(ruta, fuente, hist, desde):
    n = 0
    with zipfile.ZipFile(ruta) as z:
        for nombre in z.namelist():
            if not nombre.endswith(".atom"):
                continue
            with z.open(nombre) as fh:
                lote = []
                for _, el in ET.iterparse(io.BufferedReader(fh), events=("end",)):
                    if el.tag == ATOM + "entry":
                        try:
                            r = parse_entry(el, fuente)
                        except Exception:  # noqa: BLE001
                            r = None
                        if r and r.get("id") and (r.get("upd") or "")[:10] >= desde:
                            lote.append(r)
                        el.clear()
                n += agregados.fusionar(hist, lote)
    return n


def periodos(meses):
    hoy = date.today()
    y, m = hoy.year, hoy.month
    lista = []
    for _ in range(meses):
        lista.append((y, m))
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return lista


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--historico", required=True)
    ap.add_argument("--meses", type=int, default=24)
    ap.add_argument("--fuentes", default="placsp,agregadas")
    args = ap.parse_args()

    hist = agregados.cargar(args.historico)
    pers = periodos(args.meses)
    y0, m0 = pers[-1]
    desde = f"{y0:04d}-{m0:02d}-01"
    with tempfile.TemporaryDirectory() as tmp:
        for fuente in args.fuentes.split(","):
            hechos_anuales = set()
            # Del más antiguo al más reciente, para que gane la última versión
            for y, m in reversed(pers):
                if y in hechos_anuales:
                    continue
                destino = os.path.join(tmp, "f.zip")
                url = ZIPS[fuente].format(f"{y:04d}{m:02d}")
                try:
                    bajar(url, destino)
                except urllib.error.HTTPError as e:
                    if e.code != 404:
                        print(f"  aviso: {url}: {e}", file=sys.stderr)
                        continue
                    # Años cerrados: un único ZIP anual
                    url = ZIPS[fuente].format(f"{y:04d}")
                    try:
                        bajar(url, destino)
                        hechos_anuales.add(y)
                    except Exception as e2:  # noqa: BLE001
                        print(f"  aviso: {url}: {e2}", file=sys.stderr)
                        continue
                except Exception as e:  # noqa: BLE001
                    print(f"  aviso: {url}: {e}", file=sys.stderr)
                    continue
                n = procesar_zip(destino, fuente, hist, desde)
                os.remove(destino)
                print(f"  {fuente} {y}-{m:02d}: {n} registros; histórico {len(hist)}", file=sys.stderr)
                agregados.guardar(hist, args.historico)
    print(f"Histórico listo: {len(hist)} expedientes en {args.historico}", file=sys.stderr)


if __name__ == "__main__":
    main()
