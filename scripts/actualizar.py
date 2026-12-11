#!/usr/bin/env python3
"""Descarga las licitaciones de la Plataforma de Contratación del Sector Público
(PLACSP) y genera un JSON compacto para la web.

Fuentes (datos abiertos, formato ATOM/CODICE):
  - Licitaciones publicadas en perfiles de contratante alojados en PLACSP
  - Licitaciones de plataformas autonómicas agregadas (Madrid, Cataluña, Euskadi,
    Andalucía, Galicia, Navarra, La Rioja...)

Uso:
  python3 scripts/actualizar.py --salida site/data --previo URL_O_RUTA --dias 21 \
      [--historico RUTA/historico.json --meses 24]
"""
import argparse
import gzip
import io
import json
import os
import ssl
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

FUENTES = {
    "placsp": "https://contrataciondelsectorpublico.gob.es/sindicacion/sindicacion_643/licitacionesPerfilesContratanteCompleto3.atom",
    "agregadas": "https://contrataciondelsectorpublico.gob.es/sindicacion/sindicacion_1044/PlataformasAgregadasSinMenores.atom",
}

ATOM = "{http://www.w3.org/2005/Atom}"
CBC = "{urn:dgpe:names:draft:codice:schema:xsd:CommonBasicComponents-2}"
CAC = "{urn:dgpe:names:draft:codice:schema:xsd:CommonAggregateComponents-2}"
CACX = "{urn:dgpe:names:draft:codice-place-ext:schema:xsd:CommonAggregateComponents-2}"
CBCX = "{urn:dgpe:names:draft:codice-place-ext:schema:xsd:CommonBasicComponents-2}"
TOMB = "{http://purl.org/atompub/tombstones/1.0}"

UA = "buscador-licitaciones/1.0 (+https://github.com)"

# El Python de macOS no lee SSL_CERT_FILE por su cuenta: si está definida (actualizar_mac.sh la define
# con la raíz de la FNMT que usa la Plataforma), todas las descargas usan esos certificados.
if os.environ.get("SSL_CERT_FILE"):
    urllib.request.install_opener(urllib.request.build_opener(
        urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=os.environ["SSL_CERT_FILE"]))))


def descargar(url, intentos=4):
    url = url.replace("https://contrataciondelestado.es/", "https://contrataciondelsectorpublico.gob.es/")
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
                return data
        except Exception as e:  # noqa: BLE001
            print(f"  aviso: fallo descargando {url} ({e}), reintento {i + 1}", file=sys.stderr)
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"No se pudo descargar {url}")


def txt(el, path):
    if el is None:
        return None
    x = el.find(path)
    if x is None or x.text is None:
        return None
    t = x.text.strip()
    return t or None


def num(s):
    try:
        return round(float(s), 2) if s is not None else None
    except ValueError:
        return None


