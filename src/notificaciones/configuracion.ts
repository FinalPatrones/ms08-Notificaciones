import type { Canal } from '../envios/canales/canal.js';

/**
 * Configuración de los avisos por eventos. `MONGO_URL` y `RABBITMQ_URL_SOPORTE`
 * llegan en `ms08.datos.env` (rol `bases_datos` de inf05); lo demás tiene valores
 * por defecto y puede ajustarse en Infisical (`/ms08`).
 */
export interface ConfiguracionNotificaciones {
  /** Sin URL se usa el almacén en memoria (solo desarrollo y pruebas). */
  mongoUrl?: string;
  /** Sin URL no se consumen eventos (el resto de ms08 funciona igual). */
  rabbitUrl?: string;
  /** db04: canal usuario.{id} para el aviso en tiempo real (ms13). */
  redisUrl?: string;
  cola: string;
  prefetch: number;
  /** Zona en la que se muestran fechas y horas a los usuarios. */
  zona: string;
  /** Destinos de las alarmas técnicas: `correo:ops@x.com,telegram:123`. */
  destinosAlarmas: { canal: Canal; destino: string }[];
  cuotas: Record<Canal, number>;
  /** Intentos por canal cuando el proveedor falla (1 = sin reintento). */
  intentosProveedor: number;
  /** Espera base entre reintentos; se duplica en cada uno. */
  esperaReintentoMs: number;
  /** Intentos de un evento antes de mandarlo a la DLQ (ms01 o Mongo caídos). */
  intentosEvento: number;
}

export const CONFIGURACION_NOTIFICACIONES = Symbol(
  'CONFIGURACION_NOTIFICACIONES',
);

const CANALES_ALARMA: Record<string, Canal> = {
  correo: 'correo',
  email: 'correo',
  sms: 'sms',
  whatsapp: 'whatsapp',
  telegram: 'telegram',
};

function limpio(valor: string | undefined): string | undefined {
  const v = valor?.trim();
  return v ? v : undefined;
}

function entero(
  entorno: NodeJS.ProcessEnv,
  clave: string,
  porDefecto: number,
  minimo = 0,
): number {
  const texto = limpio(entorno[clave]);
  if (texto === undefined) {
    return porDefecto;
  }
  const valor = Number(texto);
  if (!Number.isInteger(valor) || valor < minimo) {
    throw new Error(`${clave} inválido: "${texto}" (entero >= ${minimo})`);
  }
  return valor;
}

export function leerDestinosAlarmas(
  texto: string | undefined,
): { canal: Canal; destino: string }[] {
  return (limpio(texto) ?? '')
    .split(',')
    .map((parte) => parte.trim())
    .filter((parte) => parte !== '')
    .map((parte) => {
      const separador = parte.indexOf(':');
      const canal = CANALES_ALARMA[parte.slice(0, separador).toLowerCase()];
      const destino = parte.slice(separador + 1).trim();
      if (separador < 1 || !canal || destino === '') {
        throw new Error(
          `ALARMAS_TECNICAS_DESTINOS inválido: "${parte}" (canal:destino, canal = correo, sms, whatsapp o telegram)`,
        );
      }
      return { canal, destino };
    });
}

export function leerConfiguracionNotificaciones(
  entorno: NodeJS.ProcessEnv = process.env,
): ConfiguracionNotificaciones {
  const zona = limpio(entorno.NOTIFICACIONES_ZONA) ?? 'America/Bogota';
  try {
    new Intl.DateTimeFormat('es-CO', { timeZone: zona });
  } catch {
    throw new Error(`NOTIFICACIONES_ZONA inválida: "${zona}" (zona IANA)`);
  }
  return {
    mongoUrl: limpio(entorno.MONGO_URL),
    rabbitUrl: limpio(entorno.RABBITMQ_URL_SOPORTE),
    redisUrl: limpio(entorno.REDIS_CACHE_URL),
    cola: limpio(entorno.RABBITMQ_COLA) ?? 'ms08.eventos',
    prefetch: entero(entorno, 'RABBITMQ_PREFETCH', 10, 1),
    zona,
    destinosAlarmas: leerDestinosAlarmas(entorno.ALARMAS_TECNICAS_DESTINOS),
    cuotas: {
      sms: entero(entorno, 'CUOTA_SMS_MINUTO', 10),
      whatsapp: entero(entorno, 'CUOTA_WHATSAPP_MINUTO', 20),
      correo: entero(entorno, 'CUOTA_CORREO_MINUTO', 60),
      telegram: entero(entorno, 'CUOTA_TELEGRAM_MINUTO', 30),
    },
    intentosProveedor: entero(entorno, 'NOTIFICACIONES_INTENTOS', 3, 1),
    esperaReintentoMs: entero(entorno, 'NOTIFICACIONES_ESPERA_MS', 1000),
    intentosEvento: entero(entorno, 'EVENTOS_INTENTOS', 3, 1),
  };
}
