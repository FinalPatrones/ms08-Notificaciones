import { describe, expect, it } from 'vitest';
import { leerConfiguracion } from '../envios/configuracion.js';
import { ConsultaProveedores } from './proveedores.js';

const REAL = leerConfiguracion({
  NOTIFICACIONES_MODO: 'twilio',
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'token',
  RESEND_API_KEY: 're_x',
  RESEND_FROM: 'Acciones UD <avisos@accionesud.online>',
  TELEGRAM_ACTIVO: 'true',
  TELEGRAM_BOT_TOKEN: '123:abc',
});

function respuesta(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status });
}

function http(rutas: Record<string, Response | Error>) {
  const pedidas: { url: string; auth?: string }[] = [];
  const f = (url: string, init?: RequestInit) => {
    const texto = url;
    const cabeceras = (init?.headers ?? {}) as Record<string, string>;
    pedidas.push({ url: texto, auth: cabeceras.Authorization });
    const clave = Object.keys(rutas).find((k) => texto.includes(k));
    const r = clave ? rutas[clave] : new Error('sin ruta');
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  };
  return { f: f as unknown as typeof fetch, pedidas };
}

describe('ConsultaProveedores', () => {
  it('informa los tres proveedores operativos sin credenciales en la respuesta', async () => {
    const { f, pedidas } = http({
      'api.resend.com/domains': respuesta(401, { name: 'restricted_api_key' }),
      'api.twilio.com': respuesta(200, { status: 'active', type: 'Trial' }),
      getMe: respuesta(200, {
        ok: true,
        result: { username: 'AccionesUDbot' },
      }),
    });
    const estado = await new ConsultaProveedores(REAL, f).estado();

    expect(estado.modo).toBe('twilio');
    expect(estado.proveedores.map((p) => [p.proveedor, p.estado])).toEqual([
      ['Resend', 'OPERATIVO'],
      ['Twilio', 'OPERATIVO'],
      ['Telegram', 'OPERATIVO'],
    ]);
    expect(estado.proveedores[1].detalle).toBe('Trial active');
    expect(estado.proveedores[2].detalle).toBe('@AccionesUDbot');
    expect(pedidas[0].auth).toBe('Bearer re_x');
    expect(JSON.stringify(estado)).not.toMatch(/re_x|token|123:abc/);
  });

  it('marca caídos los que fallan o no responden y guarda el resultado 60 s', async () => {
    let ahora = 1_000_000;
    const { f, pedidas } = http({
      'api.resend.com/domains': respuesta(500, {}),
      'api.twilio.com': respuesta(200, { status: 'suspended' }),
      getMe: new Error('timeout'),
    });
    const consulta = new ConsultaProveedores(REAL, f, () => ahora);
    const estado = await consulta.estado();
    expect(estado.proveedores.map((p) => p.estado)).toEqual([
      'CAIDO',
      'CAIDO',
      'CAIDO',
    ]);
    await consulta.estado();
    expect(pedidas).toHaveLength(3);
    ahora += 61_000;
    await consulta.estado();
    expect(pedidas).toHaveLength(6);
  });

  it('en modo simulado o sin configuración no consulta a nadie', async () => {
    const { f, pedidas } = http({});
    const simulado = await new ConsultaProveedores(
      leerConfiguracion({ NOTIFICACIONES_MODO: 'simulado' }),
      f,
    ).estado();
    expect(simulado.proveedores.map((p) => p.estado)).toEqual([
      'SIMULADO',
      'SIMULADO',
      'APAGADO',
    ]);
    const sinClaves = await new ConsultaProveedores(
      leerConfiguracion({
        NOTIFICACIONES_MODO: 'twilio',
        TWILIO_ACCOUNT_SID: 'AC1',
        TWILIO_AUTH_TOKEN: 't',
        TELEGRAM_ACTIVO: 'true',
      }),
      http({ 'api.twilio.com': respuesta(200, { status: 'active' }) }).f,
    ).estado();
    expect(sinClaves.proveedores.map((p) => p.estado)).toEqual([
      'NO_CONFIGURADO',
      'OPERATIVO',
      'NO_CONFIGURADO',
    ]);
    expect(pedidas).toHaveLength(0);
  });
});
