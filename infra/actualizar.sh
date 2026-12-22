#!/bin/bash
# Prepara datos nuevos junto a los actuales y solo cambia de unos a otros si todo ha ido bien.
#   ./actualizar.sh todo         primera vez
#   ./actualizar.sh horarios     cada semana
#   ./actualizar.sh mapas        cada mes (rehace también los horarios)
#   ./actualizar.sh direcciones  cada pocos meses
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p datos/{descargas,motis,osrm,photon}
export LOXO_UID=$(id -u) LOXO_GID=$(id -g)
tarea() { docker compose --profile tareas run --rm --build "$@"; }
cambiar() { # nombre servicios...
  local n=$1; shift
  docker compose stop "$@"
  rm -rf "datos/$n-anterior"; mv "datos/$n" "datos/$n-anterior"; mv "datos/$n-nuevo" "datos/$n"
  docker compose up -d "$@" entrada
}
horarios() { tarea preparar horarios; tarea motis-importar; cambiar motis motis; }
mapas() { tarea preparar mapas; tarea osrm-importar; cambiar osrm osrm-foot osrm-bike osrm-car; horarios; }
direcciones() {
  tarea preparar direcciones
  rm -rf datos/photon-nuevo && mkdir datos/photon-nuevo
  PHOTON_PAISES=$(docker compose --profile tareas run --rm -T --entrypoint jq preparar -r '[.ciudades[].pais] | unique | join(",")' /transporte.json)
  [ -n "$PHOTON_PAISES" ] || { echo "ERROR: no se han leído los países" >&2; exit 1; }
  export PHOTON_PAISES
  tarea photon-importar
  cambiar photon photon
}
case "${1:-}" in
  todo) mapas; direcciones ;;
  mapas|horarios|direcciones) "$1" ;;
  *) echo "Uso: ./actualizar.sh todo | mapas | horarios | direcciones" >&2; exit 2 ;;
esac
echo "Listo. Comprueba con: npm run servidores"