def parse_entry(entry, fuente):
    cfs = entry.find(CACX + "ContractFolderStatus")
    if cfs is None:
        return None
    r = {}
    r["id"] = (txt(entry, ATOM + "id") or "").rsplit("/", 1)[-1]
    r["src"] = fuente
    r["t"] = txt(entry, ATOM + "title")
    link = entry.find(ATOM + "link")
    r["url"] = link.get("href") if link is not None else None
    r["upd"] = txt(entry, ATOM + "updated")
    r["exp"] = txt(cfs, CBC + "ContractFolderID")
    r["st"] = txt(cfs, CBCX + "ContractFolderStatusCode")

    lcp = cfs.find(CACX + "LocatedContractingParty")
    if lcp is not None:
        party = lcp.find(CAC + "Party")
        r["org"] = txt(party, f"{CAC}PartyName/{CBC}Name")
        r["oid"] = txt(party, f"{CAC}PartyIdentification/{CBC}ID")
        r["cp"] = txt(party, f"{CAC}PostalAddress/{CBC}PostalZone")
        r["city"] = txt(party, f"{CAC}PostalAddress/{CBC}CityName")
        r["ot"] = txt(lcp, CBC + "ContractingPartyTypeCode")
        # Jerarquía (municipio > tipo > provincia > CCAA > ...)
        jer = []
        p = lcp.find(CACX + "ParentLocatedParty")
        while p is not None and len(jer) < 8:
            n = txt(p, f"{CAC}PartyName/{CBC}Name")
            if n:
                jer.append(n)
            p = p.find(CACX + "ParentLocatedParty")
        if jer:
            r["jer"] = jer

    pp = cfs.find(CAC + "ProcurementProject")
    cpvs = []
    if pp is not None:
        if not r.get("t"):
            r["t"] = txt(pp, CBC + "Name")
        r["tipo"] = txt(pp, CBC + "TypeCode")
        ba = pp.find(CAC + "BudgetAmount")
        r["imp"] = num(txt(ba, CBC + "TaxExclusiveAmount"))
        r["vest"] = num(txt(ba, CBC + "EstimatedOverallContractAmount"))
        r["impT"] = num(txt(ba, CBC + "TotalAmount"))
        loc = pp.find(CAC + "RealizedLocation")
        r["nuts"] = txt(loc, CBC + "CountrySubentityCode")
        r["lug"] = txt(loc, CBC + "CountrySubentity")
        dur = pp.find(f"{CAC}PlannedPeriod/{CBC}DurationMeasure")
        if dur is not None and dur.text:
            r["dur"] = f"{dur.text.strip()} {dur.get('unitCode', '')}".strip()
    for c in cfs.iter(CBC + "ItemClassificationCode"):
        if c.text and c.text.strip() not in cpvs:
            cpvs.append(c.text.strip())
    if cpvs:
        r["cpv"] = cpvs[:12]
    lotes = cfs.findall(CAC + "ProcurementProjectLot")
    if lotes:
        r["lotes"] = len(lotes)

    tp = cfs.find(CAC + "TenderingProcess")
    if tp is not None:
        r["proc"] = txt(tp, CBC + "ProcedureCode")
        r["urg"] = txt(tp, CBC + "UrgencyCode")
        fd = txt(tp, f"{CAC}TenderSubmissionDeadlinePeriod/{CBC}EndDate")
        ft = txt(tp, f"{CAC}TenderSubmissionDeadlinePeriod/{CBC}EndTime")
        if fd:
            r["fin"] = fd[:10] + ("T" + ft[:5] if ft else "")

    # Fecha de primera publicación
    pubs = []
    for vni in cfs.findall(CACX + "ValidNoticeInfo"):
        for d in vni.iter(CBC + "IssueDate"):
            if d.text:
                pubs.append(d.text.strip()[:10])
    if pubs:
        r["pub"] = min(pubs)

    # Adjudicación: una entrada por resultado (lote) con empresa, NIF e importe
    ganadores = []
    ad = []
    imp_adj = 0.0
    hay_adj = False
    ofertas = 0
    fadj = None
    for tr in cfs.findall(CAC + "TenderResult"):
        w = txt(tr, f"{CAC}WinningParty/{CAC}PartyName/{CBC}Name")
        nif = txt(tr, f"{CAC}WinningParty/{CAC}PartyIdentification/{CBC}ID")
        a = num(txt(tr, f"{CAC}AwardedTenderedProject/{CAC}LegalMonetaryTotal/{CBC}TaxExclusiveAmount"))
        if w and w not in ganadores:
            ganadores.append(w)
        if w:
            ad.append([w, (nif or "").upper().replace(" ", "").replace("-", ""), a])
        if a:
            imp_adj += a
            hay_adj = True
        try:
            ofertas = max(ofertas, int(float(txt(tr, CBC + "ReceivedTenderQuantity") or 0)))
        except ValueError:
            pass
        f = txt(tr, CBC + "AwardDate")
        if f and (fadj is None or f[:10] > fadj):
            fadj = f[:10]
    if ganadores:
        r["adj"] = ganadores[:5]
    if ad:
        r["ad"] = ad[:30]
    if hay_adj:
        r["impAdj"] = round(imp_adj, 2)
    if ofertas:
        r["nof"] = ofertas
    if fadj:
        r["fadj"] = fadj

    if r.get("vest") == r.get("imp"):
        r.pop("vest", None)
    r.pop("impT", None) if r.get("imp") or r.get("vest") else None
    if r.get("jer"):
        r["jer"] = r["jer"][:4]
    return {k: v for k, v in r.items() if v not in (None, "", [])}


