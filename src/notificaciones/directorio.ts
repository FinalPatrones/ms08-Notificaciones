import type { Contacto } from './almacen.js';

/** ms01 no respondió (red, 5xx): el evento se reintenta y luego va a la DLQ. */
export class DirectorioNoDisponibleError extends Error {}

/**
 * Lo que ms08 necesita de ms01 por la red backend: el contacto de quien no
 * llegó por E01 (usuarios anteriores al consumidor o datos cambiados) y el chat
 * de Telegram. Son datos personales: no se registran en logs.
 */
export interface Directorio {
  /** `undefined` si ms01 responde 404 (el usuario no existe). */
  contacto(usuarioId: string): Promise<Contacto | undefined>;
  /** `undefined` si no tiene Telegram vinculado o el canal está apagado. */
  chatTelegram(usuarioId: string): Promise<string | undefined>;
}

export const DIRECTORIO = Symbol('DIRECTORIO');

const MS_TIMEOUT = 5_000;

/** Cliente HTTP de `/interno/usuarios/{id}/contacto` y `/telegram` de ms01. */
export class DirectorioMs01 implements Directorio {
  constructor(
    private readonly base: string | undefined,
    private readonly http: typeof fetch = fetch,
  ) {}

  async contacto(usuarioId: string): Promise<Contacto | undefined> {
    const cuerpo = await this.pedir(`/interno/usuarios/${usuarioId}/contacto`);
    if (!cuerpo) {
      return undefined;
    }
    const leer = (campo: string): string | undefined => {
      const valor = cuerpo[campo];
      return typeof valor === 'string' && valor !== '' ? valor : undefined;
    };
    return {
      usuarioId,
      nombre: leer('nombre'),
      correo: leer('correo'),
      telefono: leer('telefono'),
    };
  }

  async chatTelegram(usuarioId: string): Promise<string | undefined> {
    const cuerpo = await this.pedir(`/interno/usuarios/${usuarioId}/telegram`);
    const chat = cuerpo?.chatId;
    return typeof chat === 'string' || typeof chat === 'number'
      ? String(chat)
      : undefined;
  }

  private async pedir(
    ruta: string,
  ): Promise<Record<string, unknown> | undefined> {
    if (!this.base) {
      throw new DirectorioNoDisponibleError('falta MS01_URL');
    }
    let respuesta: Response;
    try {
      respuesta = await this.http(`${this.base}${ruta}`, {
        signal: AbortSignal.timeout(MS_TIMEOUT),
      });
    } catch {
      throw new DirectorioNoDisponibleError('ms01 no respondió');
    }
    if (respuesta.status === 404) {
      return undefined;
    }
    if (!respuesta.ok) {
      throw new DirectorioNoDisponibleError(
        `ms01 respondió HTTP ${respuesta.status}`,
      );
    }
    return (await respuesta.json()) as Record<string, unknown>;
  }
}
