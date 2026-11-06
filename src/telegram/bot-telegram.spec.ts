import type { ConfiguracionEnvios } from '../envios/configuracion.js';
import {
  BotTelegram,
  TEXTO_AYUDA,
  TEXTO_FALLA,
  TEXTO_INVALIDO,
  TEXTO_OCUPADA,
  TEXTO_VINCULADA,
} from './bot-telegram.js';

const CONFIG: ConfiguracionEnvios = {
  modo: 'twilio',
  telegramActivo: true,
  telegramBotToken: '123456:token-de-prueba',
  ms01Url: 'http://ms01:8080',
  pruebasHabilitadas: false,
};

function json(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado });
}

function mensaje(
  texto: string,
  tipo = 'private',
  id = 1,
): Record<string, unknown> {
  return {
    update_id: id,
    message: { text: texto, chat: { id: 987654, type: tipo } },
  };
}

/** Telegram falso: entrega `actualizaciones`, y ms01 responde `estadoMs01`. */
function escenario(actualizaciones: unknown[], estadoMs01: number | Error) {
  const http = vi.fn((url: string) => {
    if (url.endsWith('/getUpdates')) {
      return Promise.resolve(json(200, { ok: true, result: actualizaciones }));
    }
    if (url.endsWith('/sendMessage')) {
      return Promise.resolve(
        json(200, { ok: true, result: { message_id: 1 } }),
      );
    }
    return estadoMs01 instanceof Error
      ? Promise.reject(estadoMs01)
      : Promise.resolve(new Response(null, { status: estadoMs01 }));
  });
  const bot = new BotTelegram(CONFIG, http as unknown as typeof fetch, 1);
  const enviados = () =>
    http.mock.calls
      .filter(([url]) => url.endsWith('/sendMessage'))
      .map((llamada) => {
        const opciones = (llamada as unknown as [string, RequestInit])[1];
        return JSON.parse(opciones.body as string) as {
          chat_id: string;
          text: string;
        };
      });
  return { http, bot, enviados };
}

describe('BotTelegram', () => {
  it('con /start y token válido vincula en ms01 y confirma', async () => {
    const { http, bot, enviados } = escenario(
      [mensaje('/start abc_DEF-123')],
      204,
    );

    await bot.consultarUnaVez();

    const llamada = http.mock.calls.find(([url]) =>
      url.endsWith('/interno/telegram/vinculos'),
    ) as unknown as [string, RequestInit];
    expect(JSON.parse(llamada[1].body as string)).toEqual({
      token: 'abc_DEF-123',
      chatId: '987654',
    });
    expect(enviados()).toEqual([{ chat_id: '987654', text: TEXTO_VINCULADA }]);
  });

  it.each([
    [404, TEXTO_INVALIDO],
    [409, TEXTO_OCUPADA],
    [500, TEXTO_FALLA],
    [new TypeError('sin red'), TEXTO_FALLA],
  ])('si ms01 responde %s informa al usuario', async (estado, texto) => {
    const { bot, enviados } = escenario([mensaje('/start abc')], estado);
    await bot.consultarUnaVez();
    expect(enviados()[0].text).toBe(texto);
  });

  it.each(['/start', 'hola'])('responde la ayuda a "%s"', async (texto) => {
    const { http, bot, enviados } = escenario([mensaje(texto)], 204);
    await bot.consultarUnaVez();
    expect(enviados()[0].text).toBe(TEXTO_AYUDA);
    expect(http.mock.calls.some(([u]) => u.includes('/interno/'))).toBe(false);
  });

  it('ignora los grupos y lo que no es texto', async () => {
    const { http, bot, enviados } = escenario(
      [mensaje('/start abc', 'group'), { update_id: 2 }],
      204,
    );
    await bot.consultarUnaVez();
    expect(enviados()).toEqual([]);
    expect(http.mock.calls.some(([u]) => u.includes('/interno/'))).toBe(false);
  });

  it('confirma lo leído pidiendo el siguiente desplazamiento', async () => {
    const { http, bot } = escenario([mensaje('hola', 'private', 7)], 204);
    await bot.consultarUnaVez();
    await bot.consultarUnaVez();
    const lecturas = http.mock.calls.filter(([u]) =>
      u.endsWith('/getUpdates'),
    ) as unknown as [string, RequestInit][];
    expect(
      (JSON.parse(lecturas[1][1].body as string) as { offset: number }).offset,
    ).toBe(8);
  });

  it('sobrevive a un error de lectura sin filtrar el token', async () => {
    const http = vi
      .fn()
      .mockResolvedValueOnce(
        json(409, { ok: false, description: 'Conflict: otra instancia' }),
      )
      .mockRejectedValueOnce(new TypeError(`fetch ${CONFIG.telegramBotToken}`));
    const bot = new BotTelegram(CONFIG, http, 1);
    const aviso = vi.spyOn(bot['logger'], 'warn').mockImplementation(() => {});

    await bot.consultarUnaVez();
    await bot.consultarUnaVez();

    expect(aviso).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(aviso.mock.calls)).toContain('Conflict');
    expect(JSON.stringify(aviso.mock.calls)).not.toContain(
      CONFIG.telegramBotToken,
    );
  });

  it('si Telegram no acepta la respuesta, sigue leyendo', async () => {
    const http = vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/getUpdates')
          ? json(200, { ok: true, result: [mensaje('hola')] })
          : json(403, { ok: false, description: 'blocked' }),
      ),
    );
    const bot = new BotTelegram(CONFIG, http as unknown as typeof fetch, 1);
    const aviso = vi.spyOn(bot['logger'], 'warn').mockImplementation(() => {});
    await expect(bot.consultarUnaVez()).resolves.toBeUndefined();
    expect(aviso).toHaveBeenCalledOnce();
  });

  describe('activación', () => {
    it.each<[string, Partial<ConfiguracionEnvios>]>([
      ['apagado', { telegramActivo: false }],
      ['sin token', { telegramBotToken: undefined }],
      ['sin la URL de ms01', { ms01Url: undefined }],
      ['en modo simulado', { modo: 'simulado' }],
    ])('no lee Telegram %s', (_nombre, cambio) => {
      const http = vi.fn();
      const bot = new BotTelegram({ ...CONFIG, ...cambio }, http);
      bot.onApplicationBootstrap();
      expect(bot.activo).toBe(false);
      expect(http).not.toHaveBeenCalled();
    });

    it('lee al arrancar y se detiene al apagar', async () => {
      const http = vi.fn((_url: string, opciones: RequestInit) => {
        return new Promise<Response>((_resuelve, rechaza) => {
          opciones.signal?.addEventListener('abort', () =>
            rechaza(new Error('abortado')),
          );
        });
      });
      const bot = new BotTelegram(CONFIG, http as unknown as typeof fetch, 1);
      bot.onApplicationBootstrap();
      expect(http).toHaveBeenCalledOnce();
      bot.onApplicationShutdown();
      await new Promise((r) => setTimeout(r, 5));
      expect(http).toHaveBeenCalledOnce();
    });
  });
});
