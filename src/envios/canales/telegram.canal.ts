import {
  type CanalEnvio,
  CanalNoConfiguradoError,
  ProveedorError,
  type ResultadoCanal,
} from './canal.js';

/** La URL de la Bot API lleva el token: nunca se registra ni se devuelve. */
export function urlTelegram(token: string, metodo: string): string {
  return `https://api.telegram.org/bot${token}/${metodo}`;
}

/**
 * Adaptador de la Bot API de Telegram (ext08). Un bot no puede escribirle a un
 * número de teléfono: `destino` es el `chat_id` que ms01 guarda cuando el
 * usuario vincula su cuenta. Usa el API REST con `fetch` (sin SDK).
 */
export class TelegramCanal implements CanalEnvio {
  readonly canal = 'telegram' as const;

  constructor(
    private readonly token: string | undefined,
    private readonly http: typeof fetch = fetch,
  ) {}

  async enviar(destino: string, texto: string): Promise<ResultadoCanal> {
    if (!this.token) {
      throw new CanalNoConfiguradoError(
        this.canal,
        'falta TELEGRAM_BOT_TOKEN o TELEGRAM_ACTIVO no es true',
      );
    }
    let respuesta: Response;
    try {
      respuesta = await this.http(urlTelegram(this.token, 'sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: destino, text: texto }),
      });
    } catch {
      // El error de fetch podría citar la URL, que lleva el token: no se propaga.
      throw new ProveedorError(this.canal, undefined, 'Telegram no respondió');
    }
    const cuerpo = (await respuesta.json().catch(() => ({}))) as {
      ok?: boolean;
      error_code?: number;
      description?: string;
      result?: { message_id?: number };
    };
    if (
      !respuesta.ok ||
      !cuerpo.ok ||
      cuerpo.result?.message_id === undefined
    ) {
      throw new ProveedorError(
        this.canal,
        cuerpo.error_code ?? respuesta.status,
        `Telegram rechazó el envío (HTTP ${respuesta.status}): ${cuerpo.description ?? 'sin detalle'}`,
      );
    }
    return { proveedorId: `tg-${cuerpo.result.message_id}`, simulado: false };
  }
}
