/**
 * Plantillas de los avisos por evento. Cada una produce el mismo contenido para
 * todos los canales: un `texto` corto (SMS, WhatsApp, Telegram y alternativa del
 * correo), el `titulo` del centro de notificaciones y el correo en HTML con la
 * identidad de Acciones UD. Todo dato que viene del evento se escapa en el HTML.
 */
import {
  COLOR,
  FUENTE,
  URL_LOGO,
  URL_SITIO,
  escaparHtml,
} from '../envios/plantillas/correo-codigo.js';
import {
  type Evento,
  decimal,
  decimalOpcional,
  texto,
  textoOpcional,
} from './eventos.js';
import {
  absoluto,
  cantidad,
  diaLargo,
  dinero,
  esCero,
  fechaHora,
  horaCorta,
  multiplicar,
} from './formato.js';

/** Código del aviso en el historial: el evento notificable o uno propio de ms08. */
export type CodigoAviso =
  | 'ORDEN_EJECUTADA'
  | 'ORDEN_RECHAZADA'
  | 'ORDEN_CANCELADA'
  | 'ORDEN_ESTADO'
  | 'SALDO_ACTUALIZADO'
  | 'MERCADO_APERTURA'
  | 'MERCADO_CIERRE'
  | 'HORARIO_MERCADO'
  | 'ALERTA_PRECIO'
  | 'ALARMA_TECNICA'
  | 'BIENVENIDA'
  | 'CUENTA_BROKER'
  | 'RESTRICCION'
  | 'RESTRICCION_LEVANTADA'
  | 'ACTIVIDAD_INUSUAL'
  | 'ANOMALIA_DETECTADA'
  | 'CASO_FRAUDE'
  | 'LIQUIDACION_COMISIONES';

export interface Aviso {
  codigo: CodigoAviso;
  titulo: string;
  /** Texto de los canales de mensajería y del centro de notificaciones. */
  texto: string;
  asunto: string;
  html: string;
  /** Ruta del frontend a la que lleva el aviso (detalle de la orden, fondos…). */
  enlace?: string;
}

const PREFIJO = 'Acciones UD: ';

/**
 * Los avisos de una orden llevan al detalle de la acción (precio, gráfico e
 * historial), donde el usuario ve cómo quedó su posición.
 */
function enlaceAccion(evento: Evento): string {
  return `/app/acciones/${encodeURIComponent(texto(evento, 'ticker'))}`;
}

function lado(evento: Evento): string {
  return texto(evento, 'lado') === 'VENTA' ? 'venta' : 'compra';
}

function aviso(
  codigo: CodigoAviso,
  titulo: string,
  parrafos: string[],
  enlace?: string,
): Aviso {
  return {
    codigo,
    titulo,
    texto: PREFIJO + parrafos.join(' '),
    asunto: `Acciones UD: ${titulo}`,
    html: correoAviso(titulo, parrafos, enlace),
    ...(enlace === undefined ? {} : { enlace }),
  };
}

/**
 * Rearma el aviso de una notificación guardada para reintentar un envío: el historial
 * guarda el título, el texto y el enlace; el asunto y el correo salen de ahí.
 */
export function avisoGuardado(n: {
  codigo: CodigoAviso;
  titulo: string;
  texto: string;
  enlace?: string;
}): Aviso {
  const cuerpo = n.texto.startsWith(PREFIJO)
    ? n.texto.slice(PREFIJO.length)
    : n.texto;
  return {
    codigo: n.codigo,
    titulo: n.titulo,
    texto: n.texto,
    asunto: `Acciones UD: ${n.titulo}`,
    html: correoAviso(n.titulo, [cuerpo], n.enlace),
    ...(n.enlace === undefined ? {} : { enlace: n.enlace }),
  };
}

