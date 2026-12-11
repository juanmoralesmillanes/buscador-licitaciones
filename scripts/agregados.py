"""Histórico de licitaciones y ficheros resumidos para la web.

- El histórico es un JSON local (en el Mac) con una versión compacta de cada
  expediente de los últimos N meses. No se publica.
- A partir de él se generan, dentro de la carpeta de salida:
    resumen.json            indicadores por sector, comunidad y global + últimas adjudicaciones
    indice.json             listado de organismos y empresas (para los directorios y el buscador)
    organos/XX.json         fichas de organismo, repartidas en 256 ficheros
    empresas/XX.json        fichas de empresa adjudicataria, repartidas en 256 ficheros

La web calcula el mismo slug y el mismo reparto (ver site/app.js: slug() y fragmento()).
"""
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with open(os.path.join(RAIZ, "site", "catalogos.json"), encoding="utf-8") as _f:
    CAT = json.load(_f)

PREFIJOS_SECTOR = sorted(
    ((p, s[0]) for s in CAT["SECTORES"] for p in s[2]), key=lambda x: -len(x[0])
)

CAMPOS = ("id", "src", "t", "url", "org", "oid", "nuts", "cp", "tipo", "proc", "imp", "vest", "cpv",
          "pub", "upd", "st", "ad", "impAdj", "nof", "fadj", "jer")


def slug(s):
    s = unicodedata.normalize("NFD", (s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:80].strip("-") or "sin-nombre"


def fragmento(s):
    """FNV-1a de 32 bits sobre los bytes UTF-8 del slug -> 2 cifras hex."""
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h & 0xFF:02x}"


def slug_empresa(nombre, nif):
    nif = re.sub(r"[^A-Za-z0-9]", "", nif or "").lower()
    return nif if len(nif) >= 8 else slug(nombre)


def sector(cpvs):
    for c in cpvs or []:
        for p, s in PREFIJOS_SECTOR:
            if c.startswith(p):
                return s
    return "otros"


def territorio(r):
    """(provincia, comunidad) a partir del NUTS del lugar de ejecución o del CP del órgano."""
    pref = None
    nuts = r.get("nuts") or ""
    if nuts[:5] in CAT["NUTS3"]:
        pref = CAT["NUTS3"][nuts[:5]]
    cp = r.get("cp") or ""
    if not pref and re.fullmatch(r"\d{5}", cp) and cp[:2] in CAT["PROVINCIAS"]:
        pref = cp[:2]
    if pref:
        return tuple(CAT["PROVINCIAS"][pref])
    if nuts[:4] in CAT["NUTS2_CCAA"]:
        return ("", CAT["NUTS2_CCAA"][nuts[:4]])
    return ("", "Ámbito nacional" if nuts == "ES" else "")


def compactar(r):
    c = {k: r[k] for k in CAMPOS if r.get(k) not in (None, "", [])}
    if c.get("t") and len(c["t"]) > 160:
        c["t"] = c["t"][:157] + "…"
    if c.get("cpv"):
        c["cpv"] = c["cpv"][:4]
    if c.get("jer"):
        c["jer"] = c["jer"][:2]
    return c


# ---------- Histórico local ----------
def cargar(ruta):
    if not ruta or not os.path.exists(ruta):
        return {}
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def guardar(hist, ruta):
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, ruta)


def fusionar(hist, registros):
    """registros: iterable de dicts con src e id. Gana la versión más reciente (upd)."""
    n = 0
    for r in registros:
        k = f"{r.get('src')}:{r.get('id')}"
        prev = hist.get(k)
        if prev is None or (r.get("upd") or "") >= (prev.get("upd") or ""):
            hist[k] = compactar(r)
            n += 1
    return n


def podar(hist, meses, ahora):
    limite = (ahora - timedelta(days=int(meses * 30.5))).date().isoformat()
    for k in [k for k, r in hist.items() if max(r.get("pub") or "", r.get("fadj") or "", (r.get("upd") or "")[:10]) < limite]:
        del hist[k]


# ---------- Agregados ----------
def importe(r):
    return r.get("imp") or r.get("vest")


def baja(r):
    """Baja de adjudicación: 1 - importe adjudicado / presupuesto base (sin IVA)."""
    p, a = importe(r), r.get("impAdj")
    if not p or not a or p <= 0:
        return None
    b = 1 - a / p
    return b if 0 <= b < 0.9 else None


class Media:
    __slots__ = ("s", "n")

    def __init__(self):
        self.s, self.n = 0.0, 0

    def add(self, v):
        if v is not None:
            self.s += v
            self.n += 1

    def val(self, nd=4):
        return round(self.s / self.n, nd) if self.n else None


TRAMOS_BAJA = [0.0, 0.05, 0.10, 0.20, 0.30]


def tramo(b):
    i = 0
    for j, t in enumerate(TRAMOS_BAJA):
        if b >= t:
            i = j
    return i


