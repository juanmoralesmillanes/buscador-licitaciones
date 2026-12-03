"use strict";

const $ = (id) => document.getElementById(id);
const POR_PAGINA = 40;
const LS_FAV = "lic.favoritas";
const LS_ALERTAS = "lic.alertas";

let TODAS = [];
let resultados = [];
let mostradas = 0;

const fmtEur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmtFecha = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

function normalizar(s) {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function hoyISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// ---------- Preparación de datos ----------
function preparar(r) {
  let pref = null;
  if (r.nuts && NUTS3[r.nuts.slice(0, 5)]) pref = NUTS3[r.nuts.slice(0, 5)];
  if (!pref && r.cp && /^\d{5}$/.test(r.cp) && PROVINCIAS[r.cp.slice(0, 2)]) pref = r.cp.slice(0, 2);
  r._prov = pref ? PROVINCIAS[pref][0] : "";
  r._ccaa = pref ? PROVINCIAS[pref][1] : (r.nuts && NUTS2_CCAA[r.nuts.slice(0, 4)]) || "";
  if (!r._prov && !r._ccaa && r.nuts === "ES") r._ccaa = "Ámbito nacional";
  r._imp = r.imp ?? r.vest ?? r.impT ?? null;
  r._txt = normalizar([r.t, r.org, r.exp, r.lug, r.city, (r.adj || []).join(" ")].join(" "));
  r._org = normalizar([r.org, ...(r.jer || [])].join(" "));
  r._key = r.src + ":" + r.id;
  return r;
}

// ---------- Filtros ----------
function leerFiltros() {
  return {
    q: $("q").value.trim(),
    estado: $("estado").value,
    ccaa: $("ccaa").value,
    provincia: $("provincia").value,
    tipo: $("tipo").value,
    cpvDiv: $("cpvDiv").value,
    cpv: $("cpv").value.trim(),
    proc: $("proc").value,
    org: $("org").value.trim(),
    impMin: $("impMin").value,
    impMax: $("impMax").value,
    finDesde: $("finDesde").value,
    finHasta: $("finHasta").value,
    pubDias: $("pubDias").value,
    orden: $("orden").value,
  };
}

function aplicarFiltrosAlFormulario(f) {
  for (const [k, v] of Object.entries(f)) {
    if ($(k)) $(k).value = v ?? "";
  }
  if (!f.estado) $("estado").value = "plazo";
  if (!f.orden) $("orden").value = "reciente";
  rellenarProvincias();
  if (f.provincia) $("provincia").value = f.provincia;
}

function contarFiltrosActivos(f) {
  let n = 0;
  for (const k of ["ccaa", "provincia", "tipo", "cpvDiv", "cpv", "proc", "org", "impMin", "impMax", "finDesde", "finHasta", "pubDias"]) {
    if (f[k]) n++;
  }
  if (f.estado && f.estado !== "plazo") n++;
  return n;
}

function filtrar(lista, f) {
  const hoy = hoyISO();
  const palabras = normalizar(f.q).split(/\s+/).filter(Boolean);
  const orgQ = normalizar(f.org);
  const cpvs = f.cpv.split(/[,\s;]+/).map((s) => s.replace(/\D/g, "")).filter(Boolean);
  const impMin = f.impMin ? Number(f.impMin) : null;
  const impMax = f.impMax ? Number(f.impMax) : null;
  let pubDesde = null;
  if (f.pubDias) {
    const d = new Date(Date.now() - Number(f.pubDias) * 86400000);
    pubDesde = d.toISOString().slice(0, 10);
  }
  return lista.filter((r) => {
    switch (f.estado) {
      case "plazo":
        if (r.st !== "PUB") return false;
        if (r.fin && r.fin.slice(0, 10) < hoy) return false;
        break;
      case "activas":
        if (!["PUB", "EV", "PRE"].includes(r.st)) return false;
        break;
      case "adjudicadas":
        if (!["ADJ", "RES"].includes(r.st)) return false;
        break;
    }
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
    if (pubDesde && (r.pub || (r.upd || "").slice(0, 10)) < pubDesde) return false;
    if (orgQ && !r._org.includes(orgQ)) return false;
    for (const p of palabras) if (!r._txt.includes(p)) return false;
    return true;
  });
}

function ordenar(lista, orden) {
  const fechaPub = (r) => r.pub || (r.upd || "").slice(0, 10);
  const c = {
    reciente: (a, b) => (fechaPub(b)).localeCompare(fechaPub(a)) || (b.upd || "").localeCompare(a.upd || ""),
    plazo: (a, b) => (a.fin || "9999").localeCompare(b.fin || "9999"),
    importeDesc: (a, b) => (b._imp ?? -1) - (a._imp ?? -1),
    importeAsc: (a, b) => (a._imp ?? Infinity) - (b._imp ?? Infinity),
  }[orden] || (() => 0);
  return lista.slice().sort(c);
}

// ---------- Pintado ----------
function textoPlazo(r) {
  if (!r.fin) return { t: "—", urgente: false };
  const [d, h] = r.fin.split("T");
  const fecha = new Date(d + "T00:00:00");
  const dias = Math.round((fecha - new Date(hoyISO() + "T00:00:00")) / 86400000);
  let t = fmtFecha.format(fecha) + (h ? " " + h : "");
  if (r.st === "PUB") {
    if (dias === 0) t += " (hoy)";
    else if (dias === 1) t += " (mañana)";
    else if (dias > 1) t += ` (${dias} días)`;
  }
  return { t, urgente: r.st === "PUB" && dias >= 0 && dias <= 3 };
}

function pintarItem(r) {
  const n = $("tplItem").content.firstElementChild.cloneNode(true);
  const est = n.querySelector(".estado");
  est.textContent = ESTADOS[r.st] || r.st || "";
  est.classList.add(r.st || "x");
  n.querySelector(".tipo").textContent = TIPOS[r.tipo] || "";
  if (!TIPOS[r.tipo]) n.querySelector(".tipo").remove();
  const a = n.querySelector(".titulo");
  a.textContent = r.t || "(sin título)";
  if (r.url) a.href = r.url;
  n.querySelector(".organo").textContent = [r.org, r.exp ? "Exp. " + r.exp : ""].filter(Boolean).join(" · ");
  n.querySelector(".importe").textContent = r._imp != null ? fmtEur.format(r._imp) : "—";
  const p = textoPlazo(r);
  const pd = n.querySelector(".plazo");
  pd.textContent = p.t;
  if (p.urgente) pd.classList.add("urgente");
  n.querySelector(".lugar").textContent = [r.lug && r.lug !== r._prov ? r.lug : "", r._prov || r._ccaa].filter(Boolean).join(", ") || "—";
  const cpvTxt = (r.cpv || []).slice(0, 3).map((c) => c).join(", ");
  const div = r.cpv && r.cpv[0] ? CPV_DIVISIONES[r.cpv[0].slice(0, 2)] : "";
  n.querySelector(".cpv").textContent = cpvTxt ? `${cpvTxt}${div ? " · " + div : ""}` : "—";
  const extra = [];
  if (PROCEDIMIENTOS[r.proc]) extra.push("Procedimiento " + PROCEDIMIENTOS[r.proc].toLowerCase());
  if (r.lotes) extra.push(`${r.lotes} lotes`);
  if (r.dur) extra.push("Duración " + r.dur.replace("MON", "meses").replace("ANN", "años").replace("DAY", "días"));
  if (r.adj) extra.push("Adjudicataria: " + r.adj.join(", ") + (r.impAdj ? ` (${fmtEur.format(r.impAdj)})` : ""));
  if (r.pub) extra.push("Publicada " + fmtFecha.format(new Date(r.pub + "T00:00:00")));
  n.querySelector(".extra").textContent = extra.join(" · ");
  const fav = n.querySelector(".fav");
  const favs = leerFavoritas();
  const marcar = (on) => {
    fav.textContent = on ? "★" : "☆";
    fav.setAttribute("aria-pressed", on ? "true" : "false");
  };
  marcar(!!favs[r._key]);
  fav.addEventListener("click", () => {
    const f = leerFavoritas();
    if (f[r._key]) delete f[r._key];
    else f[r._key] = limpiarParaGuardar(r);
    localStorage.setItem(LS_FAV, JSON.stringify(f));
    marcar(!!f[r._key]);
    actualizarContadores();
  });
  return n;
}

function limpiarParaGuardar(r) {
  const o = {};
  for (const [k, v] of Object.entries(r)) if (!k.startsWith("_")) o[k] = v;
  return o;
}

function buscar() {
  const f = leerFiltros();
  $("nFiltros").textContent = contarFiltrosActivos(f) || "";
  resultados = ordenar(filtrar(TODAS, f), f.orden);
  mostradas = 0;
  $("resultados").innerHTML = "";
  const n = resultados.length;
  $("contador").textContent = `${n.toLocaleString("es-ES")} licitaci${n === 1 ? "ón" : "ones"}`;
  if (!n) {
    $("resultados").innerHTML = '<li class="vacio">No hay licitaciones con estos filtros. Prueba a quitar alguno o cambia el estado a «Todas».</li>';
  }
  pintarMas();
  guardarEnURL(f);
}

function pintarMas() {
  const frag = document.createDocumentFragment();
  for (const r of resultados.slice(mostradas, mostradas + POR_PAGINA)) frag.appendChild(pintarItem(r));
  $("resultados").appendChild(frag);
  mostradas = Math.min(mostradas + POR_PAGINA, resultados.length);
  $("btnVerMas").hidden = mostradas >= resultados.length;
  $("btnVerMas").textContent = `Ver más (${(resultados.length - mostradas).toLocaleString("es-ES")} restantes)`;
}

// ---------- URL (para compartir una búsqueda) ----------
function guardarEnURL(f) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v && !(k === "estado" && v === "plazo") && !(k === "orden" && v === "reciente")) p.set(k, v);
  }
  const s = p.toString();
  history.replaceState(null, "", s ? "?" + s : location.pathname);
}

