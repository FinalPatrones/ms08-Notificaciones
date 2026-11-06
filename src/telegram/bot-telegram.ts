import {
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  TelegramCanal,
  urlTelegram,
} from '../envios/canales/telegram.canal.js';
import type { ConfiguracionEnvios } from '../envios/configuracion.js';

export const TEXTO_VINCULADA =
  'Listo: su cuenta de Acciones UD quedó vinculada. Aquí recibirá los avisos que elija en sus preferencias.';
export const TEXTO_INVALIDO =
  'El enlace no es válido o ya venció. Genere uno nuevo en Acciones UD, en Preferencias > Notificaciones.';
export const TEXTO_OCUPADA =
  'Esta cuenta de Telegram ya está vinculada a otro usuario de Acciones UD. Desvincúlela allí primero.';
export const TEXTO_FALLA =
  'No pudimos vincular su cuenta en este momento. Inténtelo de nuevo en unos minutos.';
export const TEXTO_AYUDA =
  'Hola, soy el bot de Acciones UD. Para recibir avisos, ingrese a Acciones UD y vincule Telegram en Preferencias > Notificaciones.';

/** Lo que Telegram admite como parámetro de `/start`. */
const COMANDO_START = /^\/start(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/;
const SEGUNDOS_ESPERA_TELEGRAM = 25;
const MS_MARGEN_TELEGRAM = 10_000;
const MS_TIMEOUT_MS01 = 5_000;

interface ActualizacionTelegram {
  update_id: number;
  message?: {
    text?: string;
    chat?: { id?: number; type?: string };
  };
}

/**
 * Lee los mensajes del bot por long polling (`getUpdates`) y completa la
 * vinculación que inició el usuario en ms01. Con una sola instancia de ms08 no
 * hace falta webhook: no abre ninguna ruta pública. Solo corre con
 * `TELEGRAM_ACTIVO=true`, token, `MS01_URL` y proveedores reales.
 */
export class BotTelegram
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(BotTelegram.name);
  private readonly parada = new AbortController();
  private readonly canal: TelegramCanal;
  private desplazamiento = 0;

  constructor(
    private readonly configuracion: ConfiguracionEnvios,
    private readonly http: typeof fetch = fetch,
    private readonly msEsperaTrasError = 5_000,
  ) {
    this.canal = new TelegramCanal(configuracion.telegramBotToken, http);
  }

  get activo(): boolean {
    return (
      this.configuracion.modo === 'twilio' &&
      this.configuracion.telegramActivo &&
      this.configuracion.telegramBotToken !== undefined &&
      this.configuracion.ms01Url !== undefined
    );
  }

  onApplicationBootstrap(): void {
    if (this.activo) {
      this.logger.log('Bot de Telegram activo (long polling)');
      void this.leerSinFin();
    }
  }

  onApplicationShutdown(): void {
    this.parada.abort();
  }

  private async leerSinFin(): Promise<void> {
    while (!this.parada.signal.aborted) {
      await this.consultarUnaVez();
    }
  }

  /** Una vuelta de lectura. Un fallo se registra sin el token y se reintenta. */
  async consultarUnaVez(): Promise<void> {
    try {
      const actualizaciones = await this.leerActualizaciones();
      for (const actualizacion of actualizaciones) {
        // Se avanza antes de procesar: un mensaje que falla no se repite sin fin.
        this.desplazamiento = actualizacion.update_id + 1;
        await this.procesar(actualizacion);
      }
    } catch (error) {
      if (this.parada.signal.aborted) {
        return;
      }
      this.logger.warn(
        `Lectura de Telegram falló: ${error instanceof ErrorLectura ? error.message : 'sin respuesta'}`,
      );
      await this.esperar();
    }
  }

  private async leerActualizaciones(): Promise<ActualizacionTelegram[]> {
    const respuesta = await this.http(
      urlTelegram(this.configuracion.telegramBotToken!, 'getUpdates'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offset: this.desplazamiento,
          timeout: SEGUNDOS_ESPERA_TELEGRAM,
          allowed_updates: ['message'],
        }),
        signal: AbortSignal.any([
          this.parada.signal,
          AbortSignal.timeout(
            SEGUNDOS_ESPERA_TELEGRAM * 1000 + MS_MARGEN_TELEGRAM,
          ),
        ]),
      },
    );
    const cuerpo = (await respuesta.json().catch(() => ({}))) as {
      ok?: boolean;
      error_code?: number;
      description?: string;
      result?: ActualizacionTelegram[];
    };
    if (!respuesta.ok || !cuerpo.ok) {
      // 409: otra instancia lee el mismo bot (por ejemplo, un entorno local).
      throw new ErrorLectura(
        `HTTP ${respuesta.status} ${cuerpo.description ?? ''}`.trim(),
      );
    }
    return cuerpo.result ?? [];
  }

  /** Solo atiende chats privados: un grupo no puede vincular una cuenta. */
  private async procesar(actualizacion: ActualizacionTelegram): Promise<void> {
    const { text, chat } = actualizacion.message ?? {};
    if (chat?.type !== 'private' || chat.id === undefined || !text) {
      return;
    }
    const chatId = String(chat.id);
    const token = COMANDO_START.exec(text)?.[1];
    await this.responder(
      chatId,
      token ? await this.vincular(token, chatId) : TEXTO_AYUDA,
    );
  }

  private async vincular(token: string, chatId: string): Promise<string> {
    try {
      const respuesta = await this.http(
        `${this.configuracion.ms01Url}/interno/telegram/vinculos`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, chatId }),
          signal: AbortSignal.timeout(MS_TIMEOUT_MS01),
        },
      );
      if (respuesta.ok) {
        return TEXTO_VINCULADA;
      }
      if (respuesta.status === 409) {
        return TEXTO_OCUPADA;
      }
      if (respuesta.status === 404) {
        return TEXTO_INVALIDO;
      }
      this.logger.warn(`ms01 respondió ${respuesta.status} al vincular`);
    } catch {
      this.logger.warn('ms01 no respondió al vincular Telegram');
    }
    return TEXTO_FALLA;
  }

  private async responder(chatId: string, texto: string): Promise<void> {
    try {
      await this.canal.enviar(chatId, texto);
    } catch (error) {
      this.logger.warn(`Respuesta del bot falló: ${(error as Error).message}`);
    }
  }

  private esperar(): Promise<void> {
    return new Promise((resuelve) => {
      const reloj = setTimeout(resuelve, this.msEsperaTrasError);
      this.parada.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(reloj);
          resuelve();
        },
        { once: true },
      );
    });
  }
}

class ErrorLectura extends Error {}
