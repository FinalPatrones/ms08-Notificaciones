import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  BuzonSimulado,
  type MensajeSimulado,
} from './canales/buzon-simulado.js';
import {
  type Canal,
  type CanalEnvio,
  CANALES_ENVIO,
  CanalNoConfiguradoError,
  ProveedorError,
} from './canales/canal.js';
import {
  CONFIGURACION_ENVIOS,
  type ConfiguracionEnvios,
} from './configuracion.js';
import type { EnvioDto } from './dto/envio.dto.js';
import type { EnvioMfaDto } from './dto/envio-mfa.dto.js';
import type { EnvioPruebaDto } from './dto/envio-prueba.dto.js';
import { enmascararDestino } from './enmascarar.js';
import { correoCodigo, textoCodigo } from './plantillas/correo-codigo.js';
import { correoAviso } from '../notificaciones/plantillas.js';

export type TipoEnvio = 'mfa' | 'prueba' | 'demanda';

export interface ResultadoEnvio {
  id: string;
  tipo: TipoEnvio;
  canal: Canal;
  destino: string;
  estado: 'aceptado' | 'simulado';
  proveedorId: string;
}

export const MINUTOS_VIGENCIA_MFA = 5;

@Injectable()
export class EnviosService {
  private readonly logger = new Logger(EnviosService.name);
  private readonly canales: Map<Canal, CanalEnvio>;

  constructor(
    @Inject(CANALES_ENVIO) canales: CanalEnvio[],
    @Inject(CONFIGURACION_ENVIOS)
    private readonly configuracion: ConfiguracionEnvios,
    private readonly buzon: BuzonSimulado,
  ) {
    this.canales = new Map(canales.map((c) => [c.canal, c]));
  }

  /**
   * Envío inmediato del código MFA. Por correo va con la plantilla HTML de la marca
   * y su alternativa en texto; por SMS o WhatsApp, solo el texto. El código no se
   * registra en ningún log.
   */
  enviarMfa(dto: EnvioMfaDto): Promise<ResultadoEnvio> {
    if (dto.canal === 'correo') {
      const correo = correoCodigo(dto.codigo, MINUTOS_VIGENCIA_MFA);
      return this.enviar(
        'mfa',
        dto.canal,
        dto.destino,
        correo.texto,
        correo.asunto,
        correo.html,
      );
    }
    return this.enviar(
      'mfa',
      dto.canal,
      dto.destino,
      textoCodigo(dto.codigo, MINUTOS_VIGENCIA_MFA),
    );
  }

  /**
   * Envío bajo demanda (reportes, administración) con el texto del llamador. Por
   * correo va con la misma plantilla HTML de los avisos (franja con el logo, tarjeta
   * clara y pie): `titulo` es el encabezado (si falta, el asunto), cada bloque del
   * mensaje separado por una línea en blanco es un párrafo, y `enlace` agrega el
   * botón "Ver en Acciones UD". El texto queda como alternativa del HTML.
   */
  enviarBajoDemanda(dto: EnvioDto): Promise<ResultadoEnvio> {
    const html =
      dto.canal === 'correo'
        ? correoAviso(
            dto.titulo ?? dto.asunto ?? 'Acciones UD',
            parrafosDe(dto.mensaje),
            dto.enlace,
          )
        : undefined;
    return this.enviar(
      'demanda',
      dto.canal,
      dto.destino,
      dto.mensaje,
      dto.asunto,
      html,
    );
  }

  enviarPrueba(dto: EnvioPruebaDto): Promise<ResultadoEnvio> {
    if (!this.configuracion.pruebasHabilitadas) {
      // 404 para no anunciar el endpoint donde está apagado.
      throw new NotFoundException();
    }
    const texto =
      dto.mensaje ??
      'Acciones UD: mensaje de prueba del servicio de notificaciones.';
    return this.enviar(
      'prueba',
      dto.canal,
      dto.destino,
      texto,
      'Acciones UD: mensaje de prueba',
    );
  }

  /** Bandeja del modo simulado; solo existe con modo simulado y pruebas habilitadas. */
  listarSimulados(destino?: string): MensajeSimulado[] {
    if (
      this.configuracion.modo !== 'simulado' ||
      !this.configuracion.pruebasHabilitadas
    ) {
      throw new NotFoundException();
    }
    return this.buzon.listar(destino);
  }

  private async enviar(
    tipo: TipoEnvio,
    canal: Canal,
    destino: string,
    texto: string,
    asunto?: string,
    html?: string,
  ): Promise<ResultadoEnvio> {
    const adaptador = this.canales.get(canal);
    if (!adaptador) {
      throw new ServiceUnavailableException(`Canal ${canal} no disponible`);
    }
    const id = randomUUID();
    const destinoVisible = enmascararDestino(destino);
    try {
      const resultado = await adaptador.enviar(destino, texto, asunto, html);
      this.logger.log(
        `Envío ${id} (${tipo}) por ${canal} a ${destinoVisible}: ${resultado.proveedorId}`,
      );
      return {
        id,
        tipo,
        canal,
        destino: destinoVisible,
        estado: resultado.simulado ? 'simulado' : 'aceptado',
        proveedorId: resultado.proveedorId,
      };
    } catch (error) {
      if (error instanceof CanalNoConfiguradoError) {
        this.logger.error(`Envío ${id} (${tipo}): ${error.message}`);
        throw new ServiceUnavailableException(error.message);
      }
      if (error instanceof ProveedorError) {
        this.logger.warn(
          `Envío ${id} (${tipo}) a ${destinoVisible} falló: ${error.message}`,
        );
        throw new BadGatewayException({
          message: 'El proveedor rechazó el envío',
          canal,
          codigoProveedor: error.codigoProveedor,
        });
      }
      throw error;
    }
  }
}

/** Bloques del mensaje separados por una línea en blanco (los saltos simples se conservan). */
export function parrafosDe(mensaje: string): string[] {
  return mensaje
    .split(/\r?\n[ \t]*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}
