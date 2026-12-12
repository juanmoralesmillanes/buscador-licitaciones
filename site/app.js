"use strict";

const $ = (id) => document.getElementById(id);
const POR_PAGINA = 40;
const LS_FAV = "lic.favoritas";
const LS_ALERTAS = "lic.alertas";

let TODAS = [];
let POR_CLAVE = new Map();
let resultados = [];
let mostradas = 0;
let GENERADO = null;

const fmtEur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmtNum = new Intl.NumberFormat("es-ES");
const fmtPct = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 1 });
const fmtFecha = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

// ---------- Utilidades ----------
function normalizar(s) {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Igual que slug() en scripts/agregados.py
function slug(s) {
  const t = normalizar(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return t.slice(0, 80).replace(/-+$/g, "") || "sin-nombre";
}

// Igual que fragmento() en scripts/agregados.py (FNV-1a sobre UTF-8)
function fragmento(s) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h & 0xff).toString(16).padStart(2, "0");
}

function slugEmpresa(nombre, nif) {
  const n = (nif || "").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  return n.length >= 8 ? n : slug(nombre);
}

const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function hoyISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function haceDias(n) {
  return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
}
function fecha(s) {
  if (!s) return "—";
  const d = new Date(s.slice(0, 10) + "T00:00:00");
  return isNaN(d) ? s : fmtFecha.format(d);
}
function eurCorto(v) {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toLocaleString("es-ES", { maximumFractionDigits: 2 }) + " mil M€";
  if (a >= 1e6) return (v / 1e6).toLocaleString("es-ES", { maximumFractionDigits: 2 }) + " M€";
  if (a >= 1e4) return (v / 1e3).toLocaleString("es-ES", { maximumFractionDigits: 0 }) + " mil €";
  return fmtEur.format(v);
}
const pct = (v) => (v == null ? "—" : fmtPct.format(v));
const num = (v) => (v == null ? "—" : fmtNum.format(v));

