import {
  type CanalEnvio,
  CanalNoConfiguradoError,
  ProveedorError,
  type ResultadoCanal,
} from './canal.js';

export const URL_RESEND = 'https://api.resend.com/emails';

/** Asunto cuando el llamador no envía uno (por ejemplo, el código MFA). */
export const ASUNTO_POR_DEFECTO = 'Acciones UD';

/**
 * Adaptador de Resend (ext06) para el correo. Usa el API REST con `fetch`
 * (sin SDK); el remitente debe pertenecer a un dominio verificado en Resend
 * (`no-reply@accionesud.online`).
 */
export class ResendCanal implements CanalEnvio {
  readonly canal = 'correo' as const;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly remitente: string | undefined,
    private readonly http: typeof fetch = fetch,
  ) {}

  async enviar(
    destino: string,
    texto: string,
    asunto?: string,
    html?: string,
  ): Promise<ResultadoCanal> {
    if (!this.apiKey || !this.remitente) {
      throw new CanalNoConfiguradoError(
        this.canal,
        !this.apiKey ? 'falta RESEND_API_KEY' : 'falta RESEND_FROM',
      );
    }
    let respuesta: Response;
    try {
      respuesta = await this.http(URL_RESEND, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.remitente,
          to: [destino],
          subject: asunto ?? ASUNTO_POR_DEFECTO,
          text: texto,
          ...(html === undefined ? {} : { html }),
        }),
      });
    } catch (error) {
      throw new ProveedorError(
        this.canal,
        undefined,
        `Resend no respondió: ${(error as Error).message}`,
      );
    }
    const cuerpo = (await respuesta.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      message?: string;
    };
    if (!respuesta.ok || !cuerpo.id) {
      throw new ProveedorError(
        this.canal,
        cuerpo.name ?? respuesta.status,
        `Resend rechazó el envío (HTTP ${respuesta.status}): ${cuerpo.message ?? 'sin detalle'}`,
      );
    }
    return { proveedorId: cuerpo.id, simulado: false };
  }
}
