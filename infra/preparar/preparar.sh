#!/bin/bash
# Descarga mapas y horarios de data/transporte.json. Uso: mapas | horarios | direcciones
set -euo pipefail
LISTA=${LISTA:-/transporte.json}
DATOS=${DATOS:-/datos}
UA="LoxoInfra/1.0"
mkdir -p "$DATOS/descargas"

bajar() { # url destino
  curl --fail --silent --show-error --location --retry 3 --retry-delay 5 --user-agent "$UA" --remote-time -o "$2.parcial" "$1" && mv "$2.parcial" "$2"
}

mapas() {
  local partes=() id url zona
  rm -rf "$DATOS/osrm-nuevo" && mkdir -p "$DATOS/osrm-nuevo"
  while IFS=$'\t' read -r id url zona; do
    echo "Mapa: $url"
    bajar "$url" "$DATOS/descargas/$id.osm.pbf"
    # Geofabrik publica la suma junto a cada archivo.
    [ "$(curl --fail --silent --show-error --location --user-agent "$UA" "$url.md5" | cut -d' ' -f1)" = "$(md5sum "$DATOS/descargas/$id.osm.pbf" | cut -d' ' -f1)" ] || { echo "ERROR: suma incorrecta en $url" >&2; exit 1; }
    osmium extract --strategy smart --bbox "$zona" --overwrite -o "$DATOS/descargas/$id-zona.osm.pbf" "$DATOS/descargas/$id.osm.pbf"
    partes+=("$DATOS/descargas/$id-zona.osm.pbf")
  done < <(jq -r '.ciudades[] | [.id, .mapa, (.zona | map(tostring) | join(","))] | @tsv' "$LISTA")
  osmium merge --overwrite -o "$DATOS/osrm-nuevo/ciudades.osm.pbf" "${partes[@]}"
}

horarios() {
  local nuevo="$DATOS/motis-nuevo" tag url comercial directo destino cargados=0
  rm -rf "$nuevo" && mkdir -p "$nuevo/gtfs"
  local mapa="$DATOS/osrm-nuevo/ciudades.osm.pbf"
  [ -f "$mapa" ] || mapa="$DATOS/osrm/ciudades.osm.pbf"
  [ -f "$mapa" ] || { echo "ERROR: falta el mapa; ejecuta antes «mapas»" >&2; exit 1; }
  cp "$mapa" "$nuevo/ciudades.osm.pbf"
  {
    echo "server:"; echo "  host: 0.0.0.0"; echo "  port: 8080"; echo "  web_folder: /ui"
    echo "osm: ciudades.osm.pbf"
    echo "street_routing: true"; echo "osr_footpath: true"; echo "geocoding: false"
    # La app consulta hasta 9 días por delante; con actualización semanal hace falta algo más del doble.
    echo "timetable:"; echo "  first_day: TODAY"; echo "  num_days: 21"; echo "  with_shapes: true"; echo "  datasets:"
  } > "$nuevo/config.yml"
  while IFS=$'\t' read -r tag comercial url directo; do
    if [ "$comercial" = "sin-confirmar" ] && [ "${INCLUIR_SIN_CONFIRMAR:-0}" != "1" ]; then echo "OMITIDO $tag: licencia sin confirmar"; continue; fi
    if [[ "$url" == *'${TMB_'* ]]; then
      if [ -z "${TMB_APP_ID:-}" ] || [ -z "${TMB_APP_KEY:-}" ]; then echo "OMITIDO $tag: falta TMB_APP_ID o TMB_APP_KEY"; continue; fi
      url=$(envsubst '${TMB_APP_ID} ${TMB_APP_KEY}' <<< "$url")
    fi
    destino="$nuevo/gtfs/$tag.zip"
    # curl puede citar la dirección, que en TMB lleva la clave: no se muestra.
    if ! bajar "$url" "$destino" 2>/dev/null || ! unzip -l "$destino" 2>/dev/null | grep -q 'stop_times.txt'; then
      [ -f "$DATOS/motis/gtfs/$tag.zip" ] || { echo "ERROR: $tag no se ha podido descargar y no hay copia anterior" >&2; exit 1; }
      echo "AVISO $tag: descarga fallida, se conserva la copia anterior" >&2
      cp -p "$DATOS/motis/gtfs/$tag.zip" "$destino"
    fi
    printf '    %s:\n      path: gtfs/%s.zip\n' "$tag" "$tag" >> "$nuevo/config.yml"
    [ "$directo" = "-" ] || printf '      rt:\n        - url: %s\n' "$directo" >> "$nuevo/config.yml"
    cargados=$((cargados + 1)); echo "CARGADO $tag"
  done < <(jq -r '.ciudades[].horarios[] | [.tag, .comercial, .url, (.directo // "-")] | @tsv' "$LISTA")
  [ "$cargados" -gt 0 ] || { echo "ERROR: ningún horario cargado" >&2; exit 1; }
}

direcciones() {
  # 13,5 GB: --continue-at retoma una descarga cortada.
  local f="$DATOS/descargas/photon-europa.jsonl.zst"
  curl --fail --location --retry 5 --retry-delay 10 --user-agent "$UA" --continue-at - -o "$f.parcial" https://download1.graphhopper.com/public/europe/photon-dump-europe-1.0-latest.jsonl.zst
  mv "$f.parcial" "$f"
}

case "${1:-}" in mapas|horarios|direcciones) "$1" ;; *) echo "Uso: mapas | horarios | direcciones" >&2; exit 2 ;; esac