const cacheJSON = new Map();
function cargarJSON(ruta) {
  if (!cacheJSON.has(ruta)) {
    cacheJSON.set(ruta, fetch(ruta, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cacheJSON.get(ruta);
}
const cargarResumen = () => cargarJSON("data/resumen.json");
const cargarIndice = () => cargarJSON("data/indice.json");
async function cargarFicha(tipo, s) {
  const d = await cargarJSON(`data/${tipo}/${fragmento(s)}.json`);
  return d ? d[s] : null;
}

// ---------- Catálogos ----------
let SECTOR_POR_SLUG = {};
let PREFIJOS_SECTOR = [];
let CCAA_LISTA = [];

function prepararCatalogos(c) {
  PROVINCIAS = c.PROVINCIAS;
  NUTS3 = c.NUTS3;
  NUTS2_CCAA = c.NUTS2_CCAA;
  SECTORES = c.SECTORES;
  SECTOR_POR_SLUG = Object.fromEntries(SECTORES.map(([s, n]) => [s, n]));
  PREFIJOS_SECTOR = SECTORES.flatMap(([s, , ps]) => ps.map((p) => [p, s])).sort((a, b) => b[0].length - a[0].length);
  CCAA_LISTA = [...new Set(Object.values(PROVINCIAS).map(([, c]) => c))].sort((a, b) => a.localeCompare(b, "es"));
}

function sectorDe(cpvs) {
  for (const c of cpvs || []) for (const [p, s] of PREFIJOS_SECTOR) if (c.startsWith(p)) return s;
  return "otros";
}
const ccaaPorSlug = (s) => [...CCAA_LISTA, "Ámbito nacional"].find((c) => slug(c) === s);

// ---------- Preparación de datos ----------
function preparar(r) {
  let pref = null;
  if (r.nuts && NUTS3[r.nuts.slice(0, 5)]) pref = NUTS3[r.nuts.slice(0, 5)];
  if (!pref && r.cp && /^\d{5}$/.test(r.cp) && PROVINCIAS[r.cp.slice(0, 2)]) pref = r.cp.slice(0, 2);
  r._prov = pref ? PROVINCIAS[pref][0] : "";
  r._ccaa = pref ? PROVINCIAS[pref][1] : (r.nuts && NUTS2_CCAA[r.nuts.slice(0, 4)]) || "";
  if (!r._prov && !r._ccaa && r.nuts === "ES") r._ccaa = "Ámbito nacional";
  r._imp = r.imp ?? r.vest ?? r.impT ?? null;
  r._sector = sectorDe(r.cpv);
  r._txt = normalizar([r.t, r.org, r.exp, r.lug, r.city, (r.adj || []).join(" ")].join(" "));
  r._org = normalizar([r.org, ...(r.jer || [])].join(" "));
  r._orgSlug = slug(r.org);
  r._key = r.src + ":" + r.id;
  r._pub = r.pub || (r.upd || "").slice(0, 10);
  return r;
}

const abierta = (r, hoy = hoyISO()) => r.st === "PUB" && (!r.fin || r.fin.slice(0, 10) >= hoy);

function bajaDe(r) {
  if (!r._imp || !r.impAdj) return null;
  const b = 1 - r.impAdj / r._imp;
  return b >= 0 && b < 0.9 ? b : null;
}

// ---------- Filtros ----------
const CAMPOS_FILTRO = ["q", "estado", "sector", "ccaa", "provincia", "tipo", "cpvDiv", "cpv", "proc", "org", "impMin", "impMax", "finDesde", "finHasta", "pubDias", "orden"];

function leerFiltros() {
  const f = {};
  for (const k of CAMPOS_FILTRO) f[k] = $(k).value.trim();
  return f;
}

function aplicarFiltrosAlFormulario(f) {
  $("filtros").reset();
  for (const k of CAMPOS_FILTRO) if (k in f) $(k).value = f[k] ?? "";
  if (!f.estado) $("estado").value = "plazo";
  if (!f.orden) $("orden").value = "reciente";
  rellenarProvincias();
  if (f.provincia) $("provincia").value = f.provincia;
}

function contarFiltrosActivos(f) {
  let n = 0;
  for (const k of ["sector", "ccaa", "provincia", "tipo", "cpvDiv", "cpv", "proc", "org", "impMin", "impMax", "finDesde", "finHasta", "pubDias"]) if (f[k]) n++;
  if (f.estado && f.estado !== "plazo") n++;
  return n;
}

function filtrar(lista, f) {
  const hoy = hoyISO();
  const palabras = normalizar(f.q).split(/\s+/).filter(Boolean);
  const orgQ = normalizar(f.org);
  const cpvs = (f.cpv || "").split(/[,\s;]+/).map((s) => s.replace(/\D/g, "")).filter(Boolean);
  const impMin = f.impMin ? Number(f.impMin) : null;
  const impMax = f.impMax ? Number(f.impMax) : null;
  const pubDesde = f.pubDias ? haceDias(Number(f.pubDias)) : null;
  return lista.filter((r) => {
    switch (f.estado || "plazo") {
      case "plazo":
        if (!abierta(r, hoy)) return false;
        break;
      case "activas":
        if (!["PUB", "EV", "PRE"].includes(r.st)) return false;
        break;
      case "adjudicadas":
        if (!["ADJ", "RES"].includes(r.st)) return false;
        break;
    }
    if (f.sector && r._sector !== f.sector) return false;
    if (f.ccaa && r._ccaa !== f.ccaa) return false;
    if (f.provincia && r._prov !== f.provincia) return false;
    if (f.tipo && r.tipo !== f.tipo) return false;
    if (f.proc && r.proc !== f.proc) return false;
    if (f.cpvDiv && !(r.cpv || []).some((c) => c.startsWith(f.cpvDiv))) return false;
    if (cpvs.length && !(r.cpv || []).some((c) => cpvs.some((p) => c.startsWith(p)))) return false;
    if (impMin !== null && (r._imp === null || r._imp < impMin)) return false;
    if (impMax !== null && (r._imp === null || r._imp > impMax)) return false;
    if (f.finDesde && (!r.fin || r.fin.slice(0, 10) < f.finDesde)) return false;
    if (f.finHasta && (!r.fin || r.fin.slice(0, 10) > f.finHasta)) return false;
    if (pubDesde && r._pub < pubDesde) return false;
    if (orgQ && !r._org.includes(orgQ)) return false;
    for (const p of palabras) if (!r._txt.includes(p)) return false;
    return true;
  });
}

function ordenar(lista, orden) {
  const c = {
    reciente: (a, b) => b._pub.localeCompare(a._pub) || (b.upd || "").localeCompare(a.upd || ""),
    plazo: (a, b) => (a.fin || "9999").localeCompare(b.fin || "9999"),
    importeDesc: (a, b) => (b._imp ?? -1) - (a._imp ?? -1),
    importeAsc: (a, b) => (a._imp ?? Infinity) - (b._imp ?? Infinity),
  }[orden] || (() => 0);
  return lista.slice().sort(c);
}

// ---------- Piezas de interfaz ----------
function enlaceBuscar(f) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return "#/buscar" + (p.toString() ? "?" + p : "");
}

function estadoHTML(r) {
  const hoy = hoyISO();
  if (r.st === "PUB" && r.fin && r.fin.slice(0, 10) < hoy) return '<span class="estado EV">Plazo cerrado</span>';
  return `<span class="estado ${h(r.st || "x")}">${h(ESTADOS[r.st] || r.st || "")}</span>`;
}

function plazoHTML(r) {
  if (!r.fin) return "—";
  const [d, hora] = r.fin.split("T");
  const dias = Math.round((new Date(d + "T00:00:00") - new Date(hoyISO() + "T00:00:00")) / 86400000);
  let extra = "";
  if (r.st === "PUB") {
    if (dias === 0) extra = "hoy";
    else if (dias === 1) extra = "mañana";
    else if (dias > 1) extra = `${dias} días`;
  }
  const urg = r.st === "PUB" && dias >= 0 && dias <= 3;
  return `<span class="${urg ? "urgente" : ""}">${fecha(d)}${hora ? " " + h(hora) : ""}</span>${extra ? `<small>${extra}</small>` : ""}`;
}

function cabeceraTabla() {
  return `<div class="fila cab" role="row"><span>Licitación</span><span>Presupuesto</span><span>Tipo</span><span>Procedimiento</span><span>Publicada</span><span>Cierre</span><span></span></div>`;
}

function filaLicitacion(r) {
  const fav = !!leerFavoritas()[r._key];
  const ad = r.ad && r.ad.length ? `<div class="sub">Adjudicada a ${r.ad.slice(0, 2).map(([n, nif]) => `<a href="#/empresa/${h(slugEmpresa(n, nif))}">${h(n)}</a>`).join(", ")}${r.ad.length > 2 ? "…" : ""}${r.impAdj ? " · " + eurCorto(r.impAdj) : ""}</div>` : "";
  return `<div class="fila" role="row">
    <div class="c-tit">
      <div class="etiquetas">${estadoHTML(r)}${r.lotes ? `<span class="tag">${r.lotes} lotes</span>` : ""}<span class="tag suave">${h(SECTOR_POR_SLUG[r._sector] || "")}</span></div>
      <a class="titulo" href="#/licitacion/${encodeURIComponent(r._key)}">${h(r.t || "(sin título)")}</a>
      <div class="sub"><a href="#/organismo/${h(r._orgSlug)}">${h(r.org || "")}</a>${r._prov || r._ccaa ? " · " + h(r._prov || r._ccaa) : ""}</div>
      ${ad}
    </div>
    <div class="c-num" data-et="Presupuesto">${r._imp != null ? fmtEur.format(r._imp) : "—"}</div>
    <div data-et="Tipo">${h(TIPOS[r.tipo] || "—")}</div>
    <div data-et="Procedimiento">${h(PROCEDIMIENTOS[r.proc] || "—")}</div>
    <div data-et="Publicada">${fecha(r._pub)}</div>
    <div data-et="Cierre" class="c-plazo">${plazoHTML(r)}</div>
    <div class="c-acc"><button class="fav" type="button" data-fav="${h(r._key)}" aria-pressed="${fav}" aria-label="Marcar como favorita">${fav ? "★" : "☆"}</button></div>
  </div>`;
}

function tablaLicitaciones(lista, vacio = "No hay licitaciones.") {
  if (!lista.length) return `<p class="vacio">${h(vacio)}</p>`;
  return `<div class="tabla-lic" role="table">${cabeceraTabla()}${lista.map(filaLicitacion).join("")}</div>`;
}

function kpi(etq, valor, nota = "") {
  return `<div class="kpi"><span class="kpi-et">${h(etq)}</span><span class="kpi-v">${valor}</span>${nota ? `<span class="kpi-n">${nota}</span>` : ""}</div>`;
}

// Barras horizontales de una sola serie (la etiqueta y el valor siempre visibles)
function barras(items, { valor = (x) => x.v, etiqueta = (x) => h(x.e), texto = (x) => num(valor(x)), enlace = null, max = null } = {}) {
  if (!items.length) return '<p class="vacio">Sin datos.</p>';
  const m = max ?? Math.max(...items.map(valor), 1);
  return `<ul class="barras">${items.map((x) => {
    const w = Math.max(0.5, (100 * valor(x)) / m);
    const et = enlace ? `<a href="${enlace(x)}">${etiqueta(x)}</a>` : etiqueta(x);
    return `<li title="${h(texto(x).replace(/<[^>]+>/g, ""))}"><span class="b-et">${et}</span><span class="b-pista"><span class="b-barra" style="width:${w.toFixed(1)}%"></span></span><span class="b-v">${texto(x)}</span></li>`;
  }).join("")}</ul>`;
}

// Columnas por año (importe adjudicado) con tabla al lado
function columnasAnios(anios, idx, fmt) {
  const ys = Object.keys(anios).sort();
  if (!ys.length) return "";
  const m = Math.max(...ys.map((y) => anios[y][idx] || 0), 1);
  return `<div class="columnas" role="img" aria-label="Evolución por año">${ys.map((y) => {
    const v = anios[y][idx] || 0;
    return `<div class="col" title="${y}: ${h(fmt(v))}"><span class="col-v">${fmt(v)}</span><span class="col-barra" style="height:${Math.max(1, (100 * v) / m).toFixed(1)}%"></span><span class="col-et">${y}</span></div>`;
  }).join("")}</div>`;
}

function seccion(titulo, cuerpo, nota = "", id = "") {
  return `<section class="bloque"${id ? ` id="${id}"` : ""}><h2>${titulo}</h2>${nota ? `<p class="nota">${nota}</p>` : ""}${cuerpo}</section>`;
}

function migas(...partes) {
  return `<nav class="migas">${partes.map(([t, href]) => (href ? `<a href="${href}">${h(t)}</a>` : `<span>${h(t)}</span>`)).join(" › ")}</nav>`;
}

function avisoSinEstadisticas() {
  return '<p class="aviso-datos">Las estadísticas de adjudicaciones aparecerán cuando el ordenador que actualiza los datos haya descargado el histórico (la primera carga tarda unas horas).</p>';
}

// ---------- Buscador ----------
function buscar() {
  const f = leerFiltros();
  $("nFiltros").textContent = contarFiltrosActivos(f) || "";
  resultados = ordenar(filtrar(TODAS, f), f.orden);
  mostradas = 0;
  const n = resultados.length;
  $("contador").textContent = `${fmtNum.format(n)} licitaci${n === 1 ? "ón" : "ones"}`;
  const total = resultados.reduce((s, r) => s + (r._imp || 0), 0);
  const orgs = new Set(resultados.map((r) => r._orgSlug)).size;
  $("kpisBusqueda").innerHTML = n ? kpi("Licitaciones", num(n)) + kpi("Presupuesto total", eurCorto(total)) + kpi("Organismos", num(orgs)) + kpi("Importe medio", eurCorto(total / n)) : "";
  $("resultados").innerHTML = n ? cabeceraTabla() : '<p class="vacio">No hay licitaciones con estos filtros. Prueba a quitar alguno o cambia el estado a «Todas».</p>';
  pintarMas();
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v && !(k === "estado" && v === "plazo") && !(k === "orden" && v === "reciente")) p.set(k, v);
  const nuevo = "#/buscar" + (p.toString() ? "?" + p : "");
  if (location.hash !== nuevo) history.replaceState(null, "", nuevo);
}

function pintarMas() {
  $("resultados").insertAdjacentHTML("beforeend", resultados.slice(mostradas, mostradas + POR_PAGINA).map(filaLicitacion).join(""));
  mostradas = Math.min(mostradas + POR_PAGINA, resultados.length);
  $("btnVerMas").hidden = mostradas >= resultados.length;
  $("btnVerMas").textContent = `Ver más (${fmtNum.format(resultados.length - mostradas)} restantes)`;
}

function opciones(sel, pares) {
  for (const [v, t] of pares) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    sel.appendChild(o);
  }
}

