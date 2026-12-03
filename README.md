# Licitaciones España

Buscador de licitaciones públicas de toda España, instalable en móvil, tablet y ordenador (PWA).

- **Datos**: datos abiertos de la Plataforma de Contratación del Sector Público (PLACSP), que incluye los perfiles de contratante alojados en ella y las plataformas autonómicas agregadas (Madrid, Cataluña, Euskadi, Andalucía, Galicia, Navarra, La Rioja…).
- **Actualización**: una GitHub Action descarga los feeds cada 3 horas (`scripts/actualizar.py`), genera `data/licitaciones.json` y publica la web en GitHub Pages.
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
Actions → «Actualizar licitaciones y publicar» → Run workflow → `completa = true`.