/** E12 / E13: una ejecución (total o parcial) de la orden. */
export function ordenEjecutada(evento: Evento, zona: string): Aviso {
  const ticker = texto(evento, 'ticker');
  const ejecutada = decimal(evento, 'cantidadEjecutada');
  const precio = decimal(evento, 'precioEjecucion');
  const moneda = textoOpcional(evento, 'moneda') ?? 'USD';
  const pendiente = decimalOpcional(evento, 'cantidadPendiente') ?? '0';
  const parcial = evento.tipo === 'OrdenEjecucionParcial' && !esCero(pendiente);
  const cuando = fechaHora(
    textoOpcional(evento, 'ejecutadaEn') ?? evento.ocurridoEn,
    zona,
  );
  const total = dinero(multiplicar(ejecutada, precio), moneda);
  const parrafos = [
    parcial
      ? `Su orden de ${lado(evento)} de ${ticker} se ejecutó en parte: ${cantidad(ejecutada)} acciones a ${dinero(precio, moneda)} (${total}) el ${cuando}.`
      : `Su orden de ${lado(evento)} de ${cantidad(ejecutada)} ${ticker} se ejecutó a ${dinero(precio, moneda)} por acción (${total}) el ${cuando}.`,
  ];
  if (parcial) {
    parrafos.push(
      `Quedan ${cantidad(pendiente)} acciones pendientes de ejecutar.`,
    );
  }
  return aviso(
    'ORDEN_EJECUTADA',
    parcial ? `Ejecución parcial de ${ticker}` : `Orden ejecutada: ${ticker}`,
    parrafos,
    enlaceAccion(evento),
  );
}

/** E14: el bróker la rechazó o no se pudo enviar (FALLIDA). */
export function ordenRechazada(evento: Evento): Aviso {
  const ticker = texto(evento, 'ticker');
  const motivo = textoOpcional(evento, 'motivo');
  const envio = textoOpcional(evento, 'origen') === 'ENVIO';
  const parrafos = [
    envio
      ? `No pudimos enviar su orden de ${lado(evento)} de ${ticker} al bróker.`
      : `El bróker rechazó su orden de ${lado(evento)} de ${ticker}${motivo ? `: ${motivo}` : '.'}`,
  ];
  if (motivo && envio) {
    parrafos.push(`Detalle: ${motivo}`);
  }
  parrafos.push(
    lado(evento) === 'compra'
      ? 'El dinero apartado para la orden volvió a su saldo disponible.'
      : 'Sus acciones siguen disponibles en el portafolio.',
  );
  return aviso(
    'ORDEN_RECHAZADA',
    `Orden rechazada: ${ticker}`,
    parrafos,
    enlaceAccion(evento),
  );
}

const CAUSAS_CANCELACION: Record<string, string> = {
  USUARIO: 'se canceló a su solicitud',
  EXPIRADA:
    'venció sin ejecutarse: pasó su vigencia (2 días hábiles en la cola si el mercado estaba cerrado)',
  VENCIMIENTO:
    'venció sin ejecutarse: pasó su vigencia (2 días hábiles en la cola si el mercado estaba cerrado)',
  BROKER: 'fue cancelada por el bróker',
  CUMPLIMIENTO: 'fue cancelada por el área de cumplimiento',
};

/** E11: cancelada por el usuario, por vigencia, por el bróker o por cumplimiento. */
export function ordenCancelada(evento: Evento): Aviso {
  const ticker = texto(evento, 'ticker');
  const motivo = textoOpcional(evento, 'motivo') ?? 'USUARIO';
  const ejecutada = decimalOpcional(evento, 'cantidadEjecutada') ?? '0';
  const vencida = motivo === 'EXPIRADA' || motivo === 'VENCIMIENTO';
  const parrafos = [
    `Su orden de ${lado(evento)} de ${ticker} ${CAUSAS_CANCELACION[motivo] ?? `fue cancelada (${motivo})`}.`,
  ];
  if (!esCero(ejecutada)) {
    parrafos.push(
      `Alcanzaron a ejecutarse ${cantidad(ejecutada)} acciones antes de cancelarla.`,
    );
  }
  if (lado(evento) === 'compra') {
    parrafos.push(
      'El saldo apartado que quedaba volvió a su saldo disponible.',
    );
  }
  return aviso(
    'ORDEN_CANCELADA',
    vencida ? `Orden vencida: ${ticker}` : `Orden cancelada: ${ticker}`,
    parrafos,
    enlaceAccion(evento),
  );
}

