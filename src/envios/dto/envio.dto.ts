import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import { CANALES, type Canal } from '../canales/canal.js';
import { DESCRIPCION_DESTINO, EsDestinoDelCanal } from './destino.js';

/** 1600 es el máximo de Twilio por mensaje; se aplica igual al correo. */
export const LARGO_MAXIMO_MENSAJE = 1600;

/** Cuerpo de `POST /interno/envios`: envío bajo demanda por un canal. */
export class EnvioDto {
  @ApiProperty({ enum: CANALES, example: 'correo' })
  @IsIn(CANALES)
  canal: Canal;

  @ApiProperty({
    description: DESCRIPCION_DESTINO,
    example: 'inversionista@ejemplo.com',
  })
  @EsDestinoDelCanal()
  destino: string;

  @ApiProperty({
    minLength: 1,
    maxLength: LARGO_MAXIMO_MENSAJE,
    example: 'Hola, tu reporte mensual está listo.',
  })
  @IsString()
  @Length(1, LARGO_MAXIMO_MENSAJE)
  mensaje: string;

  /** Obligatorio en el correo; SMS y WhatsApp no lo usan. */
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 200,
    description: 'Obligatorio en `correo`; SMS y WhatsApp lo ignoran.',
    example: 'Tu reporte mensual',
  })
  @ValidateIf((o: EnvioDto) => o.canal === 'correo' || o.asunto !== undefined)
  @IsString()
  @Length(1, 200)
  asunto?: string;

  /** Encabezado del correo (plantilla de los avisos); si falta, se usa el asunto. */
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 120,
    description:
      'Encabezado del correo; si falta, se usa el asunto. Otros canales lo ignoran.',
    example: 'Su reporte mensual de noviembre de 2026',
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  titulo?: string;

  /** Ruta del frontend para el botón "Ver en Acciones UD" del correo. */
  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Ruta del frontend (empieza por /) para el botón del correo.',
    example: '/app/reportes',
  })
  @IsOptional()
  @Matches(/^\/[A-Za-z0-9/_\-?=&.]{0,199}$/)
  enlace?: string;
}
