#!/bin/bash
# Descarga las licitaciones desde este ordenador y las sube a la rama "datos" del repositorio.
# Lo ejecuta launchd cada 3 horas (ver scripts/es.licitaciones.actualizar.plist).
# La primera vez descarga además el histórico de los últimos MESES meses (por defecto 24),
# que tarda bastante: los siguientes lanzamientos solo traen las novedades.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
DATOS="$HOME/Library/Application Support/buscador-licitaciones"
MESES="${MESES:-24}"
mkdir -p "$DATOS/web"
cd "$REPO"
git pull -q --ff-only origin main || true

# La Plataforma usa un certificado de la FNMT cuya raíz ("AC RAIZ FNMT-RCM SERVIDORES SEGUROS",
# SHA-256 55:41:53:B1:…:7B:CB) no viene en los certificados de macOS: se añade a los del sistema.
cat /etc/ssl/cert.pem scripts/ac_raiz_fnmt_servidores_seguros.pem > "$DATOS/certificados.pem"
export SSL_CERT_FILE="$DATOS/certificados.pem"

if [ ! -f "$DATOS/historico.json" ]; then
  echo "$(date '+%F %T') Carga inicial del histórico ($MESES meses)…"
  /usr/bin/python3 scripts/cargar_historico.py --historico "$DATOS/historico.json" --meses "$MESES"
fi

PREVIO=""
[ -f "$DATOS/web/licitaciones.json" ] && PREVIO="$DATOS/web/licitaciones.json"
# Compatibilidad con la versión anterior, que guardaba el JSON fuera de web/
[ -z "$PREVIO" ] && [ -f "$DATOS/licitaciones.json" ] && PREVIO="$DATOS/licitaciones.json"
/usr/bin/python3 scripts/actualizar.py --salida "$DATOS/web" ${PREVIO:+--previo "$PREVIO"} \
  --dias "${DIAS:-21}" --historico "$DATOS/historico.json" --meses "$MESES"

unset SSL_CERT_FILE  # git usa los certificados del sistema

# Rama "datos" con un único commit (no hace crecer el repositorio)
TMP="$(mktemp -d)"
cp -R "$DATOS/web/." "$TMP/"
cd "$TMP"
git init -q -b datos
git add -A
git -c user.name="buscador-licitaciones" -c user.email="noreply@localhost" commit -qm "Datos $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$(git -C "$REPO" remote get-url origin)" datos:datos
cd / && rm -rf "$TMP"
echo "$(date '+%F %T') OK"