const ESTADOS_INFORMADOS: Record<string, string> = {
  ENVIADA: 'se envió al bróker',
  EN_REVISION: 'quedó en revisión del área de cumplimiento',
  DETENIDA: 'quedó detenida por el área de cumplimiento',
};

/**
 * E10: solo los estados que no tienen un evento propio (los demás llegan como
 * E11, E12 o E14). Solo va al centro de notificaciones; `null` si no aplica.
 */
export function ordenEstado(evento: Evento): Aviso | null {
  const estado = texto(evento, 'estadoNuevo');
  const cambio = ESTADOS_INFORMADOS[estado];
  if (!cambio) {
    return null;
  }
  const ticker = texto(evento, 'ticker');
  const motivo = textoOpcional(evento, 'motivo');
  const parrafos = [`Su orden de ${lado(evento)} de ${ticker} ${cambio}.`];
  if (motivo && estado !== 'ENVIADA') {
    parrafos.push(`Motivo: ${motivo}${/[.!?]$/.test(motivo) ? '' : '.'}`);
  }
  return aviso(
    'ORDEN_ESTADO',
    `Orden de ${ticker}: ${estado === 'ENVIADA' ? 'enviada' : estado === 'EN_REVISION' ? 'en revisión' : 'detenida'}`,
    parrafos,
    enlaceAccion(evento),
  );
}

/**
 * E16: solo depósitos y retiros. Las compras y ventas ya llegan como orden
 * ejecutada, y las reservas y liberaciones serían ruido.
 */
export function saldoActualizado(evento: Evento): Aviso | null {
  const tipo = textoOpcional(evento, 'tipoMovimiento');
  if (tipo !== 'DEPOSITO' && tipo !== 'RETIRO') {
    return null;
  }
  const moneda = textoOpcional(evento, 'moneda') ?? 'USD';
  const monto = dinero(absoluto(decimal(evento, 'monto')), moneda);
  const disponible = dinero(decimal(evento, 'disponible'), moneda);
  const parrafos = [
    tipo === 'DEPOSITO'
      ? `Se acreditó un depósito de ${monto} en su cuenta.`
      : `Se procesó un retiro de ${monto} de su cuenta.`,
    `Saldo disponible: ${disponible}.`,
  ];
  return aviso(
    'SALDO_ACTUALIZADO',
    tipo === 'DEPOSITO' ? `Depósito de ${monto}` : `Retiro de ${monto}`,
    parrafos,
    '/app/fondos',
  );
}

/** Motivos conocidos de Alpaca, en palabras del usuario. */
const MOTIVOS_TRANSFERENCIA: [RegExp, string][] = [
  [/daily transfer/i, 'Supera el monto diario que acepta el custodio.'],
  [
    /number of ACH transfers/i,
    'El custodio solo acepta una transferencia por día hábil.',
  ],
];

/**
 * E31: Alpaca rechazó la transferencia de un depósito o retiro y ms06 lo revirtió.
 * Reemplaza al aviso de saldo del reverso (ese SaldoActualizado no se notifica).
 */
export function transferenciaRechazada(evento: Evento): Aviso {
  const deposito = texto(evento, 'operacion') === 'DEPOSITO';
  const moneda = textoOpcional(evento, 'moneda') ?? 'USD';
  const monto = dinero(absoluto(decimal(evento, 'monto')), moneda);
  const motivo = textoOpcional(evento, 'motivo') ?? '';
  const explicacion =
    textoOpcional(evento, 'codigo') === 'CUENTA_RECHAZADA'
      ? 'Su cuenta en el custodio no fue aprobada. Revise sus datos en Perfil > Datos del bróker y vuelva a depositar cuando la cuenta quede abierta.'
      : (MOTIVOS_TRANSFERENCIA.find(([patron]) => patron.test(motivo))?.[1] ??
        (motivo ? `Motivo del custodio: ${motivo}` : null));
  const parrafos = [
    deposito
      ? `El custodio (Alpaca) no aceptó la transferencia de su depósito de ${monto}, así que lo descontamos de su saldo en Acciones UD.`
      : `El custodio (Alpaca) no procesó su retiro de ${monto}: el dinero volvió a su saldo disponible.`,
  ];
  if (explicacion) {
    parrafos.push(explicacion);
  }
  return aviso(
    'SALDO_ACTUALIZADO',
    deposito
      ? `Depósito de ${monto} rechazado`
      : `Retiro de ${monto} rechazado`,
    parrafos,
    textoOpcional(evento, 'codigo') === 'CUENTA_RECHAZADA'
      ? ENLACE_DATOS_BROKER
      : '/app/fondos',
  );
}