function leerDeURL() {
  const p = new URLSearchParams(location.search);
  const f = {};
  for (const [k, v] of p) f[k] = v;
  return f;
}

// ---------- Selectores ----------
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
  const ccaas = [...new Set(Object.values(PROVINCIAS).map(([, c]) => c))].sort((a, b) => a.localeCompare(b, "es"));
  opciones($("ccaa"), [...ccaas.map((c) => [c, c]), ["Ámbito nacional", "Ámbito nacional"]]);
  rellenarProvincias();
  opciones($("tipo"), Object.entries(TIPOS).filter(([k]) => ["1", "2", "3", "22", "32", "7", "8", "50", "999"].includes(k)));
  opciones($("proc"), Object.entries(PROCEDIMIENTOS));
  opciones($("cpvDiv"), Object.entries(CPV_DIVISIONES).map(([k, v]) => [k, `${k} · ${v}`]));
}

// ---------- Favoritas ----------
function leerFavoritas() {
  try { return JSON.parse(localStorage.getItem(LS_FAV)) || {}; } catch { return {}; }
}

function pintarFavoritas() {
  const favs = leerFavoritas();
  const actuales = new Map(TODAS.map((r) => [r._key, r]));
  const lista = Object.entries(favs).map(([k, r]) => actuales.get(k) || preparar({ ...r }));
  const ol = $("listaFav");
  ol.innerHTML = "";
  if (!lista.length) {
    ol.innerHTML = '<li class="vacio">Aún no tienes favoritas.</li>';
    return;
  }
  for (const r of ordenar(lista, "plazo")) ol.appendChild(pintarItem(r));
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
  const lista = filtrar(TODAS, f);
  const vistas = new Set(alerta.vistas || []);
  return lista.filter((r) => !vistas.has(r._key));
}

