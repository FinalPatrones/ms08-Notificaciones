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
  /**
   * Personal interno con el rol que puede iniciar sesión (S7-08): a quién avisar
   * de una anomalía o un caso de fraude.
   */
  personal(rol: RolInterno): Promise<Contacto[]>;
}

export type RolInterno =
  'OFICIAL_CUMPLIMIENTO' | 'ADMINISTRADOR' | 'JUNTA_DIRECTIVA';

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

  async personal(rol: RolInterno): Promise<Contacto[]> {
    const cuerpo = await this.pedirJson(
      `/interno/usuarios/contactos?rol=${encodeURIComponent(rol)}`,
    );
    if (!Array.isArray(cuerpo)) {
      return [];
    }
    return cuerpo.flatMap((c: unknown): Contacto[] => {
      if (typeof c !== 'object' || c === null) {
        return [];
      }
      const fila = c as Record<string, unknown>;
      const leer = (campo: string): string | undefined => {
        const valor = fila[campo];
        return typeof valor === 'string' && valor !== '' ? valor : undefined;
      };
      const usuarioId = leer('usuarioId');
      return usuarioId
        ? [
            {
              usuarioId,
              nombre: leer('nombre'),
              correo: leer('correo'),
              telefono: leer('telefono'),
            },
          ]
        : [];
    });
  }

  private async pedir(
    ruta: string,
  ): Promise<Record<string, unknown> | undefined> {
    return (await this.pedirJson(ruta)) as Record<string, unknown> | undefined;
  }

  private async pedirJson(ruta: string): Promise<unknown> {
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
    return (await respuesta.json()) as unknown;
  }
}
