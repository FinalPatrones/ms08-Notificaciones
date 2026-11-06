import { Injectable } from '@nestjs/common';
import type { Canal } from './canal.js';

export interface MensajeSimulado {
  proveedorId: string;
  canal: Canal;
  destino: string;
  texto: string;
  asunto?: string;
  /** Versión HTML del correo (solo canal correo). */
  html?: string;
  enviadoEn: string;
}

/**
 * Bandeja en memoria de lo que "envió" el modo simulado, al estilo de
 * Mailhog: permite que las pruebas de integración lean el código MFA. Solo
 * existe en modo simulado, donde ningún mensaje llega a una persona real.
 */
@Injectable()
export class BuzonSimulado {
  static readonly CAPACIDAD = 50;
  private readonly mensajes: MensajeSimulado[] = [];

  guardar(mensaje: MensajeSimulado): void {
    this.mensajes.unshift(mensaje);
    this.mensajes.length = Math.min(
      this.mensajes.length,
      BuzonSimulado.CAPACIDAD,
    );
  }

  /** Del más reciente al más antiguo. */
  listar(destino?: string): MensajeSimulado[] {
    return this.mensajes.filter((m) => !destino || m.destino === destino);
  }
}