const ENLACE_DATOS_BROKER = '/app/perfil/datos-broker';

/** Campos del formulario de ms01 (`campos` de E15) en palabras del usuario. */
const NOMBRES_CAMPO: Record<string, string> = {
  nombre: 'nombre',
  apellido: 'apellido',
  fechaNacimiento: 'fecha de nacimiento',
  numeroDocumento: 'número de documento',
  paisCiudadania: 'país de ciudadanía',
  paisNacimiento: 'país de nacimiento',
  paisResidenciaFiscal: 'país de residencia fiscal',
  correo: 'correo',
  telefono: 'teléfono',
  'direccion.linea': 'dirección',
  'direccion.ciudad': 'ciudad',
  'direccion.departamento': 'departamento o estado',
  'direccion.codigoPostal': 'código postal',
  'direccion.pais': 'país de residencia',
};

/**
 * E15 con `estado: REJECTED` (12-nov): Alpaca no abrió la cuenta. Si el rechazo
 * depende del usuario, le dice qué campos corregir; si es `interno`, que el equipo
 * lo revisa. Los demás estados de la cuenta no se avisan.
 */
export function cuentaBrokerRechazada(evento: Evento): Aviso | null {
  if (textoOpcional(evento, 'estado') !== 'REJECTED') {
    return null;
  }
  const campos = Array.isArray(evento['campos'])
    ? (evento['campos'] as unknown[]).filter(
        (c): c is string => typeof c === 'string',
      )
    : [];
  const parrafos = [
    'El custodio (Alpaca) no aprobó la apertura de su cuenta de inversión, así que por ahora no puede depositar ni operar.',
  ];
  if (evento['interno'] === true) {
    parrafos.push(
      'El problema no está en sus datos: nuestro equipo ya lo está revisando y le avisaremos cuando la cuenta quede abierta.',
    );
    return aviso(
      'CUENTA_BROKER',
      'Su cuenta está en revisión',
      parrafos,
      '/app/perfil',
    );
  }
  const nombres = campos.map((c) => NOMBRES_CAMPO[c] ?? c);
  parrafos.push(
    nombres.length > 0
      ? `Revise y corrija: ${nombres.join(', ')}. Use solo letras, números y espacios (sin puntos ni símbolos).`
      : 'Revise los datos de su registro (identificación y dirección) y corríjalos.',
  );
  parrafos.push(
    'Al guardar la corrección volvemos a pedir la cuenta automáticamente.',
  );
  return aviso(
    'CUENTA_BROKER',
    'Corrija sus datos para abrir su cuenta',
    parrafos,
    ENLACE_DATOS_BROKER,
  );
}

/** E04 / E05: apertura o cierre de un mercado de interés del usuario. */
export function mercado(evento: Evento, zona: string): Aviso {
  const codigo = texto(evento, 'mercadoCodigo');
  const abre = evento.tipo === 'MercadoAbierto';
  const parrafos: string[] = [];
  if (abre) {
    const cierra = textoOpcional(evento, 'cierraEn');
    parrafos.push(
      `${codigo} abrió.${cierra ? ` Cierra el ${fechaHora(cierra, zona)}.` : ''}`,
    );
    parrafos.push('Sus órdenes en cola para este mercado se envían ahora.');
  } else {
    const proxima = textoOpcional(evento, 'proximaApertura');
    parrafos.push(
      `${codigo} cerró.${proxima ? ` Próxima apertura: ${fechaHora(proxima, zona)}.` : ''}`,
    );
    parrafos.push(
      'Las órdenes que confirme mientras está cerrado quedan en cola hasta la apertura.',
    );
  }
  const especial = textoOpcional(evento, 'especial');
  if (especial) {
    parrafos.push(`Sesión especial: ${especial}.`);
  }
  return aviso(
    abre ? 'MERCADO_APERTURA' : 'MERCADO_CIERRE',
    abre ? `${codigo} abrió` : `${codigo} cerró`,
    parrafos,
    '/app/mercados',
  );
}

