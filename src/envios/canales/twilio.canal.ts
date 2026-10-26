import type twilio from 'twilio';
import {
  type Canal,
  type CanalEnvio,
  CanalNoConfiguradoError,
  ProveedorError,
  type ResultadoCanal,
} from './canal.js';

/** Subconjunto del cliente de Twilio que usa ms08 (facilita las pruebas). */
export type ClienteTwilio = Pick<twilio.Twilio, 'messages'>;

export const CLIENTE_TWILIO = Symbol('CLIENTE_TWILIO');

/**
 * Adaptador de Twilio (ext05) para SMS y WhatsApp. WhatsApp usa el mismo API
 * de mensajes con el prefijo `whatsapp:` en origen y destino.
 */
export class TwilioCanal implements CanalEnvio {
  constructor(
    readonly canal: Canal,
    private readonly cliente: ClienteTwilio,
    private readonly remitente: string | undefined,
  ) {}

  async enviar(destino: string, texto: string): Promise<ResultadoCanal> {
    if (!this.remitente) {
      throw new CanalNoConfiguradoError(
        this.canal,
        this.canal === 'sms'
          ? 'falta TWILIO_SMS_FROM'
          : 'falta TWILIO_WHATSAPP_FROM',
      );
    }
    const prefijo = this.canal === 'whatsapp' ? 'whatsapp:' : '';
    try {
      const mensaje = await this.cliente.messages.create({
        to: prefijo + destino,
        from: prefijo + this.remitente.replace(/^whatsapp:/, ''),
        body: texto,
      });
      return { proveedorId: mensaje.sid, simulado: false };
    } catch (error) {
      const { code, message } = error as { code?: number; message?: string };
      throw new ProveedorError(
        this.canal,
        code,
        `Twilio rechazó el envío${code ? ` (código ${code})` : ''}: ${message ?? 'sin detalle'}`,
      );
    }
  }
}
