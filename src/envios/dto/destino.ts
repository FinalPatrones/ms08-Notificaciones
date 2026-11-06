import {
  isEmail,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';
import type { Canal } from '../canales/canal.js';

export const TELEFONO_E164 = /^\+[1-9]\d{7,14}$/;

/** `chat_id` de un chat privado de Telegram (lo guarda ms01 al vincular la cuenta). */
export const CHAT_TELEGRAM = /^[1-9]\d{0,19}$/;

export const DESCRIPCION_DESTINO =
  'Teléfono E.164 (`+573001234567`) en `sms` y `whatsapp`; correo electrónico en `correo`; `chat_id` en `telegram`.';

/** Correo: un correo electrónico. SMS y WhatsApp: un teléfono E.164. Telegram: un chat. */
export function destinoValido(destino: unknown, canal?: Canal): boolean {
  if (typeof destino !== 'string') {
    return false;
  }
  if (canal === 'correo') {
    return isEmail(destino);
  }
  if (canal === 'telegram') {
    return CHAT_TELEGRAM.test(destino);
  }
  if (canal === undefined) {
    return (
      TELEFONO_E164.test(destino) ||
      isEmail(destino) ||
      CHAT_TELEGRAM.test(destino)
    );
  }
  return TELEFONO_E164.test(destino);
}

/**
 * Valida `destino` según el `canal` del mismo cuerpo. Sin canal (filtros)
 * acepta teléfono, correo o chat de Telegram.
 */
export function EsDestinoDelCanal() {
  return (objeto: object, propiedad: string) =>
    registerDecorator({
      name: 'esDestinoDelCanal',
      target: objeto.constructor,
      propertyName: propiedad,
      validator: {
        validate: (valor: unknown, args: ValidationArguments) =>
          destinoValido(valor, (args.object as { canal?: Canal }).canal),
        defaultMessage: (args: ValidationArguments) =>
          mensajeDestinoInvalido((args.object as { canal?: Canal }).canal),
      },
    });
}

function mensajeDestinoInvalido(canal?: Canal): string {
  if (canal === 'correo') {
    return 'destino debe ser un correo electrónico';
  }
  if (canal === 'telegram') {
    return 'destino debe ser el chat_id de Telegram';
  }
  const telefono =
    'destino debe ser un teléfono en formato E.164 (+573001234567)';
  return canal ? telefono : `${telefono}, un correo o un chat de Telegram`;
}
