import { IsOptional, Matches } from 'class-validator';
import { TELEFONO_E164 } from './envio-mfa.dto.js';

/** Query de `GET /interno/envios/simulados`. */
export class FiltroSimuladosDto {
  @IsOptional()
  @Matches(TELEFONO_E164, {
    message: 'destino debe ser un teléfono en formato E.164 (+573001234567)',
  })
  destino?: string;
}
