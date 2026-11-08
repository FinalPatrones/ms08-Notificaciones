import type { Canal } from '../envios/canales/canal.js';

/**
 * Tope de envíos por canal en una ventana deslizante de un minuto, para no
 * agotar los planes gratuitos (Twilio Trial, Resend) cuando un evento llega a
 * muchos usuarios (HorarioMercadoCambiado a todos los interesados). Lo que pasa
 * del tope queda como entrega `omitida` por cuota; el centro de notificaciones
 * lo muestra igual.
 */
export class CuotaEnvios {
  private readonly envios = new Map<Canal, number[]>();

  constructor(
    private readonly limites: Record<Canal, number>,
    private readonly ahora: () => number = Date.now,
    private readonly ventanaMs = 60_000,
  ) {}

  /** Reserva un envío; `false` si el canal ya llegó a su tope en la ventana. */
  tomar(canal: Canal): boolean {
    const limite = this.limites[canal];
    const desde = this.ahora() - this.ventanaMs;
    const recientes = (this.envios.get(canal) ?? []).filter((t) => t > desde);
    if (recientes.length >= limite) {
      this.envios.set(canal, recientes);
      return false;
    }
    recientes.push(this.ahora());
    this.envios.set(canal, recientes);
    return true;
  }
}
