# Arquitectura

Next.js (App Router), React, TypeScript y MapLibre GL, con CSS propio.

## Piezas

```
app/                 pantallas y rutas de servidor
  api/[op]           lectura de proveedores (ciudades, lugares, tiempo, rutas, cambio…)
  api/plan           genera un itinerario y va informando del progreso
  api/copilot        un turno del copiloto; guarda la credencial
components/          interfaz; components/trip, las secciones de un viaje
lib/planner.ts       planificador determinista
lib/store.ts         viajes en IndexedDB, con deshacer
lib/tripops.ts       operaciones de edición del itinerario
lib/transport.ts     orden de rutas, tarifas, coste y comparación de abonos
lib/currency.ts      conversión de moneda; lib/fx.ts guarda el último cambio para usarlo sin conexión
lib/intents.ts       entiende preguntas frecuentes sin modelo; lib/answers.ts las responde con datos
lib/mapstyle.ts      estilo cartográfico propio, claro, oscuro y satélite
lib/copilot-tools.ts herramientas del copiloto, ejecutadas en el dispositivo
lib/server/          proveedores externos: caché, reintentos, cortacircuitos
lib/server/transit.ts transporte público: TfL en Londres, Transitous en el resto
data/                catálogo, lugares, tarifas y monumentos descargados de antemano
public/models/       volúmenes de los monumentos 3D
```

## Decisiones

**Los datos viven en el dispositivo.** Permite usar la aplicación sin cuenta y sin conexión. El coste es que no hay sincronización ni edición compartida.

**El itinerario lo calcula código, no un modelo.** `planner.ts` agrupa lugares por cercanía, ordena las visitas, respeta horarios, ritmo y límite a pie, y detecta conflictos. El resultado es reproducible y se prueba. La IA conversa y propone cambios.

**El copiloto no puede inventar lugares.** Solo puede añadir lugares que una fuente haya devuelto antes. Cada cambio se muestra, se aprueba y se puede deshacer.

**Proveedores sustituibles.** La interfaz no conoce a ningún proveedor: pide a `api/[op]`, que devuelve los tipos de `lib/types.ts`. Cambiar de proveedor afecta solo a `lib/server/providers.ts`.

**Un precio solo aparece si alguien lo publica.** Primero la tarifa que da el operador para ese trayecto; si no, el billete oficial de `data/fares.json`, y solo cuando todos los tramos son del operador que lo vende. En otro caso, «precio no disponible». Los abonos no se comparan si falta algún precio, y no cuentan los trayectos que pueden quedar fuera de su zona.

**Horarios de fechas lejanas.** Los operadores publican con pocas semanas de antelación. Más allá de nueve días se consulta el mismo día de la semana más próximo, y se avisa.

**Aeropuertos.** La ruta sale de la estación de cada terminal, no del centro de las pistas.

**Monumentos 3D sin inventar geometría.** `scripts/build-models.mjs` usa los volúmenes de OpenStreetMap. Si un edificio no los tiene, como el Louvre, no hay modelo.

**El copiloto responde lo frecuente sin modelo.** Rutas, cambio, billetes, abonos, gasto y lugares cercanos se resuelven con reglas y datos; lo demás va a la IA.

**Degradar sin mentir.** Si un proveedor cae se usa otro y se avisa. Overpass aporta horarios; si no responde en 3 s contesta Photon y los horarios quedan «sin verificar».

**Lugares descargados de antemano.** Wikimedia limita las consultas por IP, así que los destinos del catálogo usan `data/sights`. El resto de ciudades consulta en vivo.

## Sin conexión

`public/sw.js` guarda al instalarse las pantallas principales, y después cada viaje abierto, sus datos y las teselas vistas. Solo están disponibles las zonas del mapa ya visitadas.

## Seguridad

- La credencial del copiloto solo existe en el servidor.
- Las rutas validan la entrada; el copiloto rechaza otros orígenes y limita peticiones por IP. Ese límite está en memoria: con varios servidores hace falta un almacén compartido y sesión de usuario.
- Los enlaces de reservas solo admiten `http` y `https`.
- Falta una política de seguridad de contenido (CSP) y una auditoría externa.
