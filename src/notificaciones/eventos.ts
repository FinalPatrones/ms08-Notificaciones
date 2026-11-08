/**
 * Eventos de negocio que ms08 recibe por `ms08.eventos` (vhost `/soporte`).
 * Contratos en `ProyectoFinal/docs/arquitectura/contratos-eventos.md`: el cuerpo
 * es un JSON plano con el sobre (`eventId`, `tipo`, `version`, `productor`,
 * `ocurridoEn`) y los datos al mismo nivel. Los importes viajan como string
 * decimal y aquí se conservan así.
 */

/** Eventos notificables del catálogo de ms01 (preferencias del usuario). */
export const EVENTOS_NOTIFICABLES = [
  'ORDEN_EJECUTADA',
  'ORDEN_RECHAZADA',
  'ORDEN_CANCELADA',
  'MERCADO_APERTURA',
  'MERCADO_CIERRE',
  'SALDO_ACTUALIZADO',
  'RESUMEN_DIARIO',
  'ALERTA_PRECIO',
] as const;
export type EventoNotificable = (typeof EVENTOS_NOTIFICABLES)[number];

/** Canales de las preferencias de ms01 (en mayúscula, como en E02). */
export const CANALES_PREFERENCIA = [
  'EMAIL',
  'SMS',
  'WHATSAPP',
  'TELEGRAM',
] as const;
export type CanalPreferencia = (typeof CANALES_PREFERENCIA)[number];

export interface Sobre {
  eventId: string;
  tipo: string;
  ocurridoEn: string;
}

/** Cuerpo ya validado: sobre más los campos del evento, sin tipar uno a uno. */
export type Evento = Sobre & Record<string, unknown>;

/** El cuerpo no es un evento: va a la DLQ sin reintentos. */
export class EventoInvalidoError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && UUID.test(valor);
}

/** Lee el cuerpo AMQP y valida el sobre. */
export function leerEvento(cuerpo: Buffer | string): Evento {
  let datos: unknown;
  try {
    datos = JSON.parse(cuerpo.toString());
  } catch {
    throw new EventoInvalidoError('el cuerpo no es JSON');
  }
  if (typeof datos !== 'object' || datos === null || Array.isArray(datos)) {
    throw new EventoInvalidoError('el cuerpo no es un objeto');
  }
  const evento = datos as Record<string, unknown>;
  if (!esUuid(evento.eventId)) {
    throw new EventoInvalidoError('eventId ausente o inválido');
  }
  if (typeof evento.tipo !== 'string' || evento.tipo === '') {
    throw new EventoInvalidoError('tipo ausente');
  }
  if (
    typeof evento.ocurridoEn !== 'string' ||
    Number.isNaN(Date.parse(evento.ocurridoEn))
  ) {
    throw new EventoInvalidoError('ocurridoEn ausente o inválido');
  }
  return evento as Evento;
}

/** Campo de texto obligatorio. */
export function texto(evento: Evento, campo: string): string {
  const valor = evento[campo];
  if (typeof valor !== 'string' || valor === '') {
    throw new EventoInvalidoError(`${evento.tipo}: falta ${campo}`);
  }
  return valor;
}

/** Campo de texto opcional (ausente o `null` → `undefined`). */
export function textoOpcional(
  evento: Evento,
  campo: string,
): string | undefined {
  const valor = evento[campo];
  return typeof valor === 'string' && valor !== '' ? valor : undefined;
}

/** UUID obligatorio (usuarios, órdenes). */
export function uuid(evento: Evento, campo: string): string {
  const valor = evento[campo];
  if (!esUuid(valor)) {
    throw new EventoInvalidoError(`${evento.tipo}: ${campo} no es un UUID`);
  }
  return valor.toLowerCase();
}

/** Decimal como string (`"1520.35"`); los números JSON también se aceptan. */
export function decimal(evento: Evento, campo: string): string {
  const valor = evento[campo];
  const cadena = typeof valor === 'number' ? String(valor) : valor;
  if (typeof cadena !== 'string' || !/^-?\d+(\.\d+)?$/.test(cadena)) {
    throw new EventoInvalidoError(`${evento.tipo}: ${campo} no es decimal`);
  }
  return cadena;
}

export function decimalOpcional(
  evento: Evento,
  campo: string,
): string | undefined {
  return evento[campo] === undefined || evento[campo] === null
    ? undefined
    : decimal(evento, campo);
}

/** Preferencias de un evento tal como llegan en E02. */
export interface PreferenciaEvento {
  evento: string;
  canales: CanalPreferencia[];
}

export interface Preferencias {
  usuarioId: string;
  notificaciones: PreferenciaEvento[];
  interesesMercado: string[];
  /** `ocurridoEn` del E02 que las dejó: descarta uno viejo que llegue tarde. */
  actualizadasEn: string;
}

function listaDeTextos(valor: unknown): string[] {
  return Array.isArray(valor)
    ? valor.filter((v): v is string => typeof v === 'string')
    : [];
}

/** E02 `PreferenciasActualizadas` → réplica local. */
export function leerPreferencias(evento: Evento): Preferencias {
  const crudas = evento.notificaciones;
  if (!Array.isArray(crudas)) {
    throw new EventoInvalidoError(
      'PreferenciasActualizadas: falta notificaciones',
    );
  }
  const notificaciones = crudas
    .filter(
      (n): n is { evento: string; canales: unknown } =>
        typeof n === 'object' &&
        n !== null &&
        typeof (n as { evento?: unknown }).evento === 'string',
    )
    .map((n) => ({
      evento: n.evento,
      canales: listaDeTextos(n.canales).filter((c): c is CanalPreferencia =>
        (CANALES_PREFERENCIA as readonly string[]).includes(c),
      ),
    }));
  return {
    usuarioId: uuid(evento, 'usuarioId'),
    notificaciones,
    interesesMercado: listaDeTextos(evento.interesesMercado),
    actualizadasEn: evento.ocurridoEn,
  };
}

/**
 * Canales por los que un usuario quiere un evento. Sin E02 rigen las
 * predeterminadas de ms01: todos los eventos por correo.
 */
export function canalesPara(
  preferencias: Preferencias | undefined,
  evento: EventoNotificable,
): CanalPreferencia[] {
  if (!preferencias) {
    return ['EMAIL'];
  }
  return (
    preferencias.notificaciones.find((n) => n.evento === evento)?.canales ?? []
  );
}
