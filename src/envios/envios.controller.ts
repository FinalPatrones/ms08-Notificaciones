import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ETIQUETA_INTERNO } from '../docs/openapi.js';
import type { MensajeSimulado } from './canales/buzon-simulado.js';
import { EnvioDto } from './dto/envio.dto.js';
import { EnvioMfaDto } from './dto/envio-mfa.dto.js';
import { EnvioPruebaDto } from './dto/envio-prueba.dto.js';
import { FiltroSimuladosDto } from './dto/filtro-simulados.dto.js';
import {
  ErrorProveedorRespuesta,
  ErrorValidacionRespuesta,
  MensajeSimuladoRespuesta,
  ResultadoEnvioRespuesta,
} from './dto/respuestas.js';
import { EnviosService, type ResultadoEnvio } from './envios.service.js';

/** Respuestas comunes de los tres envíos. */
function RespuestasDeEnvio(): MethodDecorator {
  return (objetivo, propiedad, descriptor) => {
    ApiAcceptedResponse({
      type: ResultadoEnvioRespuesta,
      description:
        'El proveedor aceptó el mensaje (o el modo simulado lo guardó).',
    })(objetivo, propiedad, descriptor);
    ApiBadRequestResponse({
      type: ErrorValidacionRespuesta,
      description:
        'Cuerpo inválido, destino que no corresponde al canal o campos fuera del contrato.',
    })(objetivo, propiedad, descriptor);
    ApiBadGatewayResponse({
      type: ErrorProveedorRespuesta,
      description: 'Twilio, Resend o Telegram rechazó el envío.',
    })(objetivo, propiedad, descriptor);
    ApiServiceUnavailableResponse({
      description:
        'Al canal le falta configuración (TWILIO_SMS_FROM, TWILIO_WHATSAPP_FROM, RESEND_API_KEY, RESEND_FROM o TELEGRAM_BOT_TOKEN con TELEGRAM_ACTIVO=true).',
    })(objetivo, propiedad, descriptor);
  };
}

/**
 * Rutas internas: solo existen en la red `backend` y nunca se publican en
 * inf01. El proveedor confirma la entrega más tarde, por eso responden 202.
 */
@ApiTags(ETIQUETA_INTERNO)
@Controller('interno/envios')
export class EnviosController {
  constructor(private readonly envios: EnviosService) {}

  /** Envío bajo demanda por SMS, WhatsApp, correo o Telegram. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Envío bajo demanda por SMS, WhatsApp, correo o Telegram',
    description:
      'Para reportes y administración. El correo exige `asunto`. WhatsApp sandbox solo acepta texto libre durante 24 h después de que el usuario escribe al sandbox (si no, 502 con 21654).',
  })
  @RespuestasDeEnvio()
  enviar(@Body() dto: EnvioDto): Promise<ResultadoEnvio> {
    return this.envios.enviarBajoDemanda(dto);
  }

  @Post('mfa')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Envío inmediato del código MFA (solo ms01)',
    description:
      'El código vence en 5 minutos. La respuesta nunca incluye el código ni el destino completo.',
  })
  @RespuestasDeEnvio()
  enviarMfa(@Body() dto: EnvioMfaDto): Promise<ResultadoEnvio> {
    return this.envios.enviarMfa(dto);
  }

  @Post('prueba')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Mensaje de prueba por un canal',
    description: 'Solo con `ENVIOS_PRUEBA_HABILITADOS=true`.',
  })
  @RespuestasDeEnvio()
  @ApiNotFoundResponse({ description: 'Pruebas deshabilitadas.' })
  enviarPrueba(@Body() dto: EnvioPruebaDto): Promise<ResultadoEnvio> {
    return this.envios.enviarPrueba(dto);
  }

  /** Bandeja del modo simulado, del más reciente al más antiguo. */
  @Get('simulados')
  @ApiOperation({
    summary: 'Buzón del modo simulado (últimos 50)',
    description:
      'Solo en modo simulado con `ENVIOS_PRUEBA_HABILITADOS=true`. Las pruebas de integración leen aquí el código MFA.',
  })
  @ApiOkResponse({ type: [MensajeSimuladoRespuesta] })
  @ApiBadRequestResponse({ type: ErrorValidacionRespuesta })
  @ApiNotFoundResponse({
    description: 'Fuera del modo simulado o con las pruebas deshabilitadas.',
  })
  listarSimulados(@Query() filtro: FiltroSimuladosDto): MensajeSimulado[] {
    return this.envios.listarSimulados(filtro.destino);
  }
}
