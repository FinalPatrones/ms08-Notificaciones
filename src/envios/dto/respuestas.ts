import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CANALES, type Canal } from '../canales/canal.js';

/** Respuesta 202 de los envíos (documentación OpenAPI). */
export class ResultadoEnvioRespuesta {
  @ApiProperty({
    format: 'uuid',
    example: '6f1c2a9e-4b7d-4c1e-9a3f-2d8e5b0c7a14',
  })
  id: string;

  @ApiProperty({ enum: ['demanda', 'mfa', 'prueba'], example: 'demanda' })
  tipo: string;

  @ApiProperty({ enum: CANALES, example: 'correo' })
  canal: Canal;

  @ApiProperty({
    description: 'Destino enmascarado; nunca se devuelve completo.',
    example: 'in***@ejemplo.com',
  })
  destino: string;

  @ApiProperty({
    enum: ['aceptado', 'simulado'],
    description: '`aceptado`: el proveedor recibió el mensaje.',
    example: 'aceptado',
  })
  estado: string;

  @ApiProperty({
    description: 'SID de Twilio, id de Resend o `SIM-<uuid>` en modo simulado.',
    example: '01a18094-37ac-7ee1-82f2-1eefcceb3917',
  })
  proveedorId: string;
}

export class MensajeSimuladoRespuesta {
  @ApiProperty({ example: 'SIM-0b6e1f3a-8c2d-4e5f-9a7b-1c3d5e7f9a2b' })
  proveedorId: string;

  @ApiProperty({ enum: CANALES, example: 'whatsapp' })
  canal: Canal;

  @ApiProperty({ description: 'Destino completo.', example: '+573001234567' })
  destino: string;

  @ApiProperty({ example: 'Acciones UD: tu código de verificación es 123456.' })
  texto: string;

  @ApiPropertyOptional({ description: 'Solo en correo.', example: 'Reporte' })
  asunto?: string;

  @ApiProperty({ format: 'date-time', example: '2026-10-27T22:00:00.000Z' })
  enviadoEn: string;
}

export class ErrorValidacionRespuesta {
  @ApiProperty({
    type: [String],
    example: ['destino debe ser un correo electrónico'],
  })
  message: string[];

  @ApiProperty({ example: 'Bad Request' })
  error: string;

  @ApiProperty({ example: 400 })
  statusCode: number;
}

export class ErrorProveedorRespuesta {
  @ApiProperty({ example: 'El proveedor rechazó el envío' })
  message: string;

  @ApiProperty({ enum: CANALES, example: 'whatsapp' })
  canal: Canal;

  @ApiProperty({
    description:
      'Código del proveedor: numérico en Twilio (21654), nombre en Resend (`validation_error`).',
    oneOf: [{ type: 'integer' }, { type: 'string' }],
    example: 21654,
  })
  codigoProveedor: number | string;
}