function rellenarProvincias() {
  const ccaa = $("ccaa").value;
  const sel = $("provincia");
  const actual = sel.value;
  sel.innerHTML = '<option value="">Todas</option>';
  const provs = [...new Set(Object.values(PROVINCIAS).filter(([, c]) => !ccaa || c === ccaa).map(([p]) => p))].sort((a, b) => a.localeCompare(b, "es"));
  opciones(sel, provs.map((p) => [p, p]));
  if (provs.includes(actual)) sel.value = actual;
}

function iniciarSelectores() {
  opciones($("sector"), SECTORES.map(([s, n]) => [s, n]));
  opciones($("ccaa"), [...CCAA_LISTA.map((c) => [c, c]), ["Ámbito nacional", "Ámbito nacional"]]);
  rellenarProvincias();
  opciones($("tipo"), Object.entries(TIPOS).filter(([k]) => ["1", "2", "3", "22", "32", "7", "8", "50", "999"].includes(k)));
  opciones($("proc"), Object.entries(PROCEDIMIENTOS));
  opciones($("cpvDiv"), Object.entries(CPV_DIVISIONES).map(([k, v]) => [k, `${k} · ${v}`]));
}

// ---------- Favoritas ----------
function leerFavoritas() {
  try { return JSON.parse(localStorage.getItem(LS_FAV)) || {}; } catch { return {}; }
}
function limpiarParaGuardar(r) {
  const o = {};
  for (const [k, v] of Object.entries(r)) if (!k.startsWith("_")) o[k] = v;
  return o;
}
function alternarFavorita(clave, boton) {
  const f = leerFavoritas();
  if (f[clave]) delete f[clave];
  else if (POR_CLAVE.has(clave)) f[clave] = limpiarParaGuardar(POR_CLAVE.get(clave));
  else return;
  localStorage.setItem(LS_FAV, JSON.stringify(f));
  document.querySelectorAll(`[data-fav="${CSS.escape(clave)}"]`).forEach((b) => {
    b.textContent = f[clave] ? "★" : "☆";
    b.setAttribute("aria-pressed", String(!!f[clave]));
  });
  actualizarContadores();
}

function vistaFavoritas() {
  const favs = leerFavoritas();
  const lista = Object.entries(favs).map(([k, r]) => {
    if (POR_CLAVE.has(k)) return POR_CLAVE.get(k);
    const p = preparar({ ...r });
    POR_CLAVE.set(k, p);
    return p;
  });
  return `<h1 class="titular">Favoritas</h1><p class="nota">Las licitaciones que marques con ☆ se guardan en este dispositivo.</p>${tablaLicitaciones(ordenar(lista, "plazo"), "Aún no tienes favoritas.")}`;
}

// ---------- Búsquedas guardadas ----------
function leerAlertas() {
  try { return JSON.parse(localStorage.getItem(LS_ALERTAS)) || []; } catch { return []; }
}
function guardarAlertas(a) {
  localStorage.setItem(LS_ALERTAS, JSON.stringify(a));
}

function describir(f) {
  const partes = [];
  if (f.q) partes.push(`«${f.q}»`);
  if (f.sector) partes.push(SECTOR_POR_SLUG[f.sector]);
  if (f.provincia) partes.push(f.provincia);
  else if (f.ccaa) partes.push(f.ccaa);
  if (f.tipo) partes.push(TIPOS[f.tipo]);
  if (f.cpvDiv) partes.push(CPV_DIVISIONES[f.cpvDiv]);
  if (f.cpv) partes.push("CPV " + f.cpv);
  if (f.org) partes.push(f.org);
  if (f.impMin) partes.push("desde " + fmtEur.format(f.impMin));
  if (f.impMax) partes.push("hasta " + fmtEur.format(f.impMax));
  return partes.join(" · ") || "Todas las licitaciones abiertas";
}

function nuevasDe(alerta) {
  const f = { ...alerta.filtros, pubDias: "", finDesde: "", finHasta: "" };
  const vistas = new Set(alerta.vistas || []);
  return filtrar(TODAS, f).filter((r) => !vistas.has(r._key));
}

function vistaAlertas() {
  const alertas = leerAlertas();
  const items = alertas.map((a, i) => {
    const nuevas = TODAS.length ? nuevasDe(a).length : 0;
    return `<li class="alerta"><span class="nombre">${h(a.nombre)}<span class="desc">${h(describir(a.filtros))}</span></span>
      <span class="chip ${nuevas ? "aviso" : ""}">${nuevas ? nuevas + " nuevas" : "Sin novedades"}</span>
      <button class="boton" data-alerta-ver="${i}">Ver</button>
      <button class="boton secundario" data-alerta-borrar="${i}">Eliminar</button></li>`;
  });
  return `<h1 class="titular">Alertas</h1><p class="nota">Guarda una búsqueda desde «Filtros» en el buscador y aquí verás cuántas licitaciones nuevas hay desde la última vez que la abriste.</p>
    <ul class="alertas">${items.join("") || '<li class="vacio">No tienes búsquedas guardadas.</li>'}</ul>`;
}

function abrirAlerta(i) {
  const lista = leerAlertas();
  const f = { ...lista[i].filtros, pubDias: "", finDesde: "", finHasta: "" };
  lista[i].vistas = filtrar(TODAS, f).map((r) => r._key);
  guardarAlertas(lista);
  location.hash = enlaceBuscar(lista[i].filtros);
  actualizarContadores();
}

function guardarBusqueda() {
  const f = leerFiltros();
  const nombre = prompt("Nombre para esta búsqueda:", describir(f).slice(0, 60));
  if (!nombre) return;
  const lista = leerAlertas();
  const vistas = filtrar(TODAS, { ...f, pubDias: "", finDesde: "", finHasta: "" }).map((r) => r._key);
  lista.push({ nombre, filtros: f, vistas, creada: new Date().toISOString() });
  guardarAlertas(lista);
  actualizarContadores();
  $("btnGuardar").textContent = "Guardada ✓";
  setTimeout(() => ($("btnGuardar").textContent = "Guardar esta búsqueda"), 1800);
}

function actualizarContadores() {
  $("nFav").textContent = Object.keys(leerFavoritas()).length || "";
  const total = TODAS.length ? leerAlertas().reduce((s, a) => s + nuevasDe(a).length, 0) : 0;
  $("nNuevas").textContent = total || "";
}

