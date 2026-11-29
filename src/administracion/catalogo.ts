/**
 * Catálogo de plantillas de ms08 para la administración (UI-ADM-06). Las plantillas
 * viven en el código (`notificaciones/plantillas.ts`): aquí se describen y se muestran
 * con un evento de ejemplo con datos ficticios, tal como le llegarían al usuario.
 */
import type { Evento } from '../notificaciones/eventos.js';
import {
  type Aviso,
  type CodigoAviso,
  actividadInusual,
  alarmaTecnica,
  anomaliaDetectada,
  casoFraude,
  comisionistaLiquidado,
  alertaDisparada,
  bienvenida,
  cuentaBrokerRechazada,
  horarioCambiado,
  mercado,
  ordenCancelada,
  ordenEjecutada,
  ordenEstado,
  ordenRechazada,
  restriccion,
  restriccionLevantada,
  saldoActualizado,
} from '../notificaciones/plantillas.js';

/** A quién llega: según sus preferencias, siempre por correo o al equipo técnico. */
export type Destinatarios =
  'PREFERENCIAS' | 'CORREO' | 'INTERESADOS' | 'EQUIPO' | 'PERSONAL';

export interface Plantilla {
  codigo: CodigoAviso;
  nombre: string;
  descripcion: string;
  /** Eventos del bus que la usan. */
  eventos: string[];
  destinatarios: Destinatarios;
  /** Aviso generado con un evento de ejemplo (datos ficticios). */
  ejemplo: Aviso;
}

const ZONA = 'America/Bogota';
const OCURRIDO = '2026-11-14T15:30:00.000Z';

function ev(tipo: string, datos: Record<string, unknown>): Evento {
  return {
    eventId: '00000000-0000-4000-8000-000000000000',
    tipo,
    version: 1,
    productor: 'ejemplo',
    ocurridoEn: OCURRIDO,
    ...datos,
  };
}

function requerido(aviso: Aviso | null, codigo: string): Aviso {
  if (!aviso) {
    throw new Error(`El ejemplo de ${codigo} no generó aviso`);
  }
  return aviso;
}

type Definicion = Omit<Plantilla, 'ejemplo'> & { generar: () => Aviso };

