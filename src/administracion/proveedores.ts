/**
 * Estado de los proveedores externos de ms08 para la administración (UI-ADM-08):
 * Resend (correo, ext06), Twilio (SMS y WhatsApp) y la Bot API de Telegram (ext08).
 * Cada consulta es de solo lectura, no envía mensajes y nunca devuelve credenciales.
 * El resultado se guarda 60 s para no gastar cuota del proveedor en cada visita.
 */
import { URL_RESEND } from '../envios/canales/resend.canal.js';
import { urlTelegram } from '../envios/canales/telegram.canal.js';
import type { ConfiguracionEnvios } from '../envios/configuracion.js';

export type EstadoProveedor =
  'OPERATIVO' | 'CAIDO' | 'NO_CONFIGURADO' | 'SIMULADO' | 'APAGADO';

export interface Proveedor {
  proveedor: 'Resend' | 'Twilio' | 'Telegram';
  canales: string[];
  estado: EstadoProveedor;
  latenciaMs: number | null;
  /** Explicación corta, sin credenciales ni datos personales. */
  detalle: string;
}

export interface EstadoProveedores {
  modo: ConfiguracionEnvios['modo'];
  proveedores: Proveedor[];
  consultadoEn: string;
}

const ESPERA_MS = 5_000;
const VIGENCIA_MS = 60_000;

interface Respuesta {
  status: number;
  cuerpo: unknown;
  latenciaMs: number;
}

export class ConsultaProveedores {
  private guardado?: { valor: EstadoProveedores; hasta: number };

  constructor(
    private readonly config: ConfiguracionEnvios,
    private readonly http: typeof fetch = fetch,
    private readonly ahora: () => number = Date.now,
  ) {}

  async estado(): Promise<EstadoProveedores> {
    if (this.guardado && this.guardado.hasta > this.ahora()) {
      return this.guardado.valor;
    }
    const proveedores = await Promise.all([
      this.resend(),
      this.twilio(),
      this.telegram(),
    ]);
    const valor: EstadoProveedores = {
      modo: this.config.modo,
      proveedores,
      consultadoEn: new Date(this.ahora()).toISOString(),
    };
    this.guardado = { valor, hasta: this.ahora() + VIGENCIA_MS };
    return valor;
  }

  private async resend(): Promise<Proveedor> {
    const base = { proveedor: 'Resend' as const, canales: ['correo'] };
    const { resendApiKey, resendFrom } = this.config;
    if (this.config.modo === 'simulado') {
      return simulado(base);
    }
    if (!resendApiKey || !resendFrom) {
      return {
        ...base,
        estado: 'NO_CONFIGURADO',
        latenciaMs: null,
        detalle: 'Falta RESEND_API_KEY o RESEND_FROM',
      };
    }
    const r = await this.pedir(URL_RESEND.replace(/\/emails$/, '/domains'), {
      Authorization: `Bearer ${resendApiKey}`,
    });
    if (!r) {
      return caido(base, 'Resend no respondió');
    }
    // Una llave "solo envío" no puede listar dominios: Resend la reconoce (401
    // restricted_api_key), así que la llave es válida.
    const restringida =
      r.status === 401 && nombreError(r.cuerpo) === 'restricted_api_key';
    if (r.status === 200 || restringida) {
      return {
        ...base,
        estado: 'OPERATIVO',
        latenciaMs: r.latenciaMs,
        detalle: restringida
          ? 'Llave de solo envío aceptada'
          : 'Llave aceptada',
      };
    }
    return caido(base, `Resend respondió ${r.status}`, r.latenciaMs);
  }

  private async twilio(): Promise<Proveedor> {
    const base = { proveedor: 'Twilio' as const, canales: ['sms', 'whatsapp'] };
    const { twilioAccountSid, twilioAuthToken } = this.config;
    if (this.config.modo === 'simulado') {
      return simulado(base);
    }
    if (!twilioAccountSid || !twilioAuthToken) {
      return {
        ...base,
        estado: 'NO_CONFIGURADO',
        latenciaMs: null,
        detalle: 'Faltan las credenciales de Twilio',
      };
    }
    const basica = Buffer.from(
      `${twilioAccountSid}:${twilioAuthToken}`,
    ).toString('base64');
    const r = await this.pedir(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioAccountSid)}.json`,
      { Authorization: `Basic ${basica}` },
    );
    if (!r) {
      return caido(base, 'Twilio no respondió');
    }
    if (r.status !== 200) {
      return caido(base, `Twilio respondió ${r.status}`, r.latenciaMs);
    }
    const cuenta = (r.cuerpo ?? {}) as { status?: string; type?: string };
    const activa = cuenta.status === 'active';
    const tipo = cuenta.type === 'Trial' ? 'Trial' : (cuenta.type ?? 'cuenta');
    return {
      ...base,
      estado: activa ? 'OPERATIVO' : 'CAIDO',
      latenciaMs: r.latenciaMs,
      detalle: `${tipo} ${cuenta.status ?? 'sin estado'}`,
    };
  }

  private async telegram(): Promise<Proveedor> {
    const base = { proveedor: 'Telegram' as const, canales: ['telegram'] };
    if (!this.config.telegramActivo) {
      return {
        ...base,
        estado: 'APAGADO',
        latenciaMs: null,
        detalle: 'TELEGRAM_ACTIVO=false',
      };
    }
    if (!this.config.telegramBotToken) {
      return {
        ...base,
        estado: 'NO_CONFIGURADO',
        latenciaMs: null,
        detalle: 'Falta TELEGRAM_BOT_TOKEN',
      };
    }
    const r = await this.pedir(
      urlTelegram(this.config.telegramBotToken, 'getMe'),
      {},
    );
    if (!r) {
      return caido(base, 'Telegram no respondió');
    }
    const cuerpo = (r.cuerpo ?? {}) as {
      ok?: boolean;
      result?: { username?: string };
    };
    if (r.status === 200 && cuerpo.ok) {
      return {
        ...base,
        estado: 'OPERATIVO',
        latenciaMs: r.latenciaMs,
        detalle: cuerpo.result?.username
          ? `@${cuerpo.result.username}`
          : 'Bot activo',
      };
    }
    return caido(base, `Telegram respondió ${r.status}`, r.latenciaMs);
  }

  /** GET con tiempo límite; `undefined` si no hubo respuesta (la URL puede llevar el token: no se registra). */
  private async pedir(
    url: string,
    cabeceras: Record<string, string>,
  ): Promise<Respuesta | undefined> {
    const inicio = this.ahora();
    try {
      const r = await this.http(url, {
        headers: cabeceras,
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      const cuerpo: unknown = await r.json().catch(() => undefined);
      return { status: r.status, cuerpo, latenciaMs: this.ahora() - inicio };
    } catch {
      return undefined;
    }
  }
}

function simulado(base: Pick<Proveedor, 'proveedor' | 'canales'>): Proveedor {
  return {
    ...base,
    estado: 'SIMULADO',
    latenciaMs: null,
    detalle: 'NOTIFICACIONES_MODO=simulado: no se envía nada real',
  };
}

function caido(
  base: Pick<Proveedor, 'proveedor' | 'canales'>,
  detalle: string,
  latenciaMs: number | null = null,
): Proveedor {
  return { ...base, estado: 'CAIDO', latenciaMs, detalle };
}

function nombreError(cuerpo: unknown): string | undefined {
  return typeof cuerpo === 'object' && cuerpo !== null && 'name' in cuerpo
    ? String(cuerpo.name)
    : undefined;
}