function pintarAlertas() {
  const ul = $("listaAlertas");
  ul.innerHTML = "";
  const alertas = leerAlertas();
  if (!alertas.length) {
    ul.innerHTML = '<li class="vacio">No tienes búsquedas guardadas.</li>';
    return;
  }
  alertas.forEach((a, i) => {
    const li = document.createElement("li");
    li.className = "alerta";
    const nuevas = TODAS.length ? nuevasDe(a).length : 0;
    const nom = document.createElement("span");
    nom.className = "nombre";
    nom.textContent = a.nombre;
    const desc = document.createElement("span");
    desc.className = "desc";
    desc.textContent = describir(a.filtros);
    nom.appendChild(desc);
    const chip = document.createElement("span");
    chip.className = "chip" + (nuevas ? " aviso" : "");
    chip.textContent = nuevas ? `${nuevas} nuevas` : "Sin novedades";
    const abrir = document.createElement("button");
    abrir.className = "boton";
    abrir.textContent = "Ver";
    abrir.addEventListener("click", () => {
      const lista = leerAlertas();
      const f = { ...lista[i].filtros, pubDias: "", finDesde: "", finHasta: "" };
      lista[i].vistas = filtrar(TODAS, f).map((r) => r._key);
      guardarAlertas(lista);
      aplicarFiltrosAlFormulario(lista[i].filtros);
      cambiarVista("buscar");
      buscar();
      actualizarContadores();
    });
    const borrar = document.createElement("button");
    borrar.className = "boton secundario";
    borrar.textContent = "Eliminar";
    borrar.addEventListener("click", () => {
      const lista = leerAlertas();
      lista.splice(i, 1);
      guardarAlertas(lista);
      pintarAlertas();
      actualizarContadores();
    });
    li.append(nom, chip, abrir, borrar);
    ul.appendChild(li);
  });
}