function franja(abre: string | undefined, cierra: string | undefined): string {
  return abre && cierra
    ? `de ${horaCorta(abre)} a ${horaCorta(cierra)}`
    : 'cerrado todo el día';
}

/** E06: cambio de horario o día especial (escenario 7). */
export function horarioCambiado(evento: Evento): Aviso {
  const codigo = texto(evento, 'mercadoCodigo');
  const dia = diaLargo(texto(evento, 'fecha'));
  const nuevo = franja(
    textoOpcional(evento, 'abreNuevo'),
    textoOpcional(evento, 'cierraNuevo'),
  );
  // `null` = cerrado ese día; si el productor no manda el horario anterior, no se menciona.
  const conAnterior = 'abreAnterior' in evento || 'cierraAnterior' in evento;
  const anterior = franja(
    textoOpcional(evento, 'abreAnterior'),
    textoOpcional(evento, 'cierraAnterior'),
  );
  // E06 llama `tipoHorario` al tipo de día especial (`tipo` es el nombre del evento).
  const especial = textoOpcional(evento, 'tipoHorario');
  const motivo = textoOpcional(evento, 'motivo');
  const parrafos = [
    `${codigo} cambió su horario del ${dia}: ${nuevo === 'cerrado todo el día' ? 'permanecerá cerrado todo el día' : `operará ${nuevo}`} (hora local del mercado${conAnterior ? `; antes: ${anterior}` : ''}).`,
  ];
  if (especial && especial !== 'REGULAR') {
    parrafos.push(`Tipo de sesión: ${especial}.`);
  }
  if (motivo) {
    parrafos.push(`Motivo: ${motivo}.`);
  }
  parrafos.push(
    'Las órdenes en cola para ese día se envían según el horario nuevo.',
  );
  return aviso(
    'HORARIO_MERCADO',
    `Cambio de horario en ${codigo}`,
    parrafos,
    '/app/mercados',
  );
}

/** E19: una regla de alerta de precio se cumplió. */
export function alertaDisparada(evento: Evento): Aviso {
  const ticker = texto(evento, 'ticker');
  const sobre = texto(evento, 'direccion') === 'SOBRE';
  const umbral = dinero(decimal(evento, 'umbral'));
  const precio = dinero(decimal(evento, 'precio'));
  const parrafos = [
    `${ticker} ${sobre ? 'subió por encima' : 'bajó por debajo'} de ${umbral}: el precio actual es ${precio}.`,
  ];
  if (evento.recurrente === false) {
    parrafos.push('La alerta se cumplió y quedó desactivada.');
  }
  return aviso(
    'ALERTA_PRECIO',
    `Alerta de precio: ${ticker} ${sobre ? '≥' : '≤'} ${umbral}`,
    parrafos,
    `/app/acciones/${ticker}`,
  );
}

/** E30: alarma técnica de ms14 para el equipo técnico. */
export function alarmaTecnica(evento: Evento, zona: string): Aviso {
  const componente = texto(evento, 'componente');
  const nivel = textoOpcional(evento, 'nivel') ?? 'ADVERTENCIA';
  const mensaje = texto(evento, 'mensaje');
  const regla = textoOpcional(evento, 'regla');
  const ocurrencias = evento.ocurrencias;
  const ventana = evento.ventanaSegundos;
  const parrafos = [`[${nivel}] ${componente}: ${mensaje}`];
  if (typeof ocurrencias === 'number' && typeof ventana === 'number') {
    parrafos.push(
      `${ocurrencias} ocurrencias en ${ventana} s${regla ? ` (regla ${regla})` : ''}.`,
    );
  } else if (regla) {
    parrafos.push(`Regla: ${regla}.`);
  }
  parrafos.push(`Detectada el ${fechaHora(evento.ocurridoEn, zona)}.`);
  return aviso(
    'ALARMA_TECNICA',
    `Alarma ${nivel === 'CRITICA' ? 'crítica' : 'técnica'} en ${componente}`,
    parrafos,
  );
}

