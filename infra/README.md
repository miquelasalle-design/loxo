# Servidores propios

Sustituyen a Transitous, Photon público y OSRM de FOSSGIS, que no sirven para un producto comercial. Cubren París, Londres, Barcelona, Lisboa y Roma.

**Estado:** la configuración está escrita y su sintaxis comprobada, pero aún no se ha ejecutado. Cuenta con ajustes en el primer arranque.

## Qué hay

| Servicio | Para qué | Dirección local |
|---|---|---|
| MOTIS 2.11.4 | Transporte público | `127.0.0.1:8088/motis` |
| Photon 1.3.0 | Direcciones y locales | `127.0.0.1:8088/photon` |
| OSRM 26.11 (tres) | A pie, bici y coche | `127.0.0.1:8088/routed-foot`, `-bike`, `-car` |
| Caddy | Entrada única | puerto 8088, solo desde el propio equipo |

La app tiene que ejecutarse en el mismo servidor. Si va aparte, une los dos equipos con una red privada: esta entrada no pide contraseña y no debe abrirse a internet.

## Servidor

Linux de 64 bits (x86) con Docker y su complemento Compose. Punto de partida **sin medir**: 16 GB de memoria y 100 GB de disco SSD. La primera carga descarga unos 15,5 GB, de los que 13,5 son direcciones de Europa.

## Primera vez

```
cd infra
cp .env.example .env      # y añade las claves de TMB si las tienes
chmod +x actualizar.sh
./actualizar.sh todo
```

En `.env.local` de la app:

```
LOXO_COMMERCIAL=1
MOTIS_URL=http://127.0.0.1:8088/motis
PHOTON_URL=http://127.0.0.1:8088/photon
OSRM_URL=http://127.0.0.1:8088/routed-{mode}
```

Comprueba con `npm run servidores`, que prueba las cinco ciudades, y con `npm run licencias`.

## Mantenimiento

| Orden | Cada cuánto |
|---|---|
| `./actualizar.sh horarios` | Una semana. Se cargan 21 días: si pasan más de 11 sin actualizar, la app se queda sin rutas para las fechas más lejanas |
| `./actualizar.sh mapas` | Un mes. Rehace también los horarios |
| `./actualizar.sh direcciones` | Unos meses |

Los datos nuevos se preparan aparte y solo sustituyen a los actuales si todo termina bien. La versión previa queda en `datos/*-anterior`. Durante el cambio, ese servicio se para un momento.

## Horarios y licencias

La lista está en `data/transporte.json`. La página `/fuentes` de la app la usa para citar a cada operador.

| Ciudad | Se carga | No se carga: licencia sin confirmar |
|---|---|---|
| París | Île-de-France Mobilités, con condiciones | |
| Londres | Autobuses. El metro lo da la API de TfL | |
| Barcelona | FGC y Rodalies | **TMB (metro y bus)** y tranvía |
| Lisboa | Metro y Carris Metropolitana | **Carris (bus y tranvía del centro)** y trenes CP |
| Roma | ATAC y otros, con tiempo real | |

Cuando confirmes la licencia de uno, cambia su campo `comercial` a `si`. `INCLUIR_SIN_CONFIRMAR=1` los carga todos; es útil para probar, no para publicar. TMB necesita además una clave gratuita.

## Añadir una ciudad

Copia un bloque de `data/transporte.json`: identificador del catálogo, país, mapa de Geofabrik, zona (oeste, sur, este, norte) y horarios. Después ejecuta `./actualizar.sh mapas`, y `direcciones` si el país es nuevo. El archivo de direcciones solo cubre Europa.

Fuera de estas ciudades la app no tendrá rutas, direcciones ni locales. Los lugares de interés y el mapa sí funcionan en todo el mundo.
