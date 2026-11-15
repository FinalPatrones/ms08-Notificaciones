import {
  AdministracionController,
  CONSULTA_PROVEEDORES,
} from '../administracion/administracion.controller.js';
import { ConsultaProveedores } from '../administracion/proveedores.js';
import {
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { MongoClient } from 'mongodb';
import {
  CONFIGURACION_ENVIOS,
  type ConfiguracionEnvios,
} from '../envios/configuracion.js';
import { EnviosModule } from '../envios/envios.module.js';
import {
  ALMACEN_NOTIFICACIONES,
  type AlmacenNotificaciones,
} from './almacen.js';
import { AlmacenMemoria } from './almacen-memoria.js';
import { AlmacenMongo } from './almacen-mongo.js';
import {
  CONFIGURACION_NOTIFICACIONES,
  type ConfiguracionNotificaciones,
  leerConfiguracionNotificaciones,
} from './configuracion.js';
import {
  CONECTAR_AMQP,
  ConsumidorEventos,
  conectarAmqp,
} from './consumidor.js';
import { CuotaEnvios } from './cuota.js';
import { DIRECTORIO, DirectorioMs01 } from './directorio.js';
import { NotificacionesController } from './notificaciones.controller.js';
import { Notificador } from './notificador.js';
import {
  PUBLICADOR_TIEMPO_REAL,
  type PublicadorTiempoReal,
  SinTiempoReal,
  TiempoRealRedis,
} from './tiempo-real.js';

const CLIENTE_MONGO = Symbol('CLIENTE_MONGO');

/** Cierra la conexión con db03 al apagar el contenedor. */
@Injectable()
class CierreMongo implements OnApplicationShutdown {
  constructor(
    @Inject(CLIENTE_MONGO) private readonly cliente: MongoClient | null,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await this.cliente?.close();
  }
}

/**
 * Avisos por eventos (S5-02 · S6-03b) y centro de notificaciones. Con
 * `MONGO_URL` guarda en db03; sin ella, en memoria (desarrollo y pruebas).
 */
@Module({
  imports: [EnviosModule],
  controllers: [NotificacionesController, AdministracionController],
  providers: [
    {
      provide: CONFIGURACION_NOTIFICACIONES,
      useFactory: () => leerConfiguracionNotificaciones(),
    },
    {
      provide: CLIENTE_MONGO,
      inject: [CONFIGURACION_NOTIFICACIONES],
      // El driver conecta en la primera operación: si db03 no está, ms08 arranca
      // igual y los eventos se reintentan hasta la DLQ.
      useFactory: (c: ConfiguracionNotificaciones): MongoClient | null =>
        c.mongoUrl
          ? new MongoClient(c.mongoUrl, {
              serverSelectionTimeoutMS: 5_000,
              appName: 'ms08',
            })
          : null,
    },
    {
      provide: ALMACEN_NOTIFICACIONES,
      inject: [CLIENTE_MONGO],
      useFactory: (cliente: MongoClient | null): AlmacenNotificaciones => {
        const logger = new Logger('NotificacionesModule');
        if (!cliente) {
          logger.warn(
            'Sin MONGO_URL: historial y preferencias en memoria (solo desarrollo)',
          );
          return new AlmacenMemoria();
        }
        const almacen = new AlmacenMongo(cliente.db());
        almacen
          .crearIndices()
          .catch((e: Error) =>
            logger.warn(
              `No se pudieron crear los índices en db03: ${e.message}`,
            ),
          );
        return almacen;
      },
    },
    {
      provide: DIRECTORIO,
      inject: [CONFIGURACION_ENVIOS],
      useFactory: (c: ConfiguracionEnvios) => new DirectorioMs01(c.ms01Url),
    },
    {
      provide: CuotaEnvios,
      inject: [CONFIGURACION_NOTIFICACIONES],
      useFactory: (c: ConfiguracionNotificaciones) => new CuotaEnvios(c.cuotas),
    },
    { provide: CONECTAR_AMQP, useValue: conectarAmqp },
    {
      provide: PUBLICADOR_TIEMPO_REAL,
      inject: [CONFIGURACION_NOTIFICACIONES],
      useFactory: (c: ConfiguracionNotificaciones): PublicadorTiempoReal => {
        if (!c.redisUrl) {
          new Logger('NotificacionesModule').warn(
            'Sin REDIS_CACHE_URL: los avisos no se publican en tiempo real (ms13)',
          );
          return new SinTiempoReal();
        }
        return TiempoRealRedis.desdeUrl(c.redisUrl);
      },
    },
    {
      provide: CONSULTA_PROVEEDORES,
      inject: [CONFIGURACION_ENVIOS],
      useFactory: (c: ConfiguracionEnvios) => new ConsultaProveedores(c),
    },
    CierreMongo,
    Notificador,
    ConsumidorEventos,
  ],
})
export class NotificacionesModule {}