/** Página del frontend que explica qué puede hacer una cuenta restringida. */
const ENLACE_RESTRINGIDA = '/cuenta-restringida';

/**
 * E28 `UsuarioRestringido` (ms09) o E03 de un administrador hacia
 * `OPERACIONES_RESTRINGIDAS`: el usuario ya no puede crear órdenes. Le dice
 * desde cuándo, por qué y hasta cuándo (si la restricción tiene plazo); al
 * vencer no se levanta sola, la levanta un administrador (acta de la reunión 3).
 */
export function restriccion(evento: Evento, zona: string): Aviso {
  const motivo = textoOpcional(evento, 'motivo');
  const vence =
    textoOpcional(evento, 'venceEn') ?? textoOpcional(evento, 'hasta');
  const horas = evento['horas'];
  const parrafos = [
    `Desde el ${fechaHora(evento.ocurridoEn, zona)} su cuenta tiene operaciones restringidas: puede consultar su portafolio, sus órdenes y el mercado, pero no crear órdenes nuevas.`,
  ];
  if (motivo) {
    parrafos.push(`Motivo: ${motivo}${/[.!?]$/.test(motivo) ? '' : '.'}`);
  }
  const fraude = textoOpcional(evento, 'origen') === 'FRAUDE';
  parrafos.push(
    fraude
      ? 'La restricción no tiene fecha de vencimiento: el equipo de cumplimiento confirmó un caso de fraude en su cuenta. Si cree que es un error, comuníquese con soporte; si el caso se descarta, le avisaremos por este medio.'
      : vence && !Number.isNaN(Date.parse(vence))
        ? `La restricción es ${typeof horas === 'number' ? `de ${horas} horas, ` : ''}hasta el ${fechaHora(vence, zona)}. Cumplido el plazo, un administrador revisa su caso y la levanta; le avisaremos por este medio.`
        : 'Un administrador revisará su caso y le avisaremos por este medio cuando la levante.',
  );
  parrafos.push(
    'Si tiene la sesión abierta, el cambio se aplica en pocos minutos o al volver a iniciar sesión.',
  );
  return aviso(
    'RESTRICCION',
    'Sus operaciones fueron restringidas',
    parrafos,
    ENLACE_RESTRINGIDA,
  );
}

/**
 * E29 `RestriccionLevantada` (ms09) o E03 de un administrador que devuelve la
 * cuenta a `ACTIVO`. El motivo del levantamiento es una nota interna y no se
 * muestra al usuario.
 */
export function restriccionLevantada(evento: Evento, zona: string): Aviso {
  return aviso('RESTRICCION_LEVANTADA', 'Ya puede volver a operar', [
    `El ${fechaHora(evento.ocurridoEn, zona)} un administrador levantó la restricción de su cuenta: ya puede crear órdenes de nuevo.`,
    'Si tiene la sesión abierta, el cambio se aplica en pocos minutos o al volver a iniciar sesión.',
  ]);
}

/**
 * `ComisionistaLiquidado` (ms06, 28-nov · HU-66): un administrador registró el pago
 * de las comisiones del comisionista. Le dice cuánto, de qué periodo y con qué
 * referencia; las notas internas del pago no viajan en el evento.
 */
