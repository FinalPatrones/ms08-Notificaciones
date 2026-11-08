import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createClient } from 'redis';
import type { Notificacion } from './almacen.js';

/**
 * Aviso en tiempo real: ms08 publica cada notificación nueva en el canal
 * `usuario.{id}` de db04 (Redis Pub/Sub) y ms13 la reenvía por /ws a los
 * sockets abiertos del usuario. Es efímero: si nadie escucha se pierde, y el
 * centro de notificaciones (db03) la sigue mostrando.
 */
export interface PublicadorTiempoReal {
  publicar(usuarioId: string, notificacion: NotificacionVisible): Promise<void>;
}

export const PUBLICADOR_TIEMPO_REAL = Symbol('PUBLICADOR_TIEMPO_REAL');

/** Lo que ve el usuario (sin eventId ni destinatario), igual que GET /notificaciones. */
export type NotificacionVisible = Omit<
  Notificacion,
  'eventId' | 'destinatario'
>;

export function visible(n: Notificacion): NotificacionVisible {
  return {
    id: n.id,
    codigo: n.codigo,
    titulo: n.titulo,
    texto: n.texto,
    ...(n.enlace === undefined ? {} : { enlace: n.enlace }),
    entregas: n.entregas,
    leida: n.leida,
    creadaEn: n.creadaEn,
  };
}

/** Mensaje del canal: `{ tipo, datos }`, el mismo sobre que usa ms13 entre instancias. */
export function mensajeNotificacion(n: NotificacionVisible): string {
  return JSON.stringify({ tipo: 'notificacion', datos: n });
}

/** Sin REDIS_CACHE_URL (local, pruebas): no publica. */
export class SinTiempoReal implements PublicadorTiempoReal {
  publicar(): Promise<void> {
    return Promise.resolve();
  }
}

type ClienteRedis = Pick<
  ReturnType<typeof createClient>,
  'publish' | 'connect' | 'quit' | 'on' | 'isOpen'
>;

/** Publicador sobre db04. Una falla de Redis no afecta el aviso: se registra y sigue. */
export class TiempoRealRedis
  implements PublicadorTiempoReal, OnApplicationShutdown
{
  private readonly logger = new Logger(TiempoRealRedis.name);
  private conectando?: Promise<unknown>;

  constructor(private readonly cliente: ClienteRedis) {
    // Sin este manejador, un error de conexión tumbaría el proceso.
    cliente.on('error', (e: Error) => this.logger.warn(`db04: ${e.message}`));
  }

  static desdeUrl(url: string): TiempoRealRedis {
    return new TiempoRealRedis(createClient({ url }));
  }

  async publicar(usuarioId: string, n: NotificacionVisible): Promise<void> {
    try {
      if (!this.cliente.isOpen) {
        this.conectando ??= this.cliente.connect().finally(() => {
          this.conectando = undefined;
        });
        await this.conectando;
      }
      await this.cliente.publish(
        `usuario.${usuarioId}`,
        mensajeNotificacion(n),
      );
    } catch (error) {
      this.logger.warn(
        `No se publicó el aviso ${n.id} en tiempo real: ${error instanceof Error ? error.message : 'error'}`,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.cliente.isOpen) {
      await this.cliente.quit().catch(() => undefined);
    }
  }
}
