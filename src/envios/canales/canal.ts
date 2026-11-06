/**
 * Puerto de salida de ms08: cada canal (SMS, WhatsApp, correo, Telegram…) es un
 * adaptador que cumple esta interfaz. Agregar un canal no toca el núcleo.
 */
export const CANALES = ['sms', 'whatsapp', 'correo', 'telegram'] as const;
export type Canal = (typeof CANALES)[number];

export interface ResultadoCanal {
  /** Identificador del mensaje en el proveedor (SID de Twilio, id de Resend, mensaje de Telegram) o uno local. */
  proveedorId: string;
  simulado: boolean;
}

export interface CanalEnvio {
  readonly canal: Canal;
  /**
   * `asunto` y `html` solo los usa el correo (el `texto` queda como alternativa en
   * texto plano); los canales de texto los ignoran.
   */
  enviar(
    destino: string,
    texto: string,
    asunto?: string,
    html?: string,
  ): Promise<ResultadoCanal>;
}

export const CANALES_ENVIO = Symbol('CANALES_ENVIO');

/** El canal existe pero le falta configuración (por ejemplo, el remitente). */
export class CanalNoConfiguradoError extends Error {
  constructor(
    readonly canal: Canal,
    detalle: string,
  ) {
    super(`Canal ${canal} no configurado: ${detalle}`);
  }
}

/** El proveedor rechazó el mensaje o no respondió. */
export class ProveedorError extends Error {
  constructor(
    readonly canal: Canal,
    readonly codigoProveedor: number | string | undefined,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