// ---------- CSV ----------
function descargarCSV() {
  const cab = ["Estado", "Título", "Órgano", "Expediente", "Sector", "Tipo", "Procedimiento", "Importe sin IVA", "Fin de plazo", "Provincia", "CCAA", "CPV", "Publicada", "Adjudicataria", "Importe adjudicado", "Enlace"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = resultados.map((r) => [
    ESTADOS[r.st] || r.st, r.t, r.org, r.exp, SECTOR_POR_SLUG[r._sector], TIPOS[r.tipo] || r.tipo, PROCEDIMIENTOS[r.proc] || r.proc,
    r._imp != null ? String(r._imp).replace(".", ",") : "", r.fin, r._prov, r._ccaa, (r.cpv || []).join(" "), r.pub,
    (r.adj || []).join(" | "), r.impAdj != null ? String(r.impAdj).replace(".", ",") : "", r.url,
  ].map(esc).join(";"));
  const blob = new Blob(["﻿" + [cab.map(esc).join(";"), ...filas].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `licitaciones-${hoyISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Vistas ----------
function contarPor(lista, clave) {
  const m = new Map();
  for (const r of lista) {
    const k = typeof clave === "function" ? clave(r) : r[clave];
    if (!k) continue;
    const x = m.get(k) || { n: 0, imp: 0 };
    x.n++;
    x.imp += r._imp || 0;
    m.set(k, x);
  }
  return m;
}

function rankingEmpresasHTML(lista, modo) {
  const datos = lista.slice().sort((a, b) => (modo === "n" ? b[2] - a[2] : b[3] - a[3])).slice(0, 10);
  return barras(datos, {
    valor: (x) => (modo === "n" ? x[2] : x[3]),
    etiqueta: (x) => h(x[0]),
    texto: (x) => (modo === "n" ? `${num(x[2])} adj.` : eurCorto(x[3])),
    enlace: (x) => `#/empresa/${h(x[1])}`,
  });
}

function rankingOrganosHTML(lista) {
  return barras(lista.slice(0, 10), {
    valor: (x) => x[3], etiqueta: (x) => h(x[0]), texto: (x) => eurCorto(x[3]), enlace: (x) => `#/organismo/${h(x[1])}`,
  });
}

function filaAdjudicacion(x) {
  // [t, url, fecha, org, orgSlug, [[empresa, slug]], imp, baja, clave, sector, ccaa, presupuesto]
  const [t, , f, org, so, emp, imp, b, clave] = x;
  return `<li class="adj"><a class="titulo" href="#/licitacion/${encodeURIComponent(clave)}">${h(t || "(sin título)")}</a>
    <span class="sub"><a href="#/organismo/${h(so)}">${h(org)}</a> → ${emp.map(([n, s]) => `<a href="#/empresa/${h(s)}">${h(n)}</a>`).join(", ")}</span>
    <span class="adj-datos"><b>${eurCorto(imp)}</b>${b != null ? ` · baja ${pct(b)}` : ""} · ${fecha(f)}</span></li>`;
}

async function vistaInicio() {
  const hoy = hoyISO();
  const abiertas = TODAS.filter((r) => abierta(r, hoy));
  const hoyPub = TODAS.filter((r) => r._pub === hoy);
  // Si hoy no hay publicaciones (fin de semana), se usa el último día con publicaciones.
  // La fecha se calcula una sola vez: dentro del filtro bloqueaba la página varios minutos.
  const ultimoDia = hoyPub.length ? hoy : TODAS.reduce((m, x) => (x._pub && x._pub <= hoy && x._pub > m ? x._pub : m), "");
  const ref = hoyPub.length ? hoyPub : TODAS.filter((r) => r._pub === ultimoDia);
  const refFecha = hoyPub.length ? "hoy" : ref.length ? "el " + fecha(ref[0]._pub) : "";
  const porProc = [...contarPor(ref, (r) => PROCEDIMIENTOS[r.proc] || "Otros")].sort((a, b) => b[1].n - a[1].n).slice(0, 3);
  const semana = TODAS.filter((r) => r._pub >= haceDias(7)).length;
  const porSector = contarPor(abiertas, "_sector");
  const porCcaa = contarPor(abiertas, "_ccaa");
  const res = await cargarResumen();
  const g = res && res.global;

  const ultimas = ordenar(TODAS.filter((r) => ["PUB", "PRE"].includes(r.st)), "reciente").slice(0, 10);
  const ultAdj = res && res.ultAdj && res.ultAdj.length ? res.ultAdj.slice(0, 10) : null;

  const sinDatos = TODAS.length ? "" : '<p class="aviso-datos">Estamos cargando los datos: aparecerán en cuanto se complete la primera actualización.</p>';
  return `${sinDatos}
  <section class="portada">
    <h1>Todas las licitaciones públicas de España, en un solo sitio</h1>
    <p>Busca oportunidades, analiza quién contrata y quién gana, y guarda alertas. Datos abiertos actualizados varias veces al día.</p>
    <form class="hero-busca" id="heroBusca"><input name="q" type="search" placeholder="¿Qué buscas? Limpieza, asfaltado, software…" aria-label="Buscar licitaciones"><button class="boton">Buscar</button></form>
    <p class="prueba">Prueba: ${["limpieza viaria", "mantenimiento ascensores", "catering escolar", "alumbrado led", "seguridad privada"].map((q) => `<a href="${enlaceBuscar({ q })}">${q}</a>`).join(" · ")}</p>
  </section>

  <div class="kpis">
    ${kpi("Abiertas ahora", num(abiertas.length), `<a href="#/buscar">ver todas</a>`)}
    ${kpi("Presupuesto en plazo", eurCorto(abiertas.reduce((s, r) => s + (r._imp || 0), 0)), "sin IVA")}
    ${kpi("Publicadas " + (refFecha || "hoy"), "+" + num(ref.length), porProc.map(([p, x]) => `${x.n} ${h(p.toLowerCase())}`).join(", "))}
    ${kpi("Últimos 7 días", "+" + num(semana), "licitaciones publicadas")}
    ${g ? kpi("Adjudicado en 12 meses", eurCorto(g.impAdj), `${num(g.adj)} adjudicaciones · baja media ${pct(g.baja)}`) : ""}
  </div>

  <div class="dos">
    ${seccion("Licitaciones por sector", `<div class="losas">${SECTORES.map(([s, n]) => `<a class="losa" href="#/sector/${s}"><span>${h(n)}</span><b>${num((porSector.get(s) || { n: 0 }).n)}</b></a>`).join("")}</div>`, "Abiertas ahora en cada sector.")}
    ${seccion("Licitaciones por comunidad", `<div class="losas">${[...CCAA_LISTA, "Ámbito nacional"].map((c) => `<a class="losa" href="#/comunidad/${slug(c)}"><span>${h(c)}</span><b>${num((porCcaa.get(c) || { n: 0 }).n)}</b></a>`).join("")}</div>`, "Abiertas ahora en cada comunidad autónoma.")}
  </div>

  <section class="bloque">
    <div class="pestanas-int" role="tablist">
      <button role="tab" class="activa" data-panel="pUlt">Últimas licitaciones</button>
      <button role="tab" data-panel="pAdj">Últimas adjudicaciones</button>
    </div>
    <div id="pUlt" class="panel-int">${tablaLicitaciones(ultimas)}<p><a href="${enlaceBuscar({ orden: "reciente" })}">Ver todas las licitaciones →</a></p></div>
    <div id="pAdj" class="panel-int" hidden>${ultAdj ? `<ul class="lista-adj">${ultAdj.map(filaAdjudicacion).join("")}</ul>` : tablaLicitaciones(ordenar(TODAS.filter((r) => r.ad), "reciente").slice(0, 10), "Aún no hay adjudicaciones.")}</div>
  </section>

  ${g ? `<div class="dos">
    ${seccion("Quién cobra", `<div class="conmutador" data-ranking="emp"><button class="activa" data-modo="imp">Importe</button><button data-modo="n">Nº de adjudicaciones</button></div><div id="rankEmp">${rankingEmpresasHTML(g.emp, "imp")}</div><p><a href="#/empresas">Todas las empresas →</a></p>`, "Empresas con más importe adjudicado en los últimos 12 meses.")}
    ${seccion("Quién contrata", rankingOrganosHTML(g.org) + '<p><a href="#/organismos">Todos los organismos →</a></p>', "Organismos con más importe adjudicado en los últimos 12 meses.")}
  </div>` : avisoSinEstadisticas()}
  `;
}

async function vistaAmbito(tipo, s) {
  // tipo: "sector" | "comunidad"
  const esSector = tipo === "sector";
  const nombre = esSector ? SECTOR_POR_SLUG[s] : ccaaPorSlug(s);
  if (!nombre) return vistaNoEncontrada();
  const enAmbito = TODAS.filter((r) => (esSector ? r._sector === s : r._ccaa === nombre));
  const hoy = hoyISO();
  const abiertas = enAmbito.filter((r) => abierta(r, hoy));
  const ultimaPub = enAmbito.map((r) => r._pub).sort().pop();
  const res = await cargarResumen();
  const st = res && (esSector ? res.sectores[s] : res.ccaa[nombre]);
  const filtroBase = esSector ? { sector: s } : { ccaa: nombre };
  const recientes = ordenar(abiertas, "reciente").slice(0, 10);

  const reparto = esSector
    ? [...contarPor(abiertas, "_ccaa")].map(([c, x]) => ({ e: c, v: x.n, imp: x.imp, f: { ...filtroBase, ccaa: c } }))
    : [...contarPor(abiertas, "_sector")].map(([c, x]) => ({ e: SECTOR_POR_SLUG[c] || c, v: x.n, imp: x.imp, f: { ...filtroBase, sector: c } }));
  reparto.sort((a, b) => b.v - a.v);
  const porTipo = [...contarPor(abiertas, (r) => TIPOS[r.tipo] || "Otros")].map(([e, x]) => ({ e, v: x.n })).sort((a, b) => b.v - a.v);
  const provs = esSector ? [] : [...contarPor(abiertas, "_prov")].map(([e, x]) => ({ e, v: x.n, f: { ...filtroBase, provincia: e } })).sort((a, b) => b.v - a.v);

  const otros = esSector
    ? SECTORES.filter(([x]) => x !== s).map(([x, n]) => `<a href="#/sector/${x}">${h(n)}</a>`)
    : [...CCAA_LISTA, "Ámbito nacional"].filter((c) => c !== nombre).map((c) => `<a href="#/comunidad/${slug(c)}">${h(c)}</a>`);

  return `
  ${migas(["Inicio", "#/"], [esSector ? "Sectores" : "Comunidades", esSector ? "#/sectores" : "#/comunidades"], [nombre])}
  <h1 class="titular">Licitaciones ${esSector ? "de " + h(nombre.toLowerCase()) : "en " + h(nombre)}</h1>
  <div class="kpis">
    ${kpi("Abiertas ahora", num(abiertas.length), `<a href="${enlaceBuscar(filtroBase)}">ver en el buscador</a>`)}
    ${kpi("Presupuesto en plazo", eurCorto(abiertas.reduce((a, r) => a + (r._imp || 0), 0)))}
    ${st ? kpi("Presupuesto licitado (12 meses)", eurCorto(st.imp), `${num(st.lic)} licitaciones`) : ""}
    ${st ? kpi("Adjudicado (12 meses)", eurCorto(st.impAdj), `baja media ${pct(st.baja)} · ${st.nof ?? "—"} ofertas de media`) : ""}
    ${kpi("Última publicada", fecha(ultimaPub))}
  </div>
  ${seccion("Más recientes abiertas", tablaLicitaciones(recientes, "No hay licitaciones abiertas ahora mismo.") + `<p><a href="${enlaceBuscar(filtroBase)}">Ver las ${num(abiertas.length)} abiertas →</a></p>`)}
  <div class="dos">
    ${seccion(esSector ? "Por comunidad autónoma" : "Por sector", barras(reparto.slice(0, 12), { enlace: (x) => enlaceBuscar(x.f) }), "Licitaciones abiertas ahora.")}
    ${esSector ? seccion("Por tipo de contrato", barras(porTipo), "Licitaciones abiertas ahora.") : seccion("Por provincia", barras(provs, { enlace: (x) => enlaceBuscar(x.f) }), "Licitaciones abiertas ahora.")}
  </div>
  ${st ? `<div class="dos">
    ${seccion("Principales adjudicatarios", `<div id="rankEmp">${rankingEmpresasHTML(st.emp, "imp")}</div>`, "Últimos 12 meses, por importe adjudicado.")}
    ${seccion("Principales organismos", rankingOrganosHTML(st.org), "Últimos 12 meses, por importe adjudicado.")}
  </div>` : avisoSinEstadisticas()}
  ${seccion(esSector ? "Otros sectores" : "Otras comunidades", `<p class="nube">${otros.join("")}</p>`)}
  `;
}

function vistaListaAmbitos(tipo) {
  const esSector = tipo === "sectores";
  const abiertas = TODAS.filter((r) => abierta(r));
  const m = contarPor(abiertas, esSector ? "_sector" : "_ccaa");
  const lista = esSector ? SECTORES.map(([s, n]) => ({ e: n, s })) : [...CCAA_LISTA, "Ámbito nacional"].map((c) => ({ e: c, s: slug(c) }));
  lista.forEach((x) => { const k = esSector ? x.s : x.e; x.v = (m.get(k) || { n: 0 }).n; x.imp = (m.get(k) || { imp: 0 }).imp; });
  lista.sort((a, b) => b.v - a.v);
  return `${migas(["Inicio", "#/"], [esSector ? "Sectores" : "Comunidades"])}
    <h1 class="titular">${esSector ? "Licitaciones por sector" : "Licitaciones por comunidad autónoma"}</h1>
    <p class="nota">Licitaciones abiertas ahora${esSector ? ". Los sectores agrupan códigos CPV." : ", según el lugar de ejecución o la dirección del organismo."}</p>
    ${barras(lista, { enlace: (x) => `#/${esSector ? "sector" : "comunidad"}/${x.s}`, texto: (x) => `${num(x.v)} · ${eurCorto(x.imp)}` })}`;
}

function senalesHTML(f, esEmpresa) {
  const [una, conOf, neg, total] = f.sen || [0, 0, 0, 0];
  if (!total) return "";
  const conc = f.rel && f.rel.length ? f.rel[0][3] / (Object.values(f.anios).reduce((s, a) => s + a[2], 0) || 1) : null;
  const items = [
    ["Adjudicaciones con una sola oferta", conOf ? una / conOf : null, `${num(una)} de ${num(conOf)} con nº de ofertas conocido`, 0.3],
    ["Negociado sin publicidad", neg / total, `${num(neg)} de ${num(total)} adjudicaciones`, 0.2],
    ["Importe concentrado en el primer " + (esEmpresa ? "cliente" : "proveedor"), conc, f.rel && f.rel[0] ? h(f.rel[0][0]) : "", 0.5],
  ];
  return seccion("Señales a revisar", `<div class="senales">${items.map(([t, v, nota, umbral]) => `<div class="senal ${v != null && v >= umbral ? "alta" : ""}"><span class="kpi-et">${t}</span><span class="kpi-v">${pct(v)}</span><span class="kpi-n">${nota}</span></div>`).join("")}</div>`,
    "Indicadores para saber dónde mirar primero. Un valor alto no significa una irregularidad.");
}

function tablaAnios(anios, esEmpresa) {
  const ys = Object.keys(anios).sort();
  if (!ys.length) return "";
  const filas = [
    ...(esEmpresa ? [] : [["Licitaciones", (a) => num(a[0])]]),
    ["Adjudicaciones", (a) => num(a[1])],
    ["Importe adjudicado", (a) => eurCorto(a[2])],
    ["Baja media", (a) => pct(a[3])],
    ["Ofertas por licitación", (a) => (a[4] == null ? "—" : a[4].toLocaleString("es-ES"))],
  ];
  return `<div class="desliza"><table class="tabla"><thead><tr><th>Año</th>${ys.map((y) => `<th>${y}</th>`).join("")}</tr></thead>
    <tbody>${filas.map(([t, fn]) => `<tr><th>${t}</th>${ys.map((y) => `<td>${fn(anios[y])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function tablaCPV(cpv) {
  if (!cpv || !cpv.length) return '<p class="vacio">Sin datos.</p>';
  return `<div class="desliza"><table class="tabla"><thead><tr><th>CPV</th><th>Usos</th><th>Presupuesto total</th><th>Presupuesto medio</th><th>Baja media</th></tr></thead><tbody>
    ${cpv.map(([c, n, imp, b]) => `<tr><td><a href="${enlaceBuscar({ cpv: c, estado: "todas" })}">${h(c)}</a><small>${h(CPV_DIVISIONES[c.slice(0, 2)] || "")}</small></td><td>${num(n)}</td><td>${eurCorto(imp)}</td><td>${eurCorto(n ? imp / n : null)}</td><td>${pct(b)}</td></tr>`).join("")}
  </tbody></table></div>`;
}

const TRAMOS = ["0–5 %", "5–10 %", "10–20 %", "20–30 %", "más de 30 %"];

function bloqueBajas(f) {
  const total = (f.tramos || []).reduce((a, b) => a + b, 0);
  if (!total) return "";
  return seccion("Bajas", barras(f.tramos.map((v, i) => ({ e: TRAMOS[i], v })), { texto: (x) => `${num(x.v)} (${pct(x.v / total)})` }),
    `Número de adjudicaciones por tramo de baja. Baja media: <b>${pct(f.baja)}</b>.`);
}

function listaUltimasOrg(ult) {
  // [t, url, fecha, [[empresa, slug]], imp, baja, clave]
  return `<ul class="lista-adj">${ult.map(([t, , f, emp, imp, b, clave]) => `<li class="adj"><a class="titulo" href="#/licitacion/${encodeURIComponent(clave)}">${h(t || "(sin título)")}</a>
    <span class="sub">${emp.map(([n, s]) => `<a href="#/empresa/${h(s)}">${h(n)}</a>`).join(", ")}</span>
    <span class="adj-datos"><b>${eurCorto(imp)}</b>${b != null ? ` · baja ${pct(b)}` : ""} · ${fecha(f)}</span></li>`).join("")}</ul>`;
}

function listaUltimasEmp(ult) {
  // [t, url, fecha, org, orgSlug, imp, baja, clave]
  return `<ul class="lista-adj">${ult.map(([t, , f, org, so, imp, b, clave]) => `<li class="adj"><a class="titulo" href="#/licitacion/${encodeURIComponent(clave)}">${h(t || "(sin título)")}</a>
    <span class="sub"><a href="#/organismo/${h(so)}">${h(org)}</a></span>
    <span class="adj-datos"><b>${eurCorto(imp)}</b>${b != null ? ` · baja ${pct(b)}` : ""} · ${fecha(f)}</span></li>`).join("")}</ul>`;
}

function totales(anios) {
  return Object.values(anios || {}).reduce((t, a) => [t[0] + a[0], t[1] + a[1], t[2] + a[2]], [0, 0, 0]);
}

async function vistaOrganismo(s) {
  const f = await cargarFicha("organos", s);
  const propias = TODAS.filter((r) => r._orgSlug === s);
  const nombre = f ? f.n : propias[0] && propias[0].org;
  if (!nombre) return vistaNoEncontrada("No encontramos este organismo en los datos.");
  const abiertas = ordenar(propias.filter((r) => abierta(r)), "plazo");
  const recientes = ordenar(propias, "reciente").slice(0, 15);
  const [nLic, nAdj, impAdj] = f ? totales(f.anios) : [propias.length, 0, 0];
  const terr = f && f.terr[0] ? f.terr[0][0] : (propias[0] && (propias[0]._prov || propias[0]._ccaa)) || "";
  return `
  ${migas(["Inicio", "#/"], ["Organismos", "#/organismos"], [nombre])}
  <h1 class="titular">${h(nombre)}</h1>
  <p class="nota">${[terr, f && f.jer ? f.jer.join(" · ") : "", f && f.oid ? "Id. " + f.oid : ""].filter(Boolean).map(h).join(" · ")}</p>
  <nav class="indice-ficha"><a href="#/organismo/${h(s)}" data-ancla="licitaciones">Licitaciones</a><a href="#/organismo/${h(s)}" data-ancla="cpvs">CPVs</a><a href="#/organismo/${h(s)}" data-ancla="bajas">Bajas</a><a href="#/organismo/${h(s)}" data-ancla="proveedores">Adjudicatarios</a></nav>
  <div class="kpis">
    ${kpi("Abiertas ahora", num(abiertas.length), `<a href="${enlaceBuscar({ org: nombre })}">ver en el buscador</a>`)}
    ${f ? kpi("Licitaciones publicadas", num(nLic), "en el periodo con datos") : ""}
    ${f ? kpi("Adjudicaciones", num(nAdj)) : ""}
    ${f ? kpi("Importe adjudicado", eurCorto(impAdj)) : ""}
    ${f ? kpi("Baja media", pct(f.baja)) : ""}
  </div>
  ${f ? seccion("Resumen", columnasAnios(f.anios, 2, eurCorto) + tablaAnios(f.anios, false), "Importe adjudicado por año (sin IVA).") : avisoSinEstadisticas()}
  ${f ? `<div class="dos">${seccion("Sectores de sus contratos", barras(f.sect.map(([k, v]) => ({ e: SECTOR_POR_SLUG[k] || k, v, k })), { enlace: (x) => enlaceBuscar({ org: nombre, sector: x.k, estado: "todas" }) }))}${senalesHTML(f) || "<div></div>"}</div>` : ""}
  ${seccion("Licitaciones", abiertas.length ? tablaLicitaciones(abiertas.slice(0, 20)) : tablaLicitaciones(recientes, "No hay licitaciones recientes de este organismo."), abiertas.length ? "Abiertas ahora, por fecha de cierre." : "Las más recientes.", "licitaciones")}
  ${f ? seccion("CPVs habituales", tablaCPV(f.cpv), "Los códigos CPV de los contratos que adjudica, con su baja media.", "cpvs") : ""}
  ${f ? `<div id="bajas">${bloqueBajas(f)}</div>` : ""}
  ${f ? seccion("Principales adjudicatarios", tablaRel(f.rel, "empresa"), "Empresas que más importe han recibido de este organismo.", "proveedores") : ""}
  ${f && f.ult.length ? seccion("Últimas adjudicaciones", listaUltimasOrg(f.ult)) : ""}
  `;
}

function tablaRel(rel, tipo) {
  if (!rel || !rel.length) return '<p class="vacio">Sin datos.</p>';
  return `<div class="desliza"><table class="tabla"><thead><tr><th>${tipo === "empresa" ? "Empresa" : "Organismo"}</th><th>Adjudicaciones</th><th>Importe</th><th>Baja media</th></tr></thead><tbody>
    ${rel.map(([n, s, c, imp, b]) => `<tr><td><a href="#/${tipo === "empresa" ? "empresa" : "organismo"}/${h(s)}">${h(n)}</a></td><td>${num(c)}</td><td>${eurCorto(imp)}</td><td>${pct(b)}</td></tr>`).join("")}
  </tbody></table></div>`;
}

async function vistaEmpresa(s) {
  const f = await cargarFicha("empresas", s);
  const propias = TODAS.filter((r) => (r.ad || []).some(([n, nif]) => slugEmpresa(n, nif) === s));
  const nombre = f ? f.n : propias.length ? propias[0].ad.find(([n, nif]) => slugEmpresa(n, nif) === s)[0] : null;
  if (!nombre) return vistaNoEncontrada("No encontramos esta empresa en los datos.");
  const [, nAdj, impAdj] = f ? totales(f.anios) : [0, propias.length, propias.reduce((a, r) => a + (r.impAdj || 0), 0)];
  return `
  ${migas(["Inicio", "#/"], ["Empresas", "#/empresas"], [nombre])}
  <h1 class="titular">${h(nombre)}</h1>
  <p class="nota">${f && f.nif ? "NIF " + h(f.nif) + " · " : ""}Empresa adjudicataria</p>
  <div class="kpis">
    ${kpi("Adjudicaciones", num(nAdj))}
    ${kpi("Importe adjudicado", eurCorto(impAdj))}
    ${f ? kpi("Baja media", pct(f.baja)) : ""}
    ${f ? kpi("Organismos clientes", f.rel.length >= 15 ? "15 o más" : num(f.rel.length)) : ""}
  </div>
  ${f ? seccion("Resumen", columnasAnios(f.anios, 2, eurCorto) + tablaAnios(f.anios, true), "Importe adjudicado por año (sin IVA).") : avisoSinEstadisticas()}
  ${f ? `<div class="dos">
    ${seccion("Sectores", barras(f.sect.map(([k, v]) => ({ e: SECTOR_POR_SLUG[k] || k, v }))))}
    ${seccion("Dónde trabaja", barras(f.terr.map(([e, v]) => ({ e, v, s: slug(e) })), { enlace: (x) => `#/comunidad/${x.s}` }))}
  </div>` : ""}
  ${f ? seccion("Principales clientes", tablaRel(f.rel, "organismo"), "Organismos que más le han adjudicado.") : ""}
  ${f ? senalesHTML(f, true) : ""}
  ${f ? seccion("CPVs habituales", tablaCPV(f.cpv), "Los códigos CPV de los contratos que gana, con su baja media.") : ""}
  ${f ? bloqueBajas(f) : ""}
  ${f && f.ult.length ? seccion("Últimas adjudicaciones", listaUltimasEmp(f.ult)) : propias.length ? seccion("Adjudicaciones recientes", tablaLicitaciones(ordenar(propias, "reciente").slice(0, 20))) : ""}
  `;
}

async function vistaDirectorio(tipo, q = "") {
  const idx = await cargarIndice();
  const esOrg = tipo === "organismos";
  const titulo = esOrg ? "Organismos" : "Empresas adjudicatarias";
  let lista;
  if (idx) {
    lista = esOrg ? idx.o : idx.e;
  } else {
    // Sin histórico: se construye con las licitaciones cargadas
    const m = new Map();
    for (const r of TODAS) {
      if (esOrg) {
        const x = m.get(r._orgSlug) || [r._orgSlug, r.org, r._prov || r._ccaa, 0, 0];
        x[3]++;
        x[4] += r.impAdj || 0;
        m.set(r._orgSlug, x);
      } else {
        for (const [n, nif, imp] of r.ad || []) {
          const s = slugEmpresa(n, nif);
          const x = m.get(s) || [s, n, nif, 0, 0];
          x[3]++;
          x[4] += imp || 0;
          m.set(s, x);
        }
      }
    }
    lista = [...m.values()].sort((a, b) => (esOrg ? b[3] - a[3] : b[4] - a[4]));
  }
  return `${migas(["Inicio", "#/"], [titulo])}
    <h1 class="titular">${titulo}</h1>
    <p class="nota">${num(lista.length)} ${esOrg ? "organismos con licitaciones" : "empresas con adjudicaciones"} en los datos. ${esOrg ? "Ordenados por número de licitaciones." : "Ordenadas por importe adjudicado."}</p>
    <input type="search" id="dirQ" class="dir-q" placeholder="${esOrg ? "Ayuntamiento de…, Consejería…, Ministerio…" : "Nombre de la empresa o NIF"}" value="${h(q)}" aria-label="Filtrar">
    <div id="dirLista" data-tipo="${tipo}"></div>`;
}

let DIR_LISTA = [];
async function pintarDirectorio(tipo) {
  const idx = await cargarIndice();
  if (idx) DIR_LISTA = tipo === "organismos" ? idx.o : idx.e;
  const esOrg = tipo === "organismos";
  const q = normalizar($("dirQ").value).split(/\s+/).filter(Boolean);
  const lista = (DIR_LISTA.length ? DIR_LISTA : []).filter((x) => { const t = normalizar(x[1] + " " + x[2]); return q.every((p) => t.includes(p)); }).slice(0, 100);
  $("dirLista").innerHTML = lista.length
    ? `<div class="desliza"><table class="tabla"><thead><tr><th>${esOrg ? "Organismo" : "Empresa"}</th><th>${esOrg ? "Territorio" : "NIF"}</th><th>${esOrg ? "Licitaciones" : "Adjudicaciones"}</th><th>Importe adjudicado</th></tr></thead><tbody>
      ${lista.map(([s, n, x, c, imp]) => `<tr><td><a href="#/${esOrg ? "organismo" : "empresa"}/${h(s)}">${h(n)}</a></td><td>${h(x)}</td><td>${num(c)}</td><td>${eurCorto(imp)}</td></tr>`).join("")}
      </tbody></table></div>${lista.length === 100 ? '<p class="nota">Se muestran los 100 primeros. Escribe para afinar.</p>' : ""}`
    : '<p class="vacio">Nada coincide con la búsqueda.</p>';
}

async function vistaLicitacion(clave) {
  let r = POR_CLAVE.get(clave);
  let parcial = false;
  if (!r) {
    // Licitación que ya no está en el fichero de abiertas: buscar en las últimas adjudicaciones
    const res = await cargarResumen();
    const x = res && res.ultAdj.find((a) => a[8] === clave);
    if (!x) return vistaNoEncontrada("Esta licitación ya no está en los datos recientes. Puedes consultarla en la Plataforma de Contratación.");
    const [t, url, f, org, , emp, imp, , , , , presupuesto] = x;
    r = preparar({ src: clave.split(":")[0], id: clave.split(":").slice(1).join(":"), t, url, org, imp: presupuesto, impAdj: imp, fadj: f, st: "ADJ", ad: emp.map(([n, s]) => [n, s, null]) });
    parcial = true;
  }
  const fav = !!leerFavoritas()[r._key];
  const b = bajaDe(r);
  const div = (r.cpv || []).map((c) => `<a href="${enlaceBuscar({ cpv: c, estado: "todas" })}">${h(c)}</a> <small>${h(CPV_DIVISIONES[c.slice(0, 2)] || "")}</small>`).join("<br>");
  const dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : "");
  const similares = TODAS.filter((x) => x !== r && abierta(x) && x._sector === r._sector && x._ccaa === r._ccaa).slice(0, 5);
  return `
  ${migas(["Inicio", "#/"], [SECTOR_POR_SLUG[r._sector] || "Licitaciones", "#/sector/" + r._sector], ["Licitación"])}
  <article class="ficha-lic">
    <div class="etiquetas">${estadoHTML(r)}${TIPOS[r.tipo] ? `<span class="tag">${h(TIPOS[r.tipo])}</span>` : ""}<button class="fav" type="button" data-fav="${h(r._key)}" aria-pressed="${fav}" aria-label="Marcar como favorita">${fav ? "★" : "☆"}</button></div>
    <h1 class="titular">${h(r.t || "(sin título)")}</h1>
    <p class="sub"><a href="#/organismo/${h(r._orgSlug)}">${h(r.org || "")}</a>${r.exp ? " · Expediente " + h(r.exp) : ""}</p>
    <div class="kpis">
      ${kpi("Presupuesto base (sin IVA)", r._imp != null ? fmtEur.format(r._imp) : "—")}
      ${r.st === "PUB" ? kpi("Fin de plazo", plazoHTML(r)) : ""}
      ${r.impAdj ? kpi("Importe adjudicado", fmtEur.format(r.impAdj), b != null ? "baja " + pct(b) : "") : ""}
      ${r.nof ? kpi("Ofertas recibidas", num(r.nof)) : ""}
    </div>
    ${r.ad && r.ad.length ? seccion("Adjudicación", `<ul class="lista-emp">${r.ad.map(([n, nif, imp]) => `<li><a href="#/empresa/${h(parcial ? nif : slugEmpresa(n, nif))}">${h(n)}</a>${!parcial && nif ? ` <small>${h(nif)}</small>` : ""}${imp ? ` · ${fmtEur.format(imp)}` : ""}</li>`).join("")}</ul>${r.fadj ? `<p class="nota">Adjudicada el ${fecha(r.fadj)}.</p>` : ""}`) : ""}
    ${parcial ? "" : seccion("Datos del contrato", `<dl class="datos">
      ${dato("Procedimiento", h(PROCEDIMIENTOS[r.proc] || ""))}
      ${dato("Tramitación", r.urg === "2" ? "Urgente" : r.urg === "3" ? "Emergencia" : "")}
      ${dato("Valor estimado", r.vest ? fmtEur.format(r.vest) : "")}
      ${dato("Lugar de ejecución", h([r.lug, r._prov, r._ccaa].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ")))}
      ${dato("Duración", h((r.dur || "").replace("MON", "meses").replace("ANN", "años").replace("DAY", "días")))}
      ${dato("Lotes", r.lotes ? num(r.lotes) : "")}
      ${dato("Publicada", r.pub ? fecha(r.pub) : "")}
      ${dato("Última actualización", r.upd ? fecha(r.upd) : "")}
      ${dato("Sector", `<a href="#/sector/${r._sector}">${h(SECTOR_POR_SLUG[r._sector] || "")}</a>`)}
      ${dato("CPV", div)}
    </dl>`)}
    ${r.url ? `<p><a class="boton" href="${h(r.url)}" target="_blank" rel="noopener">Ver pliegos y documentos en la Plataforma</a></p>` : ""}
  </article>
  ${similares.length ? seccion("Licitaciones parecidas abiertas", tablaLicitaciones(similares), "Mismo sector y comunidad.") : ""}
  `;
}

function vistaNoEncontrada(msg = "No hemos encontrado esta página.") {
  return `<div class="vacio"><p>${h(msg)}</p><p><a href="#/">Volver al inicio</a></p></div>`;
}

// ---------- Enrutado ----------
function rutaActual() {
  const [ruta, qs] = location.hash.replace(/^#\/?/, "").split("?");
  const [seccion, ...resto] = ruta.split("/");
  return { seccion: seccion || "inicio", param: decodeURIComponent(resto.join("/")), qs: new URLSearchParams(qs || "") };
}

let token = 0;
async function enrutar() {
  const { seccion, param, qs } = rutaActual();
  const mio = ++token;
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("activa", a.dataset.ruta.split(" ").includes(seccion)));
  $("nav").classList.remove("abierto");
  $("btnMenu").setAttribute("aria-expanded", "false");

  if (seccion === "buscar") {
    $("vista").hidden = true;
    $("buscar").hidden = false;
    const f = Object.fromEntries(qs);
    const actual = leerFiltros();
    const cambia = CAMPOS_FILTRO.some((k) => (f[k] || "") !== (actual[k] || "") && !(k === "estado" && !f[k] && actual[k] === "plazo") && !(k === "orden" && !f[k] && actual[k] === "reciente"));
    if (cambia) {
      aplicarFiltrosAlFormulario(f);
      if (contarFiltrosActivos(leerFiltros())) { $("panel").hidden = false; $("btnMas").setAttribute("aria-expanded", "true"); }
    }
    if (cambia || !resultados.length) buscar();
    document.title = "Buscar · Licitaciones España";
    return;
  }
  $("buscar").hidden = true;
  $("vista").hidden = false;
  $("vista").innerHTML = '<p class="cargando">Cargando…</p>';
  let html;
  switch (seccion) {
    case "inicio": html = await vistaInicio(); break;
    case "sectores": case "comunidades": html = vistaListaAmbitos(seccion); break;
    case "sector": html = await vistaAmbito("sector", param); break;
    case "comunidad": html = await vistaAmbito("comunidad", param); break;
    case "organismo": html = await vistaOrganismo(param); break;
    case "empresa": html = await vistaEmpresa(param); break;
    case "organismos": case "empresas": html = await vistaDirectorio(seccion, qs.get("q") || ""); break;
    case "licitacion": html = await vistaLicitacion(param); break;
    case "favoritas": html = vistaFavoritas(); break;
    case "alertas": html = vistaAlertas(); break;
    default: html = vistaNoEncontrada();
  }
  if (mio !== token) return;
  $("vista").innerHTML = html;
  const h1 = $("vista").querySelector("h1");
  document.title = (h1 && seccion !== "inicio" ? h1.textContent.trim() + " · " : "") + "Licitaciones España";
  if (seccion === "organismos" || seccion === "empresas") pintarDirectorio(seccion);
  window.scrollTo(0, 0);
}

// Delegación de eventos para las vistas generadas
function iniciarEventosVista() {
  document.addEventListener("click", async (e) => {
    const fav = e.target.closest("[data-fav]");
    if (fav) { e.preventDefault(); alternarFavorita(fav.dataset.fav, fav); return; }
    const tab = e.target.closest(".pestanas-int button");
    if (tab) {
      tab.parentElement.querySelectorAll("button").forEach((b) => b.classList.toggle("activa", b === tab));
      tab.closest(".bloque").querySelectorAll(".panel-int").forEach((p) => (p.hidden = p.id !== tab.dataset.panel));
      return;
    }
    const modo = e.target.closest(".conmutador button");
    if (modo) {
      modo.parentElement.querySelectorAll("button").forEach((b) => b.classList.toggle("activa", b === modo));
      const res = await cargarResumen();
      $("rankEmp").innerHTML = rankingEmpresasHTML(res.global.emp, modo.dataset.modo);
      return;
    }
    const ancla = e.target.closest("[data-ancla]");
    if (ancla) { e.preventDefault(); const d = $(ancla.dataset.ancla); if (d) d.scrollIntoView({ behavior: "smooth" }); return; }
    const ver = e.target.closest("[data-alerta-ver]");
    if (ver) { abrirAlerta(Number(ver.dataset.alertaVer)); return; }
    const borrar = e.target.closest("[data-alerta-borrar]");
    if (borrar) {
      const lista = leerAlertas();
      lista.splice(Number(borrar.dataset.alertaBorrar), 1);
      guardarAlertas(lista);
      $("vista").innerHTML = vistaAlertas();
      actualizarContadores();
    }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id === "heroBusca") {
      e.preventDefault();
      location.hash = enlaceBuscar({ q: new FormData(e.target).get("q") });
    }
  });
  const dir = debounce(() => { const t = $("dirLista"); if (t) pintarDirectorio(t.dataset.tipo); }, 150);
  document.addEventListener("input", (e) => { if (e.target.id === "dirQ") dir(); });
}

// ---------- Arranque ----------
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

async function cargarDatos() {
  try {
    const r = await fetch("data/licitaciones.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    const datos = await r.json();
    TODAS = datos.items.map(preparar);
    POR_CLAVE = new Map(TODAS.map((x) => [x._key, x]));
    GENERADO = datos.generado;
    $("generado").textContent = new Date(datos.generado).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
  } catch (e) {
    $("contador").textContent = "No se han podido cargar los datos. Comprueba tu conexión y recarga la página.";
    $("vista").innerHTML = '<p class="aviso-datos">Todavía no hay datos publicados o no se han podido cargar. Comprueba tu conexión y recarga la página.</p>';
  }
  cargarResumen().then((res) => {
    if (res) $("generadoRes").textContent = new Date(res.generado).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
  });
}

async function iniciar() {
  const cat = await fetch("catalogos.json").then((r) => r.json());
  prepararCatalogos(cat);
  iniciarSelectores();
  const relanzar = debounce(buscar, 200);
  $("filtros").addEventListener("input", (e) => {
    if (e.target.id === "ccaa") rellenarProvincias();
    relanzar();
  });
  $("filtros").addEventListener("submit", (e) => { e.preventDefault(); buscar(); });
  $("orden").addEventListener("change", buscar);
  $("btnMas").addEventListener("click", () => {
    const p = $("panel");
    p.hidden = !p.hidden;
    $("btnMas").setAttribute("aria-expanded", String(!p.hidden));
  });
  $("btnLimpiar").addEventListener("click", () => { $("filtros").reset(); rellenarProvincias(); buscar(); });
  $("btnGuardar").addEventListener("click", guardarBusqueda);
  $("btnVerMas").addEventListener("click", pintarMas);
  $("btnCsv").addEventListener("click", descargarCSV);
  $("btnMenu").addEventListener("click", () => {
    const abierto = $("nav").classList.toggle("abierto");
    $("btnMenu").setAttribute("aria-expanded", String(abierto));
  });
  iniciarEventosVista();

  // Enlaces antiguos con ?q=… (versión anterior): se pasan al buscador
  if (location.search && !location.hash) {
    history.replaceState(null, "", location.pathname + "#/buscar" + location.search);
  }
  await cargarDatos();
  actualizarContadores();
  window.addEventListener("hashchange", enrutar);
  enrutar();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

iniciar();
