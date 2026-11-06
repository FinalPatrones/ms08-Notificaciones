import { CanalNoConfiguradoError, ProveedorError } from './canal.js';
import { TelegramCanal, urlTelegram } from './telegram.canal.js';

const TOKEN = '123456:token-de-prueba';

function respuesta(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado });
}

describe('TelegramCanal', () => {
  it('envía el texto al chat con el token en la URL', async () => {
    const http = vi
      .fn()
      .mockResolvedValue(
        respuesta(200, { ok: true, result: { message_id: 42 } }),
      );

    const resultado = await new TelegramCanal(TOKEN, http).enviar(
      '987654',
      'Hola',
    );

    expect(resultado).toEqual({ proveedorId: 'tg-42', simulado: false });
    const [url, opciones] = http.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(urlTelegram(TOKEN, 'sendMessage'));
    expect(JSON.parse(opciones.body as string)).toEqual({
      chat_id: '987654',
      text: 'Hola',
    });
  });

  it('sin token no llama a Telegram', async () => {
    const http = vi.fn();
    await expect(
      new TelegramCanal(undefined, http).enviar('987654', 'Hola'),
    ).rejects.toBeInstanceOf(CanalNoConfiguradoError);
    expect(http).not.toHaveBeenCalled();
  });

  it('traduce el rechazo de Telegram con su código', async () => {
    const http = vi.fn().mockResolvedValue(
      respuesta(403, {
        ok: false,
        error_code: 403,
        description: 'Forbidden: bot was blocked by the user',
      }),
    );
    await expect(
      new TelegramCanal(TOKEN, http).enviar('987654', 'Hola'),
    ).rejects.toMatchObject({
      codigoProveedor: 403,
      message: expect.stringContaining('blocked') as string,
    });
  });

  it('acepta una respuesta sin JSON como rechazo', async () => {
    const http = vi
      .fn()
      .mockResolvedValue(new Response('<html>', { status: 502 }));
    await expect(
      new TelegramCanal(TOKEN, http).enviar('987654', 'Hola'),
    ).rejects.toMatchObject({ codigoProveedor: 502 });
  });

  it('no filtra el token si la red falla', async () => {
    const http = vi
      .fn()
      .mockRejectedValue(new TypeError(`fetch failed ${TOKEN}`));
    const error = await new TelegramCanal(TOKEN, http)
      .enviar('987654', 'Hola')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProveedorError);
    expect((error as ProveedorError).message).not.toContain(TOKEN);
  });
});
