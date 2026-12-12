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

# Publicar la web. Un push a "datos" no lanza la Action, porque esa rama no contiene el workflow:
# se lanza a mano (necesita que el token tenga permiso Actions) o, si no, con un commit vacío en main.
TOKEN="$(printf 'protocol=https\nhost=github.com\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill 2>/dev/null | sed -n 's/^password=//p')"
REPO_GH="$(git -C "$REPO" remote get-url origin | sed -E 's#https://github.com/##; s#\.git$##')"
CODIGO="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/$REPO_GH/actions/workflows/actualizar.yml/dispatches" -d '{"ref":"main"}' || true)"
if [ "$CODIGO" = "204" ]; then
  echo "Publicación lanzada"
else
  # Commit vacío encima de origin/main, sin tocar la copia local
  cd "$REPO"
  git fetch -q origin main
  C="$(git -c user.name="buscador-licitaciones" -c user.email="noreply@localhost" \
    commit-tree 'FETCH_HEAD^{tree}' -p FETCH_HEAD -m "Publicar datos $(date '+%Y-%m-%d %H:%M')")"
  git push -q origin "$C:refs/heads/main" && echo "Publicación lanzada (commit en main)" || echo "AVISO: no se pudo lanzar la publicación"
fi
echo "$(date '+%F %T') OK"
