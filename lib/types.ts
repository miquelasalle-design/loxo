import type { Journey } from "./transport.ts";

/** Clasificación de datos (sección 34.1 del documento maestro). */
export type DataStatus = "verificado" | "consultado" | "usuario" | "calculado" | "estimado" | "pendiente" | "no-disponible";

export interface Provenance {
  provider: string;
  status: DataStatus;
  fetchedAt?: string;
  ref?: string;
}

export interface LatLon { lat: number; lon: number }

export interface City extends LatLon {
  id: number; // GeoNames
  name: string;
  country: string;
  cc: string;
  tz: string;
  admin?: string;
}

export interface Photo {
  url: string;
  page: string;
  author?: string;
  license?: string;
}

export type Category =
  | "museo" | "monumento" | "templo" | "palacio" | "parque" | "mirador" | "plaza" | "barrio" | "mercado"
  | "playa" | "puente" | "teatro" | "naturaleza" | "ocio"
  | "restaurante" | "cafe" | "bar" | "panaderia" | "hotel" | "tienda" | "transporte" | "otro";

export interface Place extends LatLon {
  id: string; // "wd:Q123" | "osm:N123" | "user:uuid"
  name: string;
  category: Category;
  description?: string;
  address?: string;
  photo?: Photo;
  wiki?: string;
  website?: string;
  /** Cadena opening_hours de OSM, si se ha encontrado. */
  hours?: string;
  cuisine?: string;
  /** Ediciones de Wikipedia que cubren el lugar: indicador de notoriedad, no de calidad. */
  fame?: number;
  source: Provenance;
}

export type ItemKind = "visita" | "comida" | "traslado" | "llegada" | "salida" | "reserva" | "nota";

export interface Leg {
  meters: number; minutes: number; mode: "pie" | "coche" | "bici" | "transporte"; status: "calculado" | "estimado";
  journey?: Journey;
  /** Elegido por la persona: no lo cambia el replanificador. */
  chosen?: boolean;
}

export interface TripItem {
  id: string;
  kind: ItemKind;
  title: string;
  place?: Place;
  start: number; // minutos desde medianoche, hora local
  duration: number;
  /** Hora fijada: el replanificador no la mueve. */
  fixed?: boolean;
  done?: boolean;
  notes?: string;
  /** Desplazamiento desde el elemento anterior. */
  leg?: Leg;
  /** Trayecto desde el aeropuerto o estación hasta el alojamiento, en la llegada. */
  access?: { from: Place; leg: Leg };
  hoursStatus?: "abierto" | "cerrado" | "sin-verificar";
}

export interface TripDay { date: string; stop: number; area?: string; items: TripItem[] }

export interface Stop { city: City; nights: number; lodging?: Place }

export type Interest = "museos" | "arquitectura" | "naturaleza" | "gastronomia" | "barrios" | "miradores" | "playa" | "historia" | "ocio";
export type Pace = "relajado" | "equilibrado" | "completo";

export interface TripBrief {
  stops: Stop[];
  start: string; // YYYY-MM-DD
  arrival: number;
  departure: number;
  adults: number;
  children: number;
  pace: Pace;
  interests: Interest[];
  maxWalkKm: number;
  dayStart: number;
  must: Place[];
  avoid: string[]; // ids de lugar
  budget?: number;
  currency: string;
}

export type BookingKind = "vuelo" | "hotel" | "restaurante" | "actividad" | "transporte" | "entrada" | "otro";
export type BookingStatus = "pendiente" | "consultada" | "reservada" | "confirmada" | "cancelada" | "completada";
export interface Booking {
  id: string; kind: BookingKind; title: string; date: string; time?: string; provider?: string;
  reference?: string; url?: string; status: BookingStatus; notes?: string;
}

export interface Expense {
  id: string; title: string; category: ExpenseCategory; amount: number; currency: string;
  /** Importe en la moneda del viaje, con el tipo aplicado en el momento de guardarlo. */
  converted: number; rateDate?: string; date: string; planned: boolean; paidBy?: string; split?: string[];
}
export type ExpenseCategory = "vuelos" | "alojamiento" | "transporte" | "restaurantes" | "actividades" | "compras" | "seguros" | "otros";

export interface CheckItem { id: string; group: string; text: string; done: boolean }
export interface JournalEntry { id: string; date: string; title: string; text: string; photos: string[]; place?: Place }

export interface Trip {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  brief: TripBrief;
  days: TripDay[];
  /** Candidatos descartados, para poder sustituir paradas sin volver a buscar. */
  pool: Place[];
  bookings: Booking[];
  expenses: Expense[];
  checklist: CheckItem[];
  journal: JournalEntry[];
  people: string[];
  /** Transporte elegido a mano entre dos puntos. */
  legs?: Record<string, Leg>;
  cover?: Photo;
}

export interface ClimateMonth { hi: number; lo: number; wet: number }
export interface CatalogDestination extends City {
  tags: string[]; blurb: string; days: string;
  photo: Photo & { subject: string; w: number; h: number };
  climate?: ClimateMonth[];
}