export function comisionistaLiquidado(evento: Evento): Aviso {
  const total = dinero(
    decimal(evento, 'total'),
    textoOpcional(evento, 'moneda') ?? 'USD',
  );
  const comisiones = evento['comisiones'];
  const desde = texto(evento, 'periodoDesde');
  const hasta = texto(evento, 'periodoHasta');
  const periodo =
    desde === hasta
      ? `del ${diaLargo(hasta)}`
      : `del ${diaLargo(desde)} al ${diaLargo(hasta)}`;
  return aviso(
    'LIQUIDACION_COMISIONES',
    `Pago de comisiones por ${total}`,
    [
      `Acciones UD registró el pago de sus comisiones ${periodo}: ${total}${typeof comisiones === 'number' ? ` por ${comisiones} ${comisiones === 1 ? 'comisión' : 'comisiones'}` : ''}.`,
      `Fecha de pago: ${diaLargo(texto(evento, 'fechaPago'))}. Referencia: ${texto(evento, 'referencia')}.`,
      'En Mis liquidaciones puede ver el detalle por cliente y por orden.',
    ],
    '/asesor/liquidaciones',
  );
}

/** E01: bienvenida al terminar el registro (siempre por correo). */
export function bienvenida(evento: Evento): Aviso {
  const nombre = textoOpcional(evento, 'nombre');
  return aviso(
    'BIENVENIDA',
    'Bienvenido a Acciones UD',
    [
      `${nombre ? `Hola, ${nombre}. ` : ''}Su cuenta quedó activa.`,
      'Desde Preferencias > Notificaciones puede elegir qué avisos recibir y por qué canal (correo, SMS, WhatsApp o Telegram).',
    ],
    '/app/perfil',
  );
}

/**
 * Marco de correo de los avisos: el mismo de la plantilla del código (franja con
 * el logo, tarjeta clara, pie), con título, párrafos y un botón opcional.
 */
