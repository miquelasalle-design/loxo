# Hoja de ruta

## Rediseño: hecho

- Identidad nueva, cinco secciones, claro y oscuro, de móvil a escritorio.
- Mapa propio con edificios 3D, 16 monumentos, red de metro y tren, satélite y relieve.
- Transporte público con horarios de los operadores, comparación de rutas y pasos.
- Tarifas, abonos, dos monedas y trayectos sumados al presupuesto.
- Del aeropuerto al alojamiento, según la terminal y la hora de llegada.

## Rediseño: límites conocidos

- Seis fuentes públicas necesitan sustituto para el uso comercial. Ver el README y `npm run licencias`.
- Hay billetes oficiales en cinco ciudades y precio por trayecto donde el operador lo publica. En el resto, «precio no disponible».
- El precio de taxi no está disponible: no hay fuente abierta.
- La hora en directo depende de que el operador la publique; TfL se muestra como horario programado.
- El Louvre no tiene modelo 3D. En algunas ciudades OpenStreetMap no documenta la altura de los edificios y se dibujan bajos.

## Fase 1: hecho

- Inicio con globo, exploración de 39 destinos con filtros, comparador y clima.
- Ficha de cualquier ciudad, con lugares, restaurantes, tiempo e información del país.
- Mapa con vista de calle, noche y satélite, 3D, relieve, medición y ubicación.
- Planificador para una o varias ciudades, con edición, conflictos y plan para la lluvia.
- Modo viaje, reservas anotadas a mano, presupuesto con divisas y reparto, preparativos y diario.
- Guardados, copias, exportación a calendario, impresión, modo oscuro y uso sin conexión.

## Fase 1: necesita configuración

- **Copiloto.** Está construido y probado con respuestas simuladas. Falta probarlo con el modelo real, lo que requiere una credencial.
- **Contacto ante Wikimedia** (`LOXO_USER_AGENT`), para tener más cupo.

## Fase 1: límites conocidos

- Las islas y zonas sin carretera pueden aparecer con un trayecto en coche o a pie estimado: el planificador no conoce barcos.
- En destinos pequeños hay pocos lugares documentados y quedan huecos; la aplicación lo avisa.
- Durante el desarrollo Overpass no respondió, así que la lectura de horarios está probada con pruebas automáticas, no con datos en vivo.

## Fase 2: cuentas y colaboración

- Cuentas, sincronización y copia en la nube, con PostgreSQL y PostGIS.
- Viajes compartidos: permisos, votaciones, comentarios e historial.
- Exportar y borrar la cuenta, consentimientos y política de privacidad (RGPD).

## Fase 3: precios y reservas

No hay ningún proveedor de precios conectado, y por eso la aplicación no muestra precios, disponibilidad ni valoraciones.

- **Vuelos.** Duffel ofrece alta directa. Amadeus Self-Service cerró en julio de 2026.
- **Alojamiento.** LiteAPI, o Duffel Stays previa solicitud. Booking.com y Expedia exigen acuerdo de socio.
- **Restaurantes, entradas y actividades.** Requieren acuerdos con cada plataforma.
- **Pagos.** Solo cuando haya un proveedor de reservas y las obligaciones legales resueltas.

## Fase 4: en destino

- Billetes oficiales de más ciudades y tarifas reducidas.
- Eventos, avisos y notificaciones.
- Descarga de mapas por zonas.
- Traductor y lectura de documentos y reservas.

## Fase 5: alcance

- Inglés, catalán, francés, italiano, alemán y portugués. Hoy los textos están solo en español y dentro de los componentes: el primer paso es extraerlos.
- Auditoría de accesibilidad con personas usuarias y lectores de pantalla.
- Comunidad, guías y aplicaciones móviles.

## Antes de publicar

- Ejecutar por primera vez los servidores de `infra/` y confirmar las licencias de TMB, TRAM, Carris y CP.
- Contratar Open-Meteo y activar `LOXO_COMMERCIAL=1`. `npm run licencias` debe terminar sin faltas.
- Leer las condiciones de TfL y confirmar con EOX el uso comercial de su servidor de teselas (la imagen de 2016 es CC BY 4.0).
- Revisión legal de licencias y atribuciones.
- Búsqueda de marca para «Loxo».
- CSP, límite de peticiones compartido, supervisión de errores y pruebas automáticas de extremo a extremo.
