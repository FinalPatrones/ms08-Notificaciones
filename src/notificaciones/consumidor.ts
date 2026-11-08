import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import amqp from 'amqplib';
import {
  CONFIGURACION_NOTIFICACIONES,
  type ConfiguracionNotificaciones,
} from './configuracion.js';
import { EventoInvalidoError, leerEvento } from './eventos.js';
import { Notificador, esperar } from './notificador.js';

/** Lo que el consumidor usa de un mensaje de amqplib. */
export interface MensajeAmqp {
  content: Buffer;
  properties: { type?: string; messageId?: string };
}

/** Lo que el consumidor usa de un canal de amqplib (permite dobles en las pruebas). */
export interface CanalAmqp {
  prefetch(cantidad: number): Promise<unknown>;
  checkQueue(cola: string): Promise<unknown>;
  consume(
    cola: string,
    alRecibir: (mensaje: MensajeAmqp | null) => void,
    opciones: { noAck: boolean },
  ): Promise<unknown>;
  ack(mensaje: MensajeAmqp): void;
  nack(mensaje: MensajeAmqp, todos: boolean, reencolar: boolean): void;
}

export interface ConexionAmqp {
  createChannel(): Promise<CanalAmqp>;
  on(evento: 'close' | 'error', manejador: (error?: Error) => void): unknown;
  close(): Promise<void>;
}

export type Conectar = (url: string) => Promise<ConexionAmqp>;
export const CONECTAR_AMQP = Symbol('CONECTAR_AMQP');

export const conectarAmqp: Conectar = (url) => amqp.connect(url);

const MS_RECONEXION = 5_000;

/**
 * Consumidor de `ms08.eventos` en `/soporte` (inf02). La topología la crea inf05:
 * aquí solo se comprueba que la cola exista. Confirmación manual: el mensaje se
 * confirma después de procesarlo; si el cuerpo no es un evento va directo a la
 * DLQ (`ms08.eventos.dlq`), y si falla la infraestructura (ms01, MongoDB) se
 * reintenta con espera creciente y luego va a la DLQ, sin frenar la cola.
 */
@Injectable()
export class ConsumidorEventos
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ConsumidorEventos.name);
  private conexion?: ConexionAmqp;
  private detenido = false;
  private reconexion?: NodeJS.Timeout;

  constructor(
    @Inject(CONFIGURACION_NOTIFICACIONES)
    private readonly config: ConfiguracionNotificaciones,
    private readonly notificador: Notificador,
    @Inject(CONECTAR_AMQP) private readonly conectar: Conectar,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.rabbitUrl) {
      this.logger.warn(
        'Sin RABBITMQ_URL_SOPORTE: ms08 no consume eventos (solo envíos bajo demanda)',
      );
      return;
    }
    void this.iniciar();
  }

  async onApplicationShutdown(): Promise<void> {
    this.detenido = true;
    clearTimeout(this.reconexion);
    await this.conexion?.close().catch(() => undefined);
  }

  /** Conecta y empieza a consumir; si falla, lo intenta de nuevo en 5 s. */
  async iniciar(): Promise<void> {
    if (this.detenido || !this.config.rabbitUrl) {
      return;
    }
    try {
      const conexion = await this.conectar(this.config.rabbitUrl);
      this.conexion = conexion;
      conexion.on('error', (error) =>
        this.logger.warn(`Conexión con inf02: ${error?.message ?? 'error'}`),
      );
      conexion.on('close', () => {
        this.conexion = undefined;
        this.programarReconexion('se cerró la conexión con inf02');
      });
      const canal = await conexion.createChannel();
      await canal.prefetch(this.config.prefetch);
      await canal.checkQueue(this.config.cola);
      await canal.consume(
        this.config.cola,
        (mensaje) => void this.manejar(canal, mensaje),
        { noAck: false },
      );
      this.logger.log(`Consumiendo ${this.config.cola} en /soporte`);
    } catch (error) {
      this.programarReconexion(
        error instanceof Error ? error.message : 'error al conectar',
      );
    }
  }

  private programarReconexion(motivo: string): void {
    if (this.detenido || this.reconexion) {
      return;
    }
    this.logger.warn(`${motivo}; nuevo intento en ${MS_RECONEXION / 1000} s`);
    this.reconexion = setTimeout(() => {
      this.reconexion = undefined;
      void this.iniciar();
    }, MS_RECONEXION);
  }

  /** Procesa un mensaje y lo confirma, o lo manda a la DLQ. */
  async manejar(canal: CanalAmqp, mensaje: MensajeAmqp | null): Promise<void> {
    if (!mensaje) {
      // RabbitMQ canceló el consumidor (cola borrada): se reconecta.
      this.programarReconexion('el consumidor fue cancelado');
      return;
    }
    let evento;
    try {
      evento = leerEvento(mensaje.content);
    } catch (error) {
      this.logger.warn(
        `Mensaje ${mensaje.properties.messageId ?? 'sin id'} descartado a la DLQ: ${(error as Error).message}`,
      );
      canal.nack(mensaje, false, false);
      return;
    }
    for (let intento = 1; intento <= this.config.intentosEvento; intento++) {
      try {
        const r = await this.notificador.procesar(evento);
        if (r.tipo !== 'ignorado') {
          this.logger.log(
            `${evento.tipo} ${evento.eventId}: ${r.tipo === 'notificado' ? `${r.avisos} avisos, ${r.duplicados} repetidos` : 'réplica actualizada'}`,
          );
        }
        canal.ack(mensaje);
        return;
      } catch (error) {
        if (error instanceof EventoInvalidoError) {
          this.logger.warn(
            `${evento.tipo} ${evento.eventId} inválido, a la DLQ: ${error.message}`,
          );
          canal.nack(mensaje, false, false);
          return;
        }
        this.logger.warn(
          `${evento.tipo} ${evento.eventId} falló (intento ${intento} de ${this.config.intentosEvento}): ${error instanceof Error ? error.message : 'error'}`,
        );
        if (intento < this.config.intentosEvento) {
          await esperar(this.config.esperaReintentoMs * 2 ** (intento - 1));
        }
      }
    }
    this.logger.error(`${evento.tipo} ${evento.eventId} enviado a la DLQ`);
    canal.nack(mensaje, false, false);
  }
}
