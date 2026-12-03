# Licitaciones España

Buscador de licitaciones públicas de toda España, instalable en móvil, tablet y ordenador (PWA).

- **Datos**: datos abiertos de la Plataforma de Contratación del Sector Público (PLACSP), que incluye los perfiles de contratante alojados en ella y las plataformas autonómicas agregadas (Madrid, Cataluña, Euskadi, Andalucía, Galicia, Navarra, La Rioja…).
- **Actualización**: la Plataforma bloquea los servidores de GitHub, así que la descarga se hace desde un Mac: `scripts/actualizar_mac.sh` (lanzado por launchd cada 3 horas con `scripts/es.licitaciones.actualizar.plist`) ejecuta `scripts/actualizar.py` y sube el JSON a la rama `datos`. Cada subida dispara la Action que publica la web en GitHub Pages.
- **Web** (`site/`): búsqueda por texto, estado, comunidad autónoma, provincia, tipo de contrato, sector CPV, códigos CPV, procedimiento, órgano, importe y fechas; favoritas, búsquedas guardadas con aviso de novedades y descarga en CSV. Funciona sin conexión con los últimos datos.

## Instalar en el móvil
- **iPhone/iPad (Safari)**: Compartir → «Añadir a pantalla de inicio».
- **Android (Chrome)**: menú ⋮ → «Instalar aplicación».
- **Ordenador (Chrome/Edge)**: icono de instalar en la barra de direcciones.

## Ejecutar en local
```bash
python3 scripts/actualizar.py --salida site/data --dias 3
python3 -m http.server -d site 8000
```

## Forzar una recarga completa
Borra `~/Library/Application Support/buscador-licitaciones/licitaciones.json` y ejecuta `scripts/actualizar_mac.sh`.

## Ver el registro
`cat /tmp/licitaciones-actualizar.log`
