import { IsIn, IsOptional, Matches } from 'class-validator';
import { CANALES, type Canal } from '../canales/canal.js';

export const TELEFONO_E164 = /^\+[1-9]\d{7,14}$/;

/** Cuerpo de `POST /interno/envios/mfa`, que solo invoca ms01. */
export class EnvioMfaDto {
  @Matches(TELEFONO_E164, {
    message: 'destino debe ser un teléfono en formato E.164 (+573001234567)',
  })
  destino: string;

  @Matches(/^\d{6}$/, { message: 'codigo debe tener 6 dígitos' })
  codigo: string;

  @IsOptional()
  @IsIn(CANALES)
  canal: Canal = 'sms';
}
