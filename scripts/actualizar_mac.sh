#!/bin/bash
# Descarga las licitaciones desde este ordenador y las sube a la rama "datos" del repositorio.
# Lo ejecuta launchd cada 3 horas (ver scripts/es.licitaciones.actualizar.plist).
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
DATOS="$HOME/Library/Application Support/buscador-licitaciones"
mkdir -p "$DATOS"
cd "$REPO"
git pull -q --ff-only origin main || true

PREVIO=""
[ -f "$DATOS/licitaciones.json" ] && PREVIO="$DATOS/licitaciones.json"
/usr/bin/python3 scripts/actualizar.py --salida "$DATOS/nuevo" ${PREVIO:+--previo "$PREVIO"} --dias "${DIAS:-21}"
mv "$DATOS/nuevo/licitaciones.json" "$DATOS/licitaciones.json"

# Rama "datos" con un único commit (no hace crecer el repositorio)
TMP="$(mktemp -d)"
cp "$DATOS/licitaciones.json" "$TMP/"
cd "$TMP"
git init -q -b datos
git add licitaciones.json
git -c user.name="buscador-licitaciones" -c user.email="noreply@localhost" commit -qm "Datos $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$(git -C "$REPO" remote get-url origin)" datos:datos
cd / && rm -rf "$TMP"
echo "$(date '+%F %T') OK"
