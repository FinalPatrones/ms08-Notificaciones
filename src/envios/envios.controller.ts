import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import type { MensajeSimulado } from './canales/buzon-simulado.js';
import { EnvioMfaDto } from './dto/envio-mfa.dto.js';
import { EnvioPruebaDto } from './dto/envio-prueba.dto.js';
import { FiltroSimuladosDto } from './dto/filtro-simulados.dto.js';
import { EnviosService, type ResultadoEnvio } from './envios.service.js';

/**
 * Rutas internas: solo existen en la red `backend` y nunca se publican en
 * inf01. El proveedor confirma la entrega más tarde, por eso responden 202.
 */
@Controller('interno/envios')
export class EnviosController {
  constructor(private readonly envios: EnviosService) {}

  @Post('mfa')
  @HttpCode(HttpStatus.ACCEPTED)
  enviarMfa(@Body() dto: EnvioMfaDto): Promise<ResultadoEnvio> {
    return this.envios.enviarMfa(dto);
  }

  @Post('prueba')
  @HttpCode(HttpStatus.ACCEPTED)
  enviarPrueba(@Body() dto: EnvioPruebaDto): Promise<ResultadoEnvio> {
    return this.envios.enviarPrueba(dto);
  }

  /** Bandeja del modo simulado, del más reciente al más antiguo. */
  @Get('simulados')
  listarSimulados(@Query() filtro: FiltroSimuladosDto): MensajeSimulado[] {
    return this.envios.listarSimulados(filtro.destino);
  }
}