def fecha(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None


def recorrer(fuente, url, desde, vistos_hasta):
    """Recorre el feed por páginas 'next' hasta llegar a 'desde' o 'vistos_hasta'."""
    registros = {}
    borrados = set()
    paginas = 0
    limite = max(desde, vistos_hasta) if vistos_hasta else desde
    while url:
        paginas += 1
        data = descargar(url)
        siguiente = None
        mas_antigua = None
        for ev, el in ET.iterparse(io.BytesIO(data), events=("end",)):
            if el.tag == ATOM + "link" and el.get("rel") == "next":
                siguiente = el.get("href")
            elif el.tag == TOMB + "deleted-entry":
                ref = (el.get("ref") or "").rsplit("/", 1)[-1]
                if ref:
                    borrados.add(f"{fuente}:{ref}")
            elif el.tag == ATOM + "entry":
                try:
                    rec = parse_entry(el, fuente)
                except Exception as e:  # noqa: BLE001
                    print(f"  aviso: entrada no válida ({e})", file=sys.stderr)
                    rec = None
                if rec and rec.get("id"):
                    key = f"{fuente}:{rec['id']}"
                    # El feed va de más reciente a más antiguo: la primera vista es la buena
                    if key not in registros:
                        registros[key] = rec
                    u = fecha(rec.get("upd"))
                    if u and (mas_antigua is None or u < mas_antigua):
                        mas_antigua = u
                el.clear()
        print(f"  {fuente}: página {paginas}, {len(registros)} registros, hasta {mas_antigua}", file=sys.stderr)
        if mas_antigua is None or mas_antigua < limite:
            break
        url = siguiente
    return registros, borrados


def cargar_previo(origen):
    if not origen:
        return None
    try:
        if origen.startswith("http"):
            raw = urllib.request.urlopen(urllib.request.Request(origen, headers={"User-Agent": UA}), timeout=60).read()
        else:
            with open(origen, "rb") as f:
                raw = f.read()
        return json.loads(raw)
    except Exception as e:  # noqa: BLE001
        print(f"No hay datos previos ({e}); carga completa.", file=sys.stderr)
        return None


ACTIVOS = {"PUB", "EV", "PRE"}


def conservar(rec, ahora):
    """Mantiene las licitaciones abiertas y las cerradas de los últimos 30 días."""
    st = rec.get("st")
    u = fecha(rec.get("upd"))
    if st in ACTIVOS:
        fin = rec.get("fin")
        if st == "PUB" and fin:
            try:
                if datetime.fromisoformat(fin[:10]).date() < (ahora - timedelta(days=60)).date():
                    return False
            except ValueError:
                pass
        return True
    return u is not None and u >= ahora - timedelta(days=30)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", default="site/data")
    ap.add_argument("--previo", default=None, help="URL o ruta del licitaciones.json anterior")
    ap.add_argument("--dias", type=int, default=21, help="Días hacia atrás en una carga completa")
    ap.add_argument("--historico", default=None,
                    help="Ruta del histórico local (JSON). Si se indica, se generan también los resúmenes "
                         "por organismo y empresa")
    ap.add_argument("--meses", type=int, default=24, help="Meses que se guardan en el histórico")
    args = ap.parse_args()

    ahora = datetime.now(timezone.utc)
    previo = cargar_previo(args.previo)
    base = {}
    marcas = {}
    if previo:
        for r in previo.get("items", []):
            base[f"{r['src']}:{r['id']}"] = r
        marcas = previo.get("marcas", {})
        print(f"Datos previos: {len(base)} registros", file=sys.stderr)

    desde = ahora - timedelta(days=args.dias)
    nuevas_marcas = {}
    errores = []
    for fuente, url in FUENTES.items():
        visto = fecha(marcas.get(fuente))
        # Margen de 2 h para no perder entradas que llegan desordenadas
        visto = visto - timedelta(hours=2) if visto else None
        try:
            regs, borr = recorrer(fuente, url, desde, visto)
        except Exception as e:  # noqa: BLE001
            print(f"ERROR en {fuente}: {e}", file=sys.stderr)
            errores.append(fuente)
            if marcas.get(fuente):
                nuevas_marcas[fuente] = marcas[fuente]
            continue
        for k in borr:
            base.pop(k, None)
        for k, r in regs.items():
            prev = base.get(k)
            if prev is None or (r.get("upd") or "") >= (prev.get("upd") or ""):
                base[k] = r
        ult = max((r.get("upd") or "" for r in regs.values()), default=marcas.get(fuente))
        if ult:
            nuevas_marcas[fuente] = ult

    if len(errores) == len(FUENTES) and not base:
        print("No se pudo descargar ninguna fuente.", file=sys.stderr)
        sys.exit(1)

    items = [r for r in base.values() if conservar(r, ahora)]
    items.sort(key=lambda r: r.get("upd") or "", reverse=True)
    os.makedirs(args.salida, exist_ok=True)
    salida = {
        "generado": ahora.isoformat(timespec="seconds"),
        "marcas": nuevas_marcas,
        "errores": errores,
        "total": len(items),
        "items": items,
    }
    ruta = os.path.join(args.salida, "licitaciones.json")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Guardado {ruta}: {len(items)} licitaciones ({os.path.getsize(ruta) // 1024} KB)", file=sys.stderr)

    if args.historico:
        import agregados
        hist = agregados.cargar(args.historico)
        agregados.fusionar(hist, base.values())
        agregados.podar(hist, args.meses, ahora)
        agregados.guardar(hist, args.historico)
        agregados.generar(hist, args.salida, ahora)


if __name__ == "__main__":
    main()
