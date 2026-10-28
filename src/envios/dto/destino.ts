import {
  isEmail,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';
import type { Canal } from '../canales/canal.js';

export const TELEFONO_E164 = /^\+[1-9]\d{7,14}$/;

export const DESCRIPCION_DESTINO =
  'Teléfono E.164 (`+573001234567`) en `sms` y `whatsapp`; correo electrónico en `correo`.';

/** El correo exige un correo electrónico; SMS y WhatsApp, un teléfono E.164. */
export function destinoValido(destino: unknown, canal?: Canal): boolean {
  if (typeof destino !== 'string') {
    return false;
  }
  if (canal === 'correo') {
    return isEmail(destino);
  }
  if (canal === undefined) {
    return TELEFONO_E164.test(destino) || isEmail(destino);
  }
  return TELEFONO_E164.test(destino);
}

/**
 * Valida `destino` según el `canal` del mismo cuerpo. Sin canal (filtros)
 * acepta tanto teléfono como correo.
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
          (args.object as { canal?: Canal }).canal === 'correo'
            ? 'destino debe ser un correo electrónico'
            : 'destino debe ser un teléfono en formato E.164 (+573001234567)' +
              ((args.object as { canal?: Canal }).canal ? '' : ' o un correo'),
      },
    });
}
