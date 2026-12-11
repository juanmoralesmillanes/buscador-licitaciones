# Licitaciones España

Buscador de licitaciones públicas de toda España, instalable en móvil, tablet y ordenador (PWA).

- **Datos**: datos abiertos de la Plataforma de Contratación del Sector Público (PLACSP), que incluye los perfiles de contratante alojados en ella y las plataformas autonómicas agregadas (Madrid, Cataluña, Euskadi, Andalucía, Galicia, Navarra, La Rioja…).
- **Actualización**: la Plataforma bloquea los servidores de GitHub, así que la descarga se hace desde un Mac: `scripts/actualizar_mac.sh` (lanzado por launchd cada 3 horas con `scripts/es.licitaciones.actualizar.plist`) ejecuta `scripts/actualizar.py` y sube el JSON a la rama `datos`. Cada subida dispara la Action que publica la web en GitHub Pages.
- **Web** (`site/`):
  - Portada con buscador, indicadores del día (abiertas, publicadas hoy por procedimiento, adjudicado en 12 meses), sectores, comunidades, últimas licitaciones y adjudicaciones, y rankings de «quién cobra» y «quién contrata».
  - Páginas por **sector** y por **comunidad autónoma** con indicadores, reparto y principales organismos y adjudicatarios.
  - **Ficha de licitación**, **ficha de organismo** (resumen anual, sectores, CPV habituales con baja media, bajas por tramo, principales adjudicatarios, señales a revisar) y **ficha de empresa** (clientes, sectores, territorio, CPV, bajas).
  - Directorios de organismos y empresas con buscador.
  - Buscador con filtros (texto, estado, sector, comunidad, provincia, tipo, CPV, procedimiento, órgano, importe, fechas), favoritas, búsquedas guardadas con aviso de novedades y descarga en CSV. Funciona sin conexión con los últimos datos.

## Datos que se publican (rama `datos`)
| Fichero | Contenido |
|---|---|
| `licitaciones.json` | Licitaciones abiertas y las cerradas de los últimos 30 días (buscador) |
| `resumen.json` | Indicadores de 12 meses por sector, comunidad y global, y últimas adjudicaciones |
| `indice.json` | Listado de organismos y empresas |
| `organos/XX.json`, `empresas/XX.json` | Fichas, repartidas en 256 ficheros por un hash del identificador |

El histórico completo (`historico.json`, por defecto 24 meses, variable `MESES`) se guarda solo en el Mac. La primera ejecución lo crea con `scripts/cargar_historico.py`, que descarga los ZIP mensuales/anuales de la Plataforma: tarda unas horas y ocupa algunos GB de descarga.

La **baja** es `1 − importe adjudicado / presupuesto base sin IVA`. Las **señales a revisar** (una sola oferta, negociado sin publicidad, concentración en el primer proveedor) indican dónde mirar, no irregularidades.

## Instalar en el móvil
- **iPhone/iPad (Safari)**: Compartir → «Añadir a pantalla de inicio».
- **Android (Chrome)**: menú ⋮ → «Instalar aplicación».
- **Ordenador (Chrome/Edge)**: icono de instalar en la barra de direcciones.

## Ejecutar en local
```bash
# Con datos reales (necesita acceso a la Plataforma)
python3 scripts/actualizar.py --salida site/data --dias 3 --historico /tmp/historico.json
# O con datos ficticios para probar la interfaz
python3 scripts/datos_ejemplo.py --salida site/data
python3 -m http.server -d site 8000
```

## Forzar una recarga completa
Borra `~/Library/Application Support/buscador-licitaciones/web/licitaciones.json` (y `historico.json` si quieres rehacer también el histórico) y ejecuta `scripts/actualizar_mac.sh`.

## Ver el registro
`cat /tmp/licitaciones-actualizar.log`
