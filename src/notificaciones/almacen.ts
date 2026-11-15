import type { Canal } from '../envios/canales/canal.js';
import type { Preferencias } from './eventos.js';
import type { CodigoAviso } from './plantillas.js';

/**
 * Puerto de persistencia de ms08 (db03 · `mdb_notificaciones`): réplica de las
 * preferencias (E02) y de los contactos (E01), e historial de avisos con el
 * estado de entrega por canal. Hay un adaptador MongoDB y uno en memoria
 * (local y pruebas, sin `MONGO_URL`).
 */

export interface Contacto {
  usuarioId: string;
  nombre?: string;
  correo?: string;
  telefono?: string;
}

/** Resultado de un canal: `omitido` = no se intentó (sin contacto, cuota, vínculo). */
export type EstadoEntrega = 'enviado' | 'simulado' | 'fallido' | 'omitido';

export interface Entrega {
  canal: Canal;
  estado: EstadoEntrega;
  /** SID de Twilio, id de Resend, mensaje de Telegram o `SIM-…`. */
  proveedorId?: string;
  /** Motivo de `fallido` u `omitido` (sin datos personales). */
  detalle?: string;
  intentos: number;
  en: string;
}

/** Destinatario que no es un usuario: el equipo técnico (alarmas de ms14). */
export const EQUIPO_TECNICO = 'equipo-tecnico';

export interface Notificacion {
  /** `{eventId}:{usuarioId}`: un reintento del mismo evento no crea otro aviso. */
  id: string;
  eventId: string;
  /** UUID del usuario o `equipo-tecnico`. */
  destinatario: string;
  codigo: CodigoAviso;
  titulo: string;
  texto: string;
  enlace?: string;
  entregas: Entrega[];
  leida: boolean;
  creadaEn: string;
}

export interface PaginaNotificaciones {
  items: Notificacion[];
  total: number;
  noLeidas: number;
}

export interface FiltroNotificaciones {
  pagina: number;
  tamano: number;
  soloNoLeidas: boolean;
}

export interface AlmacenNotificaciones {
  /** Guarda la foto de E02 si es más nueva que la que hay. */
  guardarPreferencias(p: Preferencias): Promise<void>;
  preferencias(usuarioId: string): Promise<Preferencias | undefined>;
  /** Usuarios con el mercado entre sus intereses (avisos de apertura, cierre y horario). */
  interesadosEnMercado(mercado: string): Promise<Preferencias[]>;

  guardarContacto(c: Contacto): Promise<void>;
  contacto(usuarioId: string): Promise<Contacto | undefined>;

  /** Crea el aviso; `false` si ya existía (evento repetido). */
  crear(n: Notificacion): Promise<boolean>;
  guardarEntregas(id: string, entregas: Entrega[]): Promise<void>;
  listar(
    destinatario: string,
    filtro: FiltroNotificaciones,
  ): Promise<PaginaNotificaciones>;
  obtener(destinatario: string, id: string): Promise<Notificacion | undefined>;
  /** `false` si el aviso no existe o es de otro destinatario. */
  marcarLeida(destinatario: string, id: string): Promise<boolean>;
  marcarTodasLeidas(destinatario: string): Promise<number>;

  /** Administración: avisos con al menos una entrega `fallido`, del más reciente al más antiguo. */
  fallidos(pagina: number, tamano: number): Promise<PaginaFallidos>;
  /** Administración: un aviso por su id, sea de quien sea. */
  obtenerPorId(id: string): Promise<Notificacion | undefined>;
}

export interface PaginaFallidos {
  items: Notificacion[];
  total: number;
}

export const ALMACEN_NOTIFICACIONES = Symbol('ALMACEN_NOTIFICACIONES');

/** Quita los campos `undefined` para no borrar lo que ya se sabía al combinar. */
export function definidos<T extends object>(objeto: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(objeto).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}
