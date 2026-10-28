import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import { EsDestinoDelCanal } from './destino.js';

/** Query de `GET /interno/envios/simulados`: teléfono E.164 o correo. */
export class FiltroSimuladosDto {
  @ApiPropertyOptional({
    description:
      'Teléfono E.164 o correo, codificado en la URL (`%2B57…`): un "+" sin codificar llega como espacio.',
    example: '+573001234567',
  })
  @IsOptional()
  @EsDestinoDelCanal()
  destino?: string;
}