const DEFINICIONES: Definicion[] = [
  {
    codigo: 'BIENVENIDA',
    nombre: 'Bienvenida',
    descripcion: 'Al verificar la cuenta (registro completo).',
    eventos: ['UsuarioRegistrado'],
    destinatarios: 'CORREO',
    generar: () => bienvenida(ev('UsuarioRegistrado', { nombre: 'Ana' })),
  },
  {
    codigo: 'CUENTA_BROKER',
    nombre: 'Cuenta en el bróker rechazada',
    descripcion: 'Alpaca no abrió la cuenta; indica qué datos corregir.',
    eventos: ['CuentaBrokerCreada'],
    destinatarios: 'CORREO',
    generar: () =>
      requerido(
        cuentaBrokerRechazada(
          ev('CuentaBrokerCreada', {
            estado: 'REJECTED',
            motivo: 'La dirección no coincide con el documento',
            campos: ['direccion.linea'],
          }),
        ),
        'CUENTA_BROKER',
      ),
  },
  {
    codigo: 'ORDEN_EJECUTADA',
    nombre: 'Orden ejecutada',
    descripcion: 'La orden se ejecutó en todo o en parte.',
    eventos: ['OrdenEjecutada', 'OrdenEjecucionParcial'],
    destinatarios: 'PREFERENCIAS',
    generar: () =>
      ordenEjecutada(
        ev('OrdenEjecutada', {
          ticker: 'AAPL',
          lado: 'COMPRA',
          cantidadEjecutada: '10',
          precioEjecucion: '228.50',
          moneda: 'USD',
        }),
        ZONA,
      ),
  },
  {
    codigo: 'ORDEN_RECHAZADA',
    nombre: 'Orden rechazada',
    descripcion: 'El bróker o una validación rechazó la orden.',
    eventos: ['OrdenRechazada'],
    destinatarios: 'PREFERENCIAS',
    generar: () =>
      ordenRechazada(
        ev('OrdenRechazada', {
          ticker: 'TSLA',
          lado: 'VENTA',
          motivo: 'Fondos insuficientes',
          origen: 'MS06',
        }),
      ),
  },
  {
    codigo: 'ORDEN_CANCELADA',
    nombre: 'Orden cancelada',
    descripcion: 'La orden se canceló (por el usuario o por vencimiento).',
    eventos: ['OrdenCancelada'],
    destinatarios: 'PREFERENCIAS',
    generar: () =>
      ordenCancelada(
        ev('OrdenCancelada', {
          ticker: 'MSFT',
          lado: 'COMPRA',
          cantidadEjecutada: '0',
          motivo: 'Cancelada por el usuario',
        }),
      ),
  },
  {
    codigo: 'ORDEN_ESTADO',
    nombre: 'Cambio de estado de la orden',
    descripcion:
      'Enviada, en revisión o detenida (solo centro de notificaciones).',
    eventos: ['OrdenEstadoCambiado'],
    destinatarios: 'PREFERENCIAS',
    generar: () =>
      requerido(
        ordenEstado(
          ev('OrdenEstadoCambiado', {
            ticker: 'NVDA',
            lado: 'COMPRA',
            estadoNuevo: 'ENVIADA',
          }),
        ),
        'ORDEN_ESTADO',
      ),
  },
  {
    codigo: 'SALDO_ACTUALIZADO',
    nombre: 'Depósito o retiro',
    descripcion: 'Se acreditó un depósito o se debitó un retiro.',
    eventos: ['SaldoActualizado', 'TransferenciaRechazada'],
    destinatarios: 'PREFERENCIAS',
    generar: () =>
      requerido(
        saldoActualizado(
          ev('SaldoActualizado', {
            tipoMovimiento: 'DEPOSITO',
            monto: '500.00',
            disponible: '1500.00',
            moneda: 'USD',
          }),
        ),
        'SALDO_ACTUALIZADO',
      ),
  },
  {
    codigo: 'ALERTA_PRECIO',
    nombre: 'Alerta de precio',
    descripcion: 'Una alerta de precio de la watchlist se cumplió.',
    eventos: ['AlertaDisparada'],
    destinatarios: 'PREFERENCIAS',
    generar: () =>
      alertaDisparada(
        ev('AlertaDisparada', {
          ticker: 'AMZN',
          direccion: 'SOBRE',
          umbral: '200.00',
          precio: '201.35',
        }),
      ),
  },
  {
    codigo: 'MERCADO_APERTURA',
    nombre: 'Apertura del mercado',
    descripcion: 'Abrió un mercado de los intereses del usuario.',
    eventos: ['MercadoAbierto'],
    destinatarios: 'INTERESADOS',
    generar: () =>
      mercado(
        ev('MercadoAbierto', {
          mercadoCodigo: 'NYSE',
          cierraEn: '2026-11-16T21:00:00Z',
        }),
        ZONA,
      ),
  },
  {
    codigo: 'MERCADO_CIERRE',
    nombre: 'Cierre del mercado',
    descripcion: 'Cerró un mercado de los intereses del usuario.',
    eventos: ['MercadoCerrado'],
    destinatarios: 'INTERESADOS',
    generar: () =>
      mercado(
        ev('MercadoCerrado', {
          mercadoCodigo: 'NASDAQ',
          proximaApertura: '2026-11-17T14:30:00Z',
        }),
        ZONA,
      ),
  },
  {
    codigo: 'HORARIO_MERCADO',
    nombre: 'Cambio de horario',
    descripcion: 'Un mercado cambió su horario (festivo o jornada corta).',
    eventos: ['HorarioMercadoCambiado'],
    destinatarios: 'INTERESADOS',
    generar: () =>
      horarioCambiado(
        ev('HorarioMercadoCambiado', {
          mercadoCodigo: 'NYSE',
          fecha: '2026-11-27',
          tipoHorario: 'JORNADA_CORTA',
          abreAnterior: '09:30',
          cierraAnterior: '16:00',
          abreNuevo: '09:30',
          cierraNuevo: '13:00',
          motivo: 'Día después de Acción de Gracias',
        }),
      ),
  },
  {
    codigo: 'RESTRICCION',
    nombre: 'Cuenta restringida',
    descripcion: 'Cumplimiento o el administrador restringió las operaciones.',
    eventos: ['UsuarioRestringido', 'UsuarioEstadoCambiado'],
    destinatarios: 'CORREO',
    generar: () =>
      restriccion(
        ev('UsuarioRestringido', {
          motivo: 'Volumen atípico en 10 minutos',
          venceEn: '2026-11-14T21:30:00Z',
        }),
        ZONA,
      ),
  },
  {
    codigo: 'RESTRICCION_LEVANTADA',
    nombre: 'Restricción levantada',
    descripcion: 'La cuenta vuelve a operar.',
    eventos: ['RestriccionLevantada', 'UsuarioEstadoCambiado'],
    destinatarios: 'CORREO',
    generar: () =>
      restriccionLevantada(
        ev('RestriccionLevantada', { motivo: 'Revisado' }),
        ZONA,
      ),
  },
  {
    codigo: 'LIQUIDACION_COMISIONES',
    nombre: 'Pago de comisiones (comisionista)',
    descripcion:
      'Un administrador registró el pago de las comisiones del comisionista (HU-66).',
    eventos: ['ComisionistaLiquidado'],
    destinatarios: 'CORREO',
    generar: () =>
      comisionistaLiquidado(
        ev('ComisionistaLiquidado', {
          total: '152.40',
          moneda: 'USD',
          comisiones: 12,
          periodoDesde: '2026-11-01',
          periodoHasta: '2026-11-30',
          fechaPago: '2026-12-01',
          referencia: 'TRF-2026-11-0042',
        }),
      ),
  },
  {
    codigo: 'ACTIVIDAD_INUSUAL',
    nombre: 'Actividad inusual (al usuario)',
    descripcion:
      'ms09 detectó una anomalía en la cuenta. Por correo, salvo que la anomalía lo haya restringido.',
    eventos: ['AnomaliaDetectada'],
    destinatarios: 'CORREO',
    generar: () =>
      actividadInusual(ev('AnomaliaDetectada', { restringido: false }), ZONA),
  },
  {
    codigo: 'ANOMALIA_DETECTADA',
    nombre: 'Anomalía detectada (cumplimiento)',
    descripcion:
      'Regla y explicación de la anomalía para el oficial de cumplimiento y el administrador.',
    eventos: ['AnomaliaDetectada'],
    destinatarios: 'PERSONAL',
    generar: () =>
      anomaliaDetectada(
        ev('AnomaliaDetectada', {
          usuarioId: '11111111-1111-4111-8111-111111111111',
          regla: 'RAFAGA_ORDENES',
          nombreRegla: 'Ráfaga de órdenes',
          explicacion: 'Creó 12 órdenes en 10 minutos; el umbral es 10.',
          restringido: true,
        }),
        'cumplimiento',
      ),
  },
  {
    codigo: 'CASO_FRAUDE',
    nombre: 'Caso de fraude',
    descripcion:
      'Apertura y cambios de estado de un caso de fraude (oficial y administrador; la junta, al confirmarse).',
    eventos: ['CasoFraudeActualizado'],
    destinatarios: 'PERSONAL',
    generar: () =>
      requerido(
        casoFraude(
          ev('CasoFraudeActualizado', {
            casoId: '66666666-6666-4666-8666-666666666666',
            numero: 3,
            usuarioId: '11111111-1111-4111-8111-111111111111',
            numeroDocumento: '1012345678',
            origen: 'AUTOMATICO',
            resumen: 'Apertura automática (la regla restringió al usuario).',
            accion: 'APERTURA',
            estado: 'ABIERTO',
          }),
          'cumplimiento',
        ),
        'CASO_FRAUDE',
      ),
  },
  {
    codigo: 'ALARMA_TECNICA',
    nombre: 'Alarma técnica',
    descripcion: 'ms14 detectó un problema en los logs (equipo técnico).',
    eventos: ['AlarmaTecnica'],
    destinatarios: 'EQUIPO',
    generar: () =>
      alarmaTecnica(
        ev('AlarmaTecnica', {
          componente: 'ms05',
          nivel: 'CRITICA',
          regla: 'ERRORES_ALTOS',
          mensaje: '42 errores en la última hora',
        }),
        ZONA,
      ),
  },
];

let cache: Plantilla[] | undefined;

/** Todas las plantillas con su ejemplo (se generan una vez). */
export function catalogo(): Plantilla[] {
  cache ??= DEFINICIONES.map(({ generar, ...d }) => ({
    ...d,
    ejemplo: generar(),
  }));
  return cache;
}

export function plantilla(codigo: string): Plantilla | undefined {
  return catalogo().find((p) => p.codigo === codigo);
}
