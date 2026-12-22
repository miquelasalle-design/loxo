# Loxo

Aplicación web para descubrir destinos, planificar viajes día a día sobre un mapa real y llevarlos encima, también sin conexión. Incluye mapa 3D propio, transporte público con horarios reales y conversión de moneda. Lo que falta está en [docs/HOJA-DE-RUTA.md](docs/HOJA-DE-RUTA.md) y las decisiones técnicas en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

El nombre «Loxo» es provisional: no se ha hecho una búsqueda de marcas.

## Arrancar

```
npm install
npm run dev        # http://localhost:3000
```

Producción (necesaria para probar el modo sin conexión, que no se activa en desarrollo):

```
npm run build
npm start
```

## Publicar gratis

Los pasos están en [docs/PUBLICAR.md](docs/PUBLICAR.md).

## Configuración

Todo es opcional. Copia `.env.example` a `.env.local` y reinicia el servidor.

| Qué | Para qué |
|---|---|
| `ant auth login`   o `ANTHROPIC_API_KEY` | Activa el copiloto. CLI `ant`: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart |
| `COPILOT_MODEL` | Modelo del copiloto. Por defecto `claude-opus-5-6`, que exige retención de datos de 30 días en la organización |
| `TFL_APP_KEY` | Clave gratuita de Transport for London, solo para tener más cupo |
| `LOXO_USER_AGENT` | Identificación ante Wikimedia, Transitous y otros servicios abiertos. Transitous pide un contacto real. Con un contacto tuyo dan más cupo, por ejemplo `MiApp/1.0 (contacto@ejemplo.org)` |

## Comandos

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas del planificador, el dinero, los horarios, las tarifas y las preguntas al copiloto |
| `npm run typecheck` | Comprobación de tipos |
| `npm run catalog` | Rehace el catálogo de destinos: fotos, créditos y clima |
| `npm run sights` | Descarga los lugares de cada destino del catálogo. Va despacio por el cupo de Wikimedia y continúa donde se quedó |
| `npm run subida` | Reúne en `subir-a-github/` lo que se publica, tras buscar claves y datos personales |
| `npm run servidores` | Comprueba transporte, direcciones y rutas en cada ciudad de `data/transporte.json` |
| `npm run licencias` | Dice qué fuentes faltan por sustituir para un uso comercial. Termina con error si falta alguna |
| `npm run models` | Rehace los monumentos 3D desde OpenStreetMap |

## De dónde salen los datos

Ningún dato se inventa. Cada lugar guarda su fuente, y la interfaz distingue lo verificado, lo estimado y lo que no se ha podido comprobar.

| Dato | Fuente |
|---|---|
| Lugares y fotos | Wikidata, Wikipedia, Wikivoyage y Wikimedia Commons, con autor y licencia |
| Establecimientos y direcciones | OpenStreetMap mediante Overpass y Photon |
| Mapas | OpenFreeMap; satélite EOxCloudless 2016 (CC BY 4.0); relieve de AWS Terrain Tiles |
| Rutas a pie, en bici y en coche | OSRM, servidor de FOSSGIS |
| Transporte público | Transitous (horarios abiertos de los operadores) y, en Londres, TfL Open Data |
| Billetes y abonos | `data/fares.json`: París, Londres, Barcelona, Lisboa y Roma, copiados de la web de cada operador con su fecha. Hay que revisarlos cuando cambien |
| Monumentos 3D | Volúmenes de OpenStreetMap (licencia ODbL). La torre Eiffel suaviza el perfil entre alturas documentadas |
| Tiempo y clima | Open-Meteo y ERA5 |
| Divisas y festivos | Frankfurter (bancos centrales) y OpenHolidays, con Nager.Date donde no llega |

## Uso comercial

Loxo será un producto comercial, y varias fuentes públicas no lo permiten. Con `LOXO_COMMERCIAL=1` esas fuentes no se consultan nunca: la función queda como no disponible hasta que indiques un sustituto en `.env.local`. Las reglas están en `lib/server/sources.ts`. Condiciones leídas el 22 de diciembre de 2026.

| Fuente pública | Uso comercial | Sustituto |
|---|---|---|
| Transitous | No, y exige código abierto | `MOTIS_URL`: MOTIS propio |
| Open-Meteo gratis | No | `OPEN_METEO_KEY`: plan Professional, que incluye el clima histórico |
| Overpass | No en casi ningún caso | `OVERPASS_URL`. Opcional: sin él faltan los horarios de los locales |
| Photon público | Sin confirmar; pensado para pruebas | `PHOTON_URL`: Photon propio |
| OSRM de FOSSGIS | Sin confirmar | `OSRM_URL`: OSRM propio |
| Nager.Date | Solo con patrocinio | `NAGER_SPONSOR=1` tras patrocinarlo. OpenHolidays cubre el resto sin coste |
| OpenFreeMap, Frankfurter, OpenHolidays, EOxCloudless 2016 | Sí | No hace falta. Ninguno garantiza disponibilidad |
| TfL Open Data | Condiciones por leer | Revisarlas antes de publicar |

Los tres servidores propios (MOTIS, Photon y OSRM) están preparados para cinco ciudades en [infra/README.md](infra/README.md), sin ejecutar todavía. Los horarios tienen además la licencia de cada operador.

## Privacidad

Los viajes, gastos, reservas y diario viven solo en el navegador. No hay cuentas ni analítica. El copiloto envía a Anthropic el itinerario abierto y los mensajes, nunca las reservas, los gastos ni el diario. Cualquier cambio que proponga necesita tu aprobación.
