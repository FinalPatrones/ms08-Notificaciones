/**
 * Configuración de los envíos leída del entorno. En la VPS las variables
 * llegan desde Infisical (prod, /ms08) a /srv/acciones-ud/config/ms08.env.
 */
/** `twilio`: proveedores reales (Twilio para SMS y WhatsApp, Resend para correo, Bot API para Telegram). */
export type ModoEnvio = 'twilio' | 'simulado';

export interface ConfiguracionEnvios {
  modo: ModoEnvio;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioSmsFrom?: string;
  twilioWhatsappFrom?: string;
  resendApiKey?: string;
  resendFrom?: string;
  /** Interruptor único del canal (`TELEGRAM_ACTIVO`, Infisical `/compartidos`). */
  telegramActivo: boolean;
  telegramBotToken?: string;
  /** Base de ms01 para completar la vinculación; la define inf04 (`MS01_URL`). */
  ms01Url?: string;
  pruebasHabilitadas: boolean;
}

export const CONFIGURACION_ENVIOS = Symbol('CONFIGURACION_ENVIOS');

export function leerConfiguracion(
  entorno: NodeJS.ProcessEnv = process.env,
): ConfiguracionEnvios {
  const twilioAccountSid = vacioComoIndefinido(entorno.TWILIO_ACCOUNT_SID);
  const twilioAuthToken = vacioComoIndefinido(entorno.TWILIO_AUTH_TOKEN);
  const modoPedido = vacioComoIndefinido(entorno.NOTIFICACIONES_MODO);

  // Sin modo explícito se usa Twilio solo si hay credenciales.
  let modo: ModoEnvio;
  if (modoPedido === 'twilio' || modoPedido === 'simulado') {
    modo = modoPedido;
  } else if (modoPedido !== undefined) {
    throw new Error(
      `NOTIFICACIONES_MODO inválido: "${modoPedido}" (twilio | simulado)`,
    );
  } else {
    modo = twilioAccountSid && twilioAuthToken ? 'twilio' : 'simulado';
  }

  if (modo === 'twilio' && !(twilioAccountSid && twilioAuthToken)) {
    throw new Error(
      'NOTIFICACIONES_MODO=twilio requiere TWILIO_ACCOUNT_SID y TWILIO_AUTH_TOKEN',
    );
  }

  return {
    modo,
    twilioAccountSid,
    twilioAuthToken,
    twilioSmsFrom: vacioComoIndefinido(entorno.TWILIO_SMS_FROM),
    twilioWhatsappFrom: vacioComoIndefinido(entorno.TWILIO_WHATSAPP_FROM),
    resendApiKey: vacioComoIndefinido(entorno.RESEND_API_KEY),
    resendFrom: vacioComoIndefinido(entorno.RESEND_FROM),
    telegramActivo: entorno.TELEGRAM_ACTIVO === 'true',
    telegramBotToken: vacioComoIndefinido(entorno.TELEGRAM_BOT_TOKEN),
    ms01Url: vacioComoIndefinido(entorno.MS01_URL),
    pruebasHabilitadas: entorno.ENVIOS_PRUEBA_HABILITADOS === 'true',
  };
}

function vacioComoIndefinido(valor: string | undefined): string | undefined {
  const limpio = valor?.trim();
  return limpio ? limpio : undefined;
}
