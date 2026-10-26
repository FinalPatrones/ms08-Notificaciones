import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { CANALES, type Canal } from '../canales/canal.js';
import { TELEFONO_E164 } from './envio-mfa.dto.js';

/** Cuerpo de `POST /interno/envios/prueba`, para verificar un canal. */
export class EnvioPruebaDto {
  @Matches(TELEFONO_E164, {
    message: 'destino debe ser un teléfono en formato E.164 (+573001234567)',
  })
  destino: string;

  @IsIn(CANALES)
  canal: Canal;

  @IsOptional()
  @IsString()
  @Length(1, 300)
  mensaje?: string;
}
