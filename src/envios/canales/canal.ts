/**
 * Puerto de salida de ms08: cada canal (SMS, WhatsApp, correo…) es un
 * adaptador que cumple esta interfaz. Agregar un canal no toca el núcleo.
 */
export const CANALES = ['sms', 'whatsapp'] as const;
export type Canal = (typeof CANALES)[number];

export interface ResultadoCanal {
  /** Identificador del mensaje en el proveedor (SID de Twilio) o uno local. */
  proveedorId: string;
  simulado: boolean;
}

export interface CanalEnvio {
  readonly canal: Canal;
  enviar(destino: string, texto: string): Promise<ResultadoCanal>;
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