export function correoAviso(
  titulo: string,
  parrafos: string[],
  enlace?: string,
): string {
  const t = escaparHtml(titulo);
  const cuerpo = parrafos
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${COLOR.texto};">${escaparHtml(p).replaceAll('\n', '<br>')}</p>`,
    )
    .join('\n            ');
  const boton = enlace
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;">
              <tr>
                <td style="background-color:${COLOR.verdeOscuro};border-radius:8px;">
                  <a href="${URL_SITIO}${escaparHtml(enlace)}" style="display:inline-block;padding:11px 22px;font-family:${FUENTE};font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">Ver en Acciones UD</a>
                </td>
              </tr>
            </table>`
    : '';
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${t}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.fondo};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLOR.fondo};">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-collapse:separate;">
        <tr>
          <td style="background-color:${COLOR.marca};border-radius:12px 12px 0 0;padding:22px 32px;border-bottom:3px solid ${COLOR.verde};">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="vertical-align:middle;padding-right:14px;">
                  <img src="${URL_LOGO}" width="40" height="42" alt="Acciones UD" style="display:block;border:0;outline:none;">
                </td>
                <td style="vertical-align:middle;font-family:${FUENTE};">
                  <div style="font-size:18px;font-weight:700;color:${COLOR.marcaTexto};">Acciones UD</div>
                  <div style="font-size:12px;color:${COLOR.verde};">Plataforma de inversión bursátil</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background-color:${COLOR.tarjeta};padding:32px 32px 24px;font-family:${FUENTE};color:${COLOR.texto};border-left:1px solid ${COLOR.borde};border-right:1px solid ${COLOR.borde};">
            <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;font-weight:700;color:${COLOR.texto};">${t}</h1>
            ${cuerpo}
            ${boton}
          </td>
        </tr>
        <tr>
          <td style="background-color:${COLOR.tarjeta};border:1px solid ${COLOR.borde};border-radius:0 0 12px 12px;padding:18px 32px;font-family:${FUENTE};font-size:12px;line-height:1.6;color:${COLOR.textoSuave};">
            Recibe este aviso por sus preferencias de notificación; puede cambiarlas en Acciones UD, Preferencias &gt; Notificaciones.<br>
            Acciones UD · Universidad Distrital Francisco José de Caldas · <a href="${URL_SITIO}" style="color:${COLOR.verdeOscuro};text-decoration:none;">accionesud.online</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

/** Prefijo de las pantallas de cada rol interno en el frontend. */
export type ZonaInterna = 'cumplimiento' | 'admin' | 'junta';

/**
 * E30 `AnomaliaDetectada` (ms09, S7-08) para el propio usuario: un aviso de
 * seguridad, sin el detalle de la regla (es información de cumplimiento). Si la
 * anomalía lo restringió, el aviso de `UsuarioRestringido` ya le explica qué pasa.
 */
export function actividadInusual(evento: Evento, zona: string): Aviso {
  const restringido = evento['restringido'] === true;
  const parrafos = [
    `El ${fechaHora(evento.ocurridoEn, zona)} detectamos actividad inusual en su cuenta y el equipo de cumplimiento la revisará.`,
    restringido
      ? 'Mientras tanto sus operaciones quedaron restringidas; le enviamos el detalle en otro aviso.'
      : 'Por ahora puede seguir operando con normalidad. Si no reconoce las operaciones recientes, cambie su contraseña y comuníquese con soporte.',
  ];
  return aviso(
    'ACTIVIDAD_INUSUAL',
    'Detectamos actividad inusual en su cuenta',
    parrafos,
    '/app/ordenes',
  );
}

/** E30 para el oficial de cumplimiento y el administrador: qué regla y por qué. */
export function anomaliaDetectada(evento: Evento, zona: ZonaInterna): Aviso {
  const nombre = textoOpcional(evento, 'nombreRegla') ?? texto(evento, 'regla');
  const explicacion = textoOpcional(evento, 'explicacion');
  const parrafos = [
    `Regla «${nombre}» sobre el usuario ${texto(evento, 'usuarioId')}.`,
  ];
  if (explicacion) {
    parrafos.push(explicacion);
  }
  parrafos.push(
    evento['restringido'] === true
      ? 'El usuario quedó con operaciones restringidas automáticamente.'
      : 'El usuario sigue operando: revise la alerta y decida si abre un caso.',
  );
  const enlace =
    zona === 'admin' ? '/admin/casos-fraude' : '/cumplimiento/alertas';
  return aviso('ANOMALIA_DETECTADA', `Anomalía: ${nombre}`, parrafos, enlace);
}

const ESTADO_CASO: Record<string, string> = {
  ABIERTO: 'abierto',
  EN_INVESTIGACION: 'en investigación',
  CONFIRMADO: 'confirmado como fraude',
  DESCARTADO: 'descartado',
};

/**
 * `CasoFraudeActualizado` (ms09, S7-08) para el personal interno. Solo la apertura
 * y los cambios de estado generan aviso; las notas y las anomalías vinculadas
 * quedan en el historial del caso. Del usuario solo se muestra la cédula (S7-06).
 */
export function casoFraude(evento: Evento, zona: ZonaInterna): Aviso | null {
  const accion = textoOpcional(evento, 'accion');
  if (accion !== 'APERTURA' && accion !== 'CAMBIO_ESTADO') {
    return null;
  }
  const valor = evento['numero'];
  const numero =
    typeof valor === 'number' || typeof valor === 'string' ? String(valor) : '';
  const estado = texto(evento, 'estado');
  const cedula = textoOpcional(evento, 'numeroDocumento');
  const quien = cedula
    ? `el usuario con cédula ${cedula}`
    : `el usuario ${texto(evento, 'usuarioId')}`;
  const automatico = textoOpcional(evento, 'origen') === 'AUTOMATICO';
  const parrafos =
    accion === 'APERTURA'
      ? [
          `Se abrió ${automatico ? 'automáticamente ' : ''}el caso de fraude ${numero} sobre ${quien}.`,
          textoOpcional(evento, 'resumen') ?? '',
        ].filter(Boolean)
      : [
          `El caso de fraude ${numero} sobre ${quien} quedó ${ESTADO_CASO[estado] ?? estado}.`,
        ];
  if (evento['fraudulento'] === true) {
    parrafos.push(
      'El usuario quedó marcado como fraudulento y con operaciones restringidas sin vencimiento.',
    );
  }
  const titulo =
    accion === 'APERTURA'
      ? `Caso de fraude ${numero} abierto`
      : `Caso de fraude ${numero}: ${ESTADO_CASO[estado] ?? estado}`;
  return aviso(
    'CASO_FRAUDE',
    titulo,
    parrafos,
    `/${zona}/casos-fraude/${encodeURIComponent(texto(evento, 'casoId'))}`,
  );
}