def nueva_ficha():
    return {
        "anios": defaultdict(lambda: [0, 0, 0.0, Media(), Media()]),  # lic, adj, €adj, baja, ofertas
        "sect": Counter(),
        "cpv": defaultdict(lambda: [0, 0.0, Media()]),  # usos, presupuesto, baja
        "otros": defaultdict(lambda: [0, 0.0, Media(), ""]),  # n, €adj, baja, nombre
        "terr": Counter(),
        "tramos": [0] * len(TRAMOS_BAJA),
        "baja": Media(),
        "ult": [],
        "nombres": Counter(),
        "sen": [0, 0, 0, 0],  # adjudicaciones con una sola oferta, con nº de ofertas conocido, negociado sin publicidad, total
        "n": 0,
        "imp": 0.0,
    }


def cerrar_ficha(f, extra):
    anios = {
        y: [v[0], v[1], round(v[2], 2), v[3].val(), v[4].val(1)] for y, v in sorted(f["anios"].items())
    }
    cpv = sorted(f["cpv"].items(), key=lambda kv: (-kv[1][0], -kv[1][1]))[:20]
    otros = sorted(f["otros"].items(), key=lambda kv: (-kv[1][1], -kv[1][0]))[:15]
    ult = sorted(f["ult"], key=lambda x: x[2] or "", reverse=True)[:25]
    out = {
        "n": f["nombres"].most_common(1)[0][0],
        "anios": anios,
        "sect": f["sect"].most_common(),
        "cpv": [[c, v[0], round(v[1], 2), v[2].val()] for c, v in cpv],
        "rel": [[v[3], s, v[0], round(v[1], 2), v[2].val()] for s, v in otros],
        "terr": f["terr"].most_common(8),
        "tramos": f["tramos"],
        "baja": f["baja"].val(),
        "sen": f["sen"],
        "ult": ult,
    }
    out.update(extra)
    return out


def senal(f, r):
    """Contadores para las señales a revisar (no son irregularidades, solo dónde mirar)."""
    sen = f["sen"]
    if r.get("nof"):
        sen[1] += 1
        if r["nof"] == 1:
            sen[0] += 1
    if r.get("proc") == "3":
        sen[2] += 1
    sen[3] += 1


