import { AlmacenMemoria } from './almacen-memoria.js';
import {
  leerConfiguracionNotificaciones,
  leerDestinosAlarmas,
} from './configuracion.js';
import { CuotaEnvios } from './cuota.js';
import { DirectorioMs01, DirectorioNoDisponibleError } from './directorio.js';
import { USUARIO } from './eventos-prueba.js';

describe('configuración de notificaciones', () => {
  it('valores por defecto', () => {
    const c = leerConfiguracionNotificaciones({});
    expect(c).toMatchObject({
      cola: 'ms08.eventos',
      prefetch: 10,
      zona: 'America/Bogota',
      destinosAlarmas: [],
      cuotas: { sms: 10, whatsapp: 20, correo: 60, telegram: 30 },
      intentosProveedor: 3,
      intentosEvento: 3,
    });
    expect(c.mongoUrl).toBeUndefined();
    expect(c.rabbitUrl).toBeUndefined();
  });

  it('lee el entorno', () => {
    const c = leerConfiguracionNotificaciones({
      MONGO_URL: 'mongodb://ms08:x@db03:27017/mdb_notificaciones',
      RABBITMQ_URL_SOPORTE: 'amqp://x',
      RABBITMQ_PREFETCH: '5',
      NOTIFICACIONES_ZONA: 'America/New_York',
      CUOTA_SMS_MINUTO: '0',
      ALARMAS_TECNICAS_DESTINOS: 'correo:ops@x.com, Telegram:-100',
    });
    expect(c.prefetch).toBe(5);
    expect(c.zona).toBe('America/New_York');
    expect(c.cuotas.sms).toBe(0);
    expect(c.destinosAlarmas).toEqual([
      { canal: 'correo', destino: 'ops@x.com' },
      { canal: 'telegram', destino: '-100' },
    ]);
  });

  it.each([
    [{ RABBITMQ_PREFETCH: '0' }, /RABBITMQ_PREFETCH/],
    [{ CUOTA_CORREO_MINUTO: 'mucho' }, /CUOTA_CORREO_MINUTO/],
    [{ NOTIFICACIONES_ZONA: 'Marte/Olympus' }, /NOTIFICACIONES_ZONA/],
    [{ ALARMAS_TECNICAS_DESTINOS: 'paloma:x' }, /ALARMAS_TECNICAS_DESTINOS/],
  ])('rechaza valores inválidos %#', (entorno, error) => {
    expect(() => leerConfiguracionNotificaciones(entorno)).toThrow(error);
  });

  it('destinos de alarmas vacíos o con alias', () => {
    expect(leerDestinosAlarmas(undefined)).toEqual([]);
    expect(leerDestinosAlarmas('email:a@b.co,,')).toEqual([
      { canal: 'correo', destino: 'a@b.co' },
    ]);
    expect(() => leerDestinosAlarmas('correo:')).toThrow();
  });
});

describe('CuotaEnvios', () => {
  it('limita por ventana deslizante de un minuto', () => {
    let ahora = 0;
    const cuota = new CuotaEnvios(
      { sms: 2, whatsapp: 0, correo: 1, telegram: 1 },
      () => ahora,
    );
    expect(cuota.tomar('sms')).toBe(true);
    expect(cuota.tomar('sms')).toBe(true);
    expect(cuota.tomar('sms')).toBe(false);
    expect(cuota.tomar('whatsapp')).toBe(false);
    ahora = 60_001;
    expect(cuota.tomar('sms')).toBe(true);
  });
});

