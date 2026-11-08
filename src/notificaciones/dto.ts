import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { CANALES } from '../envios/canales/canal.js';

/** Filtros de `GET /notificaciones`. */
export class FiltroNotificacionesDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  tamano = 20;

  @ApiPropertyOptional({
    default: false,
    description: 'Solo las que no se han leído.',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  soloNoLeidas = false;
}

export class EntregaRespuesta {
  @ApiProperty({ enum: CANALES, example: 'correo' })
  canal!: string;

  @ApiProperty({
    enum: ['enviado', 'simulado', 'fallido', 'omitido'],
    example: 'enviado',
    description:
      '`omitido`: no se intentó (sin correo o teléfono, sin Telegram vinculado o cuota del canal agotada).',
  })
  estado!: string;

  @ApiPropertyOptional({
    example: 'sin_vinculo',
    description:
      'sin_correo · sin_telefono · sin_vinculo · cuota · canal_no_configurado · proveedor[:código]',
  })
  detalle?: string;

  @ApiProperty({ example: 1 })
  intentos!: number;

  @ApiProperty({ example: '2026-11-08T14:31:03.120Z' })
  en!: string;
}

export class NotificacionRespuesta {
  @ApiProperty({
    example:
      '6f1c9a2e-3b7d-4e0a-9c55-0b8f1e2d4a11:0b6e2f7c-5a1d-4c3e-8f90-2d7a6b1c9e34',
  })
  id!: string;

  @ApiProperty({
    example: 'ORDEN_EJECUTADA',
    description:
      'ORDEN_EJECUTADA · ORDEN_RECHAZADA · ORDEN_CANCELADA · ORDEN_ESTADO · SALDO_ACTUALIZADO · MERCADO_APERTURA · MERCADO_CIERRE · HORARIO_MERCADO · ALERTA_PRECIO · BIENVENIDA',
  })
  codigo!: string;

  @ApiProperty({ example: 'Orden ejecutada: AAPL' })
  titulo!: string;

  @ApiProperty({
    example:
      'Acciones UD: Su orden de compra de 10 AAPL se ejecutó a US$ 228,41 por acción (US$ 2.284,10) el 8 nov 2026, 9:31 a. m. GMT-5.',
  })
  texto!: string;

  @ApiPropertyOptional({
    example: '/app/acciones/AAPL',
    description:
      'Ruta del frontend: la acción (órdenes y alertas), /app/fondos (saldo), /app/mercados (mercado y horario) o /app/perfil (bienvenida).',
  })
  enlace?: string;

  @ApiProperty({ type: [EntregaRespuesta] })
  entregas!: EntregaRespuesta[];

  @ApiProperty({ example: false })
  leida!: boolean;

  @ApiProperty({ example: '2026-11-08T14:31:02.418Z' })
  creadaEn!: string;
}

export class PaginaNotificacionesRespuesta {
  @ApiProperty({ type: [NotificacionRespuesta] })
  items!: NotificacionRespuesta[];

  @ApiProperty({ example: 42 })
  total!: number;

  @ApiProperty({ example: 3, description: 'Sin leer, sin importar el filtro.' })
  noLeidas!: number;

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamano!: number;
}

export class TodasLeidasRespuesta {
  @ApiProperty({ example: 3 })
  marcadas!: number;
}
