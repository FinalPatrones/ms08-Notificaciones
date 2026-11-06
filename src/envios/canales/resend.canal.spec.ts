import { CanalNoConfiguradoError, ProveedorError } from './canal.js';
import { ASUNTO_POR_DEFECTO, ResendCanal, URL_RESEND } from './resend.canal.js';

const REMITENTE = 'Acciones UD <no-reply@accionesud.online>';

function respuesta(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado });
}

describe('ResendCanal', () => {
  it('envía el correo con el remitente, el asunto y la llave', async () => {
    const http = vi.fn().mockResolvedValue(respuesta(200, { id: 're_1' }));
    const canal = new ResendCanal('re_llave', REMITENTE, http);

    const resultado = await canal.enviar(
      'inversionista@ejemplo.com',
      'Hola Mundo',
      'PruebaDesdeAPI',
    );

    expect(resultado).toEqual({ proveedorId: 're_1', simulado: false });
    const [url, opciones] = http.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(URL_RESEND);
    expect(opciones.method).toBe('POST');
    expect(opciones.headers).toMatchObject({
      Authorization: 'Bearer re_llave',
    });
    expect(JSON.parse(opciones.body as string)).toEqual({
      from: REMITENTE,
      to: ['inversionista@ejemplo.com'],
      subject: 'PruebaDesdeAPI',
      text: 'Hola Mundo',
    });
  });

  it('incluye la versión HTML cuando la hay', async () => {
    const http = vi.fn().mockResolvedValue(respuesta(200, { id: 're_3' }));
    const canal = new ResendCanal('re_llave', REMITENTE, http);

    await canal.enviar('ana@ejemplo.com', 'texto', 'Asunto', '<p>hola</p>');

    const cuerpo = JSON.parse(
      (http.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(cuerpo.html).toBe('<p>hola</p>');
    expect(cuerpo.text).toBe('texto');
  });

  it('usa el asunto por defecto si no se envía', async () => {
    const http = vi.fn().mockResolvedValue(respuesta(200, { id: 're_2' }));
    const canal = new ResendCanal('re_llave', REMITENTE, http);

    await canal.enviar('inversionista@ejemplo.com', 'hola');

    const opciones = http.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(opciones.body as string).subject).toBe(
      ASUNTO_POR_DEFECTO,
    );
  });

  it.each([
    [undefined, REMITENTE, 'RESEND_API_KEY'],
    ['re_llave', undefined, 'RESEND_FROM'],
  ])(
    'exige la configuración antes de llamar a Resend (falta %#)',
    async (llave, remitente, falta) => {
      const http = vi.fn();
      const canal = new ResendCanal(llave, remitente, http);

      const error = await canal
        .enviar('inversionista@ejemplo.com', 'hola')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(CanalNoConfiguradoError);
      expect((error as Error).message).toContain(falta);
      expect(http).not.toHaveBeenCalled();
    },
  );

  it('traduce el rechazo de Resend a ProveedorError', async () => {
    const http = vi.fn().mockResolvedValue(
      respuesta(403, {
        name: 'validation_error',
        message: 'dominio no verificado',
      }),
    );
    const canal = new ResendCanal('re_llave', REMITENTE, http);

    const error = await canal
      .enviar('inversionista@ejemplo.com', 'hola')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProveedorError);
    expect((error as ProveedorError).codigoProveedor).toBe('validation_error');
    expect((error as ProveedorError).message).toContain('403');
  });

  it('usa el estado HTTP como código si la respuesta no es JSON', async () => {
    const http = vi
      .fn()
      .mockResolvedValue(new Response('caído', { status: 500 }));
    const canal = new ResendCanal('re_llave', REMITENTE, http);

    const error = await canal
      .enviar('inversionista@ejemplo.com', 'hola')
      .catch((e: unknown) => e);

    expect((error as ProveedorError).codigoProveedor).toBe(500);
  });

  it('traduce un fallo de red a ProveedorError', async () => {
    const http = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    const canal = new ResendCanal('re_llave', REMITENTE, http);

    const error = await canal
      .enviar('inversionista@ejemplo.com', 'hola')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProveedorError);
    expect((error as ProveedorError).message).toContain('no respondió');
  });
});
