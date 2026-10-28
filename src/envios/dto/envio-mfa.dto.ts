import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { CANALES, type Canal } from '../canales/canal.js';
import { DESCRIPCION_DESTINO, EsDestinoDelCanal } from './destino.js';

/** Cuerpo de `POST /interno/envios/mfa`, que solo invoca ms01. */
export class EnvioMfaDto {
  @ApiProperty({ description: DESCRIPCION_DESTINO, example: '+573001234567' })
  @EsDestinoDelCanal()
  destino: string;

  @ApiProperty({ pattern: '^\\d{6}$', example: '123456' })
  @Matches(/^\d{6}$/, { message: 'codigo debe tener 6 dígitos' })
  codigo: string;

  @ApiPropertyOptional({ enum: CANALES, default: 'sms', example: 'whatsapp' })
  @IsOptional()
  @IsIn(CANALES)
  canal: Canal = 'sms';
}