function guardarBusqueda() {
  const f = leerFiltros();
  const sugerido = describir(f);
  const nombre = prompt("Nombre para esta búsqueda:", sugerido.slice(0, 60));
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
  const cab = ["Estado", "Título", "Órgano", "Expediente", "Tipo", "Procedimiento", "Importe sin IVA", "Fin de plazo", "Provincia", "CCAA", "CPV", "Publicada", "Enlace"];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = resultados.map((r) => [
    ESTADOS[r.st] || r.st, r.t, r.org, r.exp, TIPOS[r.tipo] || r.tipo, PROCEDIMIENTOS[r.proc] || r.proc,
    r._imp != null ? String(r._imp).replace(".", ",") : "", r.fin, r._prov, r._ccaa, (r.cpv || []).join(" "), r.pub, r.url,
  ].map(esc).join(";"));
  const blob = new Blob(["﻿" + [cab.map(esc).join(";"), ...filas].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `licitaciones-${hoyISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Navegación ----------
function cambiarVista(v) {
  document.querySelectorAll(".vista").forEach((s) => (s.hidden = s.id !== v));
  document.querySelectorAll(".pestana").forEach((b) => b.classList.toggle("activa", b.dataset.vista === v));
  if (v === "favoritas") pintarFavoritas();
  if (v === "alertas") pintarAlertas();
  window.scrollTo(0, 0);
}

// ---------- Arranque ----------
async function cargar() {
  try {
    const r = await fetch("data/licitaciones.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    const datos = await r.json();
    TODAS = datos.items.map(preparar);
    $("generado").textContent = new Date(datos.generado).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
  } catch (e) {
    $("contador").textContent = "No se han podido cargar los datos. Comprueba tu conexión y recarga la página.";
    return;
  }
  buscar();
  actualizarContadores();
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

function iniciar() {
  iniciarSelectores();
  const desdeURL = leerDeURL();
  if (Object.keys(desdeURL).length) {
    aplicarFiltrosAlFormulario(desdeURL);
    if (contarFiltrosActivos(leerFiltros())) {
      $("panel").hidden = false;
      $("btnMas").setAttribute("aria-expanded", "true");
    }
  }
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
  $("btnLimpiar").addEventListener("click", () => {
    $("filtros").reset();
    rellenarProvincias();
    buscar();
  });
  $("btnGuardar").addEventListener("click", guardarBusqueda);
  $("btnVerMas").addEventListener("click", pintarMas);
  $("btnCsv").addEventListener("click", descargarCSV);
  document.querySelectorAll(".pestana").forEach((b) => b.addEventListener("click", () => cambiarVista(b.dataset.vista)));
  cargar();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

iniciar();
