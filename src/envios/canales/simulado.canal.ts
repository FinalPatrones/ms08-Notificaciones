import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { BuzonSimulado } from './buzon-simulado.js';
import type { Canal, CanalEnvio, ResultadoCanal } from './canal.js';
import { enmascararDestino } from '../enmascarar.js';

/**
 * Canal sin proveedor para desarrollo y pruebas de integración: no envía nada
 * ni registra el texto en el log (podría contener un código MFA); lo deja en
 * el buzón simulado.
 */
export class SimuladoCanal implements CanalEnvio {
  private readonly logger = new Logger(SimuladoCanal.name);

  constructor(
    readonly canal: Canal,
    private readonly buzon?: BuzonSimulado,
  ) {}

  enviar(
    destino: string,
    texto: string,
    asunto?: string,
    html?: string,
  ): Promise<ResultadoCanal> {
    const proveedorId = `SIM-${randomUUID()}`;
    this.buzon?.guardar({
      proveedorId,
      canal: this.canal,
      destino,
      texto,
      ...(asunto === undefined ? {} : { asunto }),
      ...(html === undefined ? {} : { html }),
      enviadoEn: new Date().toISOString(),
    });
    this.logger.log(
      `[simulado] ${this.canal} a ${enmascararDestino(destino)} (${texto.length} caracteres)`,
    );
    return Promise.resolve({ proveedorId, simulado: true });
  }
}
