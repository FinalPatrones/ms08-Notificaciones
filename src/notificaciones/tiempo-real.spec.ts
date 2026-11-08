import {
  SinTiempoReal,
  TiempoRealRedis,
  mensajeNotificacion,
  visible,
} from './tiempo-real.js';

const aviso = visible({
  id: 'e:u',
  eventId: 'e',
  destinatario: 'u',
  codigo: 'BIENVENIDA',
  titulo: 'Bienvenido',
  texto: 'x',
  enlace: '/app/perfil',
  entregas: [],
  leida: false,
  creadaEn: '2026-11-09T00:00:00Z',
});

function clienteFalso() {
  const c = {
    isOpen: false,
    publicados: [] as [string, string][],
    conexiones: 0,
    falla: undefined as Error | undefined,
    manejadores: {} as Record<string, (e: Error) => void>,
    on(evento: string, f: (e: Error) => void) {
      c.manejadores[evento] = f;
      return c;
    },
    connect() {
      c.conexiones++;
      c.isOpen = true;
      return Promise.resolve(c);
    },
    publish(canal: string, mensaje: string) {
      if (c.falla) {
        return Promise.reject(c.falla);
      }
      c.publicados.push([canal, mensaje]);
      return Promise.resolve(1);
    },
    quit() {
      c.isOpen = false;
      return Promise.resolve('OK');
    },
  };
  return c;
}

describe('tiempo real (db04 usuario.{id})', () => {
  it('quita los datos internos y arma el sobre { tipo, datos }', () => {
    expect(aviso).not.toHaveProperty('eventId');
    expect(aviso).not.toHaveProperty('destinatario');
    expect(JSON.parse(mensajeNotificacion(aviso))).toEqual({
      tipo: 'notificacion',
      datos: aviso,
    });
  });

  it('publica en el canal del usuario y conecta una sola vez', async () => {
    const c = clienteFalso();
    const p = new TiempoRealRedis(c as never);
    await Promise.all([p.publicar('u-1', aviso), p.publicar('u-1', aviso)]);
    expect(c.conexiones).toBe(1);
    expect(c.publicados.map(([canal]) => canal)).toEqual([
      'usuario.u-1',
      'usuario.u-1',
    ]);
    c.manejadores.error(new Error('se cayó'));
    await p.onApplicationShutdown();
    expect(c.isOpen).toBe(false);
    await p.onApplicationShutdown();
  });

  it('una falla de Redis no rompe el aviso', async () => {
    const c = clienteFalso();
    c.falla = new Error('ECONNREFUSED');
    await expect(
      new TiempoRealRedis(c as never).publicar('u-1', aviso),
    ).resolves.toBeUndefined();
    await expect(new SinTiempoReal().publicar()).resolves.toBeUndefined();
    expect(TiempoRealRedis.desdeUrl('redis://localhost:1')).toBeInstanceOf(
      TiempoRealRedis,
    );
  });
});