describe('DirectorioMs01', () => {
  const respuesta = (status: number, cuerpo: unknown = {}) =>
    Promise.resolve(
      new Response(JSON.stringify(cuerpo), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

  it('lee el personal interno por rol (S7-08)', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(
        respuesta(200, [
          {
            usuarioId: USUARIO,
            nombre: 'Ana',
            correo: 'ana@ud.co',
            telefono: '',
          },
          { nombre: 'sin id' },
          null,
        ]),
      )
      .mockReturnValueOnce(respuesta(200, { no: 'es lista' }));
    const d = new DirectorioMs01('http://ms01:8080', http);
    expect(await d.personal('OFICIAL_CUMPLIMIENTO')).toEqual([
      {
        usuarioId: USUARIO,
        nombre: 'Ana',
        correo: 'ana@ud.co',
        telefono: undefined,
      },
    ]);
    expect(http.mock.calls[0][0]).toBe(
      'http://ms01:8080/interno/usuarios/contactos?rol=OFICIAL_CUMPLIMIENTO',
    );
    expect(await d.personal('ADMINISTRADOR')).toEqual([]);
  });

  it('lee el contacto y el chat de Telegram', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(
        respuesta(200, {
          nombre: 'Ana',
          correo: 'ana@correo.com',
          telefono: '',
        }),
      )
      .mockReturnValueOnce(respuesta(200, { chatId: 123 }));
    const d = new DirectorioMs01('http://ms01:8080', http);
    expect(await d.contacto(USUARIO)).toEqual({
      usuarioId: USUARIO,
      nombre: 'Ana',
      correo: 'ana@correo.com',
      telefono: undefined,
    });
    expect(await d.chatTelegram(USUARIO)).toBe('123');
    expect(http.mock.calls[0][0]).toBe(
      `http://ms01:8080/interno/usuarios/${USUARIO}/contacto`,
    );
  });

  it('404 es "no hay"; 5xx, red o sin URL son fallas reintentables', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(respuesta(404))
      .mockReturnValueOnce(respuesta(404))
      .mockReturnValueOnce(respuesta(500))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const d = new DirectorioMs01('http://ms01:8080', http);
    expect(await d.contacto(USUARIO)).toBeUndefined();
    expect(await d.chatTelegram(USUARIO)).toBeUndefined();
    await expect(d.contacto(USUARIO)).rejects.toThrow(
      DirectorioNoDisponibleError,
    );
    await expect(d.chatTelegram(USUARIO)).rejects.toThrow(
      DirectorioNoDisponibleError,
    );
    await expect(
      new DirectorioMs01(undefined).contacto(USUARIO),
    ).rejects.toThrow('falta MS01_URL');
  });
});

describe('AlmacenMemoria', () => {
  const aviso = (id: string, destinatario: string, creadaEn: string) => ({
    id,
    eventId: id,
    destinatario,
    codigo: 'ORDEN_EJECUTADA' as const,
    titulo: 't',
    texto: 'x',
    entregas: [],
    leida: false,
    creadaEn,
  });

  it('pagina, filtra y marca como leídas', async () => {
    const a = new AlmacenMemoria();
    await a.crear(aviso('1', 'u', '2026-11-01T00:00:00Z'));
    await a.crear(aviso('2', 'u', '2026-11-02T00:00:00Z'));
    await a.crear(aviso('3', 'otro', '2026-11-03T00:00:00Z'));
    expect(await a.crear(aviso('1', 'u', '2026-11-04T00:00:00Z'))).toBe(false);

    const p = await a.listar('u', {
      pagina: 1,
      tamano: 1,
      soloNoLeidas: false,
    });
    expect(p.items.map((n) => n.id)).toEqual(['2']);
    expect(p.total).toBe(2);
    expect(p.noLeidas).toBe(2);

    expect(await a.marcarLeida('u', '3')).toBe(false);
    expect(await a.marcarLeida('u', '2')).toBe(true);
    const noLeidas = await a.listar('u', {
      pagina: 1,
      tamano: 10,
      soloNoLeidas: true,
    });
    expect(noLeidas.items.map((n) => n.id)).toEqual(['1']);
    expect(await a.marcarTodasLeidas('u')).toBe(1);
    expect(await a.obtener('otro', '1')).toBeUndefined();
    expect((await a.obtener('u', '1'))?.leida).toBe(true);
  });

  it('combina contactos sin borrar lo que ya sabía', async () => {
    const a = new AlmacenMemoria();
    await a.guardarContacto({ usuarioId: 'u', correo: 'a@b.co' });
    await a.guardarContacto({
      usuarioId: 'u',
      telefono: '+57300',
      correo: undefined,
    });
    expect(await a.contacto('u')).toEqual({
      usuarioId: 'u',
      correo: 'a@b.co',
      telefono: '+57300',
    });
    await a.guardarEntregas('no-existe', []);
  });
});
