import { MongoClient } from 'mongodb';
import { AlmacenMongo } from './almacen-mongo.js';

/**
 * Contra un MongoDB real (db03 o un contenedor `mongo:7`). Corre con
 * `MONGO_URL_PRUEBAS`; en GitHub Actions lo levanta el servicio del workflow.
 * Cada corrida usa una base nueva y la borra al final.
 */
const url = process.env.MONGO_URL_PRUEBAS;

describe.skipIf(!url)('AlmacenMongo (MongoDB real)', () => {
  let cliente: MongoClient;
  let almacen: AlmacenMongo;
  const base = `ms08_pruebas_${Date.now()}`;

  beforeAll(async () => {
    cliente = new MongoClient(url!, { serverSelectionTimeoutMS: 5_000 });
    await cliente.connect();
    almacen = new AlmacenMongo(cliente.db(base));
    await almacen.crearIndices();
  });

  afterAll(async () => {
    await cliente.db(base).dropDatabase();
    await cliente.close();
  });

  it('guarda preferencias sin dejar que una vieja pise una nueva', async () => {
    const p = (canal: string, en: string, mercados = ['NYSE']) => ({
      usuarioId: 'u1',
      notificaciones: [
        { evento: 'ORDEN_EJECUTADA', canales: [canal as 'SMS'] },
      ],
      interesesMercado: mercados,
      actualizadasEn: en,
    });
    await almacen.guardarPreferencias(p('SMS', '2026-11-09T12:00:00Z'));
    await almacen.guardarPreferencias(p('EMAIL', '2026-11-09T11:00:00Z'));
    expect(
      (await almacen.preferencias('u1'))?.notificaciones[0].canales,
    ).toEqual(['SMS']);
    await almacen.guardarPreferencias(
      p('WHATSAPP', '2026-11-09T13:00:00Z', ['NASDAQ']),
    );
    expect((await almacen.interesadosEnMercado('NASDAQ')).length).toBe(1);
    expect(await almacen.interesadosEnMercado('NYSE')).toEqual([]);
    expect(await almacen.preferencias('nadie')).toBeUndefined();
  });

  it('combina contactos', async () => {
    await almacen.guardarContacto({ usuarioId: 'u1', correo: 'a@b.co' });
    await almacen.guardarContacto({
      usuarioId: 'u1',
      telefono: '+57300',
      correo: undefined,
    });
    expect(await almacen.contacto('u1')).toEqual({
      usuarioId: 'u1',
      correo: 'a@b.co',
      telefono: '+57300',
    });
    expect(await almacen.contacto('nadie')).toBeUndefined();
  });

  it('historial: deduplica, pagina y marca leídas', async () => {
    const aviso = (id: string, creadaEn: string) => ({
      id,
      eventId: id,
      destinatario: 'u1',
      codigo: 'ORDEN_EJECUTADA' as const,
      titulo: 't',
      texto: 'x',
      entregas: [],
      leida: false,
      creadaEn,
    });
    expect(await almacen.crear(aviso('a', '2026-11-01T00:00:00Z'))).toBe(true);
    expect(await almacen.crear(aviso('a', '2026-11-01T00:00:00Z'))).toBe(false);
    await almacen.crear(aviso('b', '2026-11-02T00:00:00Z'));
    await almacen.guardarEntregas('b', [
      { canal: 'correo', estado: 'enviado', intentos: 1, en: 'x' },
    ]);
    const p = await almacen.listar('u1', {
      pagina: 1,
      tamano: 1,
      soloNoLeidas: false,
    });
    expect(p.items[0]).toMatchObject({
      id: 'b',
      entregas: [{ canal: 'correo' }],
    });
    expect(p.total).toBe(2);
    expect(await almacen.marcarLeida('u1', 'b')).toBe(true);
    expect(await almacen.marcarLeida('otro', 'a')).toBe(false);
    const sinLeer = await almacen.listar('u1', {
      pagina: 1,
      tamano: 10,
      soloNoLeidas: true,
    });
    expect(sinLeer.items.map((n) => n.id)).toEqual(['a']);
    expect(await almacen.marcarTodasLeidas('u1')).toBe(1);
    expect((await almacen.obtener('u1', 'a'))?.leida).toBe(true);
    expect(await almacen.obtener('otro', 'a')).toBeUndefined();
  });
});