def generar(hist, salida, ahora=None):
    ahora = ahora or datetime.now(timezone.utc)
    hace12 = (ahora - timedelta(days=365)).date().isoformat()
    organos = defaultdict(nueva_ficha)
    empresas = defaultdict(nueva_ficha)
    org_meta = {}
    emp_nif = {}
    resumen = {"sectores": defaultdict(lambda: nueva_resumen()), "ccaa": defaultdict(lambda: nueva_resumen()),
               "global": nueva_resumen()}
    ult_adj = []

    for r in hist.values():
        if not r.get("org"):
            continue
        so = slug(r["org"])
        prov, ccaa = territorio(r)
        sec = sector(r.get("cpv"))
        imp = importe(r)
        b = baja(r)
        o = organos[so]
        o["nombres"][r["org"]] += 1
        if so not in org_meta:
            org_meta[so] = {"oid": r.get("oid"), "jer": r.get("jer")}
        y_pub = (r.get("pub") or "")[:4]
        if y_pub:
            o["anios"][y_pub][0] += 1
        o["sect"][sec] += 1
        if ccaa:
            o["terr"][prov or ccaa] += 1
        o["n"] += 1

        rs = [resumen["global"], resumen["sectores"][sec]]
        if ccaa:
            rs.append(resumen["ccaa"][ccaa])
        if (r.get("pub") or "") >= hace12:
            for x in rs:
                x["lic"] += 1
                x["imp"] += imp or 0

        ad = r.get("ad") or []
        if not ad or r.get("st") not in ("ADJ", "RES"):
            continue
        fecha = r.get("fadj") or (r.get("upd") or "")[:10]
        y = fecha[:4]
        imp_adj = r.get("impAdj") or 0
        oy = o["anios"][y]
        oy[1] += 1
        oy[2] += imp_adj
        oy[3].add(b)
        oy[4].add(r.get("nof"))
        o["baja"].add(b)
        o["imp"] += imp_adj
        senal(o, r)
        if b is not None:
            o["tramos"][tramo(b)] += 1
        for c in (r.get("cpv") or [])[:1]:
            cv = o["cpv"][c]
            cv[0] += 1
            cv[1] += imp or 0
            cv[2].add(b)
        if fecha >= hace12:
            for x in rs:
                x["adj"] += 1
                x["impAdj"] += imp_adj
                x["baja"].add(b)
                x["nof"].add(r.get("nof"))

        reparto = len(ad)
        nombres_ad = []
        for nombre, nif, imp_e in ad:
            se = slug_empresa(nombre, nif)
            nombres_ad.append([nombre, se])
            imp_e = imp_e if imp_e else (imp_adj / reparto if imp_adj else 0)
            e = empresas[se]
            e["nombres"][nombre] += 1
            if nif:
                emp_nif[se] = nif
            ey = e["anios"][y]
            ey[1] += 1
            ey[2] += imp_e
            ey[3].add(b)
            ey[4].add(r.get("nof"))
            e["sect"][sec] += 1
            if ccaa:
                e["terr"][ccaa] += 1
            e["baja"].add(b)
            e["imp"] += imp_e
            senal(e, r)
            e["n"] += 1
            if b is not None:
                e["tramos"][tramo(b)] += 1
            for c in (r.get("cpv") or [])[:1]:
                cv = e["cpv"][c]
                cv[0] += 1
                cv[1] += imp or 0
                cv[2].add(b)
            rel = e["otros"][so]
            rel[0] += 1
            rel[1] += imp_e
            rel[2].add(b)
            rel[3] = r["org"]
            rel = o["otros"][se]
            rel[0] += 1
            rel[1] += imp_e
            rel[2].add(b)
            rel[3] = nombre
            e["ult"].append([r.get("t"), r.get("url"), fecha, r["org"], so, round(imp_e, 2), b and round(b, 4),
                             f"{r['src']}:{r['id']}"])
            if fecha >= hace12:
                for x in rs:
                    x["emp"][se][0] += 1
                    x["emp"][se][1] += imp_e
                    x["emp"][se][2] = nombre
        for x in rs:
            if fecha >= hace12:
                x["org"][so][0] += 1
                x["org"][so][1] += imp_adj
                x["org"][so][2] = r["org"]
        item = [r.get("t"), r.get("url"), fecha, nombres_ad[:3], round(imp_adj, 2), b and round(b, 4),
                f"{r['src']}:{r['id']}"]
        o["ult"].append(item)
        ult_adj.append([*item[:3], r["org"], so, *item[3:], sec, ccaa, imp])

    # Escritura
    for sub in ("organos", "empresas"):
        os.makedirs(os.path.join(salida, sub), exist_ok=True)
        for fn in os.listdir(os.path.join(salida, sub)):
            os.remove(os.path.join(salida, sub, fn))

    def escribir_fichas(fichas, sub, extra_de):
        cubos = defaultdict(dict)
        for s, f in fichas.items():
            cubos[fragmento(s)][s] = cerrar_ficha(f, extra_de(s))
        for frag, d in cubos.items():
            with open(os.path.join(salida, sub, frag + ".json"), "w", encoding="utf-8") as fh:
                json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))

    escribir_fichas(organos, "organos", lambda s: {k: v for k, v in org_meta.get(s, {}).items() if v})
    escribir_fichas(empresas, "empresas", lambda s: {"nif": emp_nif[s]} if s in emp_nif else {})

    indice = {
        "o": sorted(([s, f["nombres"].most_common(1)[0][0], (f["terr"].most_common(1) or [[""]])[0][0], f["n"],
                      round(f["imp"])] for s, f in organos.items()), key=lambda x: -x[3]),
        "e": sorted(([s, f["nombres"].most_common(1)[0][0], emp_nif.get(s, ""), f["n"], round(f["imp"])]
                     for s, f in empresas.items()), key=lambda x: -x[4]),
    }
    with open(os.path.join(salida, "indice.json"), "w", encoding="utf-8") as fh:
        json.dump(indice, fh, ensure_ascii=False, separators=(",", ":"))

    ult_adj.sort(key=lambda x: x[2] or "", reverse=True)
    res = {
        "generado": ahora.isoformat(timespec="seconds"),
        "desde": min((r.get("pub") or "9999" for r in hist.values()), default=None),
        "global": cerrar_resumen(resumen["global"]),
        "sectores": {k: cerrar_resumen(v) for k, v in resumen["sectores"].items()},
        "ccaa": {k: cerrar_resumen(v) for k, v in resumen["ccaa"].items()},
        "ultAdj": ult_adj[:300],
    }
    with open(os.path.join(salida, "resumen.json"), "w", encoding="utf-8") as fh:
        json.dump(res, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Agregados: {len(organos)} organismos, {len(empresas)} empresas, {len(hist)} expedientes",
          file=sys.stderr)


def nueva_resumen():
    return {"lic": 0, "imp": 0.0, "adj": 0, "impAdj": 0.0, "baja": Media(), "nof": Media(),
            "org": defaultdict(lambda: [0, 0.0, ""]), "emp": defaultdict(lambda: [0, 0.0, ""])}


def cerrar_resumen(x):
    top = lambda d: [[v[2], s, v[0], round(v[1], 2)] for s, v in sorted(d.items(), key=lambda kv: -kv[1][1])[:10]]
    return {"lic": x["lic"], "imp": round(x["imp"], 2), "adj": x["adj"], "impAdj": round(x["impAdj"], 2),
            "baja": x["baja"].val(), "nof": x["nof"].val(1), "org": top(x["org"]), "emp": top(x["emp"])}
