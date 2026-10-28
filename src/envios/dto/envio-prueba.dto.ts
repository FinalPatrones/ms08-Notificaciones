import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { CANALES, type Canal } from '../canales/canal.js';
import { DESCRIPCION_DESTINO, EsDestinoDelCanal } from './destino.js';

/** Cuerpo de `POST /interno/envios/prueba`, para verificar un canal. */
export class EnvioPruebaDto {
  @ApiProperty({ description: DESCRIPCION_DESTINO, example: '+573001234567' })
  @EsDestinoDelCanal()
  destino: string;

  @ApiProperty({ enum: CANALES, example: 'whatsapp' })
  @IsIn(CANALES)
  canal: Canal;

  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 300,
    example: 'Acciones UD: mensaje de prueba.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 300)
  mensaje?: string;
}
