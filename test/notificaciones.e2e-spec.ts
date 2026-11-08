import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { leerEvento } from '../src/notificaciones/eventos.js';
import { Notificador } from '../src/notificaciones/notificador.js';

const USUARIO = '0b6e2f7c-5a1d-4c3e-8f90-2d7a6b1c9e34';
const ORDEN = 'c3a1b2d4-0000-4000-8000-000000000001';

/**
 * Centro de notificaciones con el almacén en memoria y el modo simulado: los
 * eventos se entregan al Notificador como lo haría el consumidor de inf02.
 */
describe('Centro de notificaciones (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    delete process.env.MONGO_URL;
    delete process.env.RABBITMQ_URL_SOPORTE;
    process.env.NOTIFICACIONES_MODO = 'simulado';
    process.env.ENVIOS_PRUEBA_HABILITADOS = 'true';
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();

    const notificador = app.get(Notificador);
    await notificador.procesar(
      leerEvento(
        JSON.stringify({
          eventId: crypto.randomUUID(),
          tipo: 'UsuarioRegistrado',
          ocurridoEn: '2026-11-09T10:00:00Z',
          usuarioId: USUARIO,
          correo: 'ana@correo.com',
          nombre: 'Ana',
        }),
      ),
    );
    await notificador.procesar(
      leerEvento(
        JSON.stringify({
          eventId: crypto.randomUUID(),
          tipo: 'OrdenEjecutada',
          ocurridoEn: '2026-11-09T14:31:00Z',
          ordenId: ORDEN,
          usuarioId: USUARIO,
          ticker: 'AAPL',
          lado: 'COMPRA',
          cantidadEjecutada: '10',
          precioEjecucion: '228.41',
          cantidadPendiente: '0',
        }),
      ),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('sin X-Usuario-Id responde 401', async () => {
    await request(app.getHttpServer()).get('/notificaciones').expect(401);
    await request(app.getHttpServer())
      .get('/notificaciones')
      .set('X-Usuario-Id', 'no-uuid')
      .expect(401);
  });

  it('lista las notificaciones del usuario con su entrega', async () => {
    const r = await request(app.getHttpServer())
      .get('/notificaciones?tamano=10')
      .set('X-Usuario-Id', USUARIO)
      .expect(200);
    expect(r.body.total).toBe(2);
    expect(r.body.noLeidas).toBe(2);
    expect(r.body.items[0]).toMatchObject({
      codigo: 'ORDEN_EJECUTADA',
      titulo: 'Orden ejecutada: AAPL',
      enlace: `/app/ordenes/${ORDEN}`,
      leida: false,
      entregas: [{ canal: 'correo', estado: 'simulado' }],
    });
    expect(r.body.items[0].eventId).toBeUndefined();
    expect(r.body.items[0].destinatario).toBeUndefined();

    const correo = await request(app.getHttpServer())
      .get('/interno/envios/simulados?destino=ana%40correo.com')
      .expect(200);
    expect(correo.body).toHaveLength(2);
  });

  it('valida los filtros', async () => {
    await request(app.getHttpServer())
      .get('/notificaciones?tamano=500')
      .set('X-Usuario-Id', USUARIO)
      .expect(400);
  });

  it('detalle, marcar una y marcar todas', async () => {
    const lista = await request(app.getHttpServer())
      .get('/notificaciones')
      .set('X-Usuario-Id', USUARIO);
    const id = encodeURIComponent(lista.body.items[0].id as string);
    await request(app.getHttpServer())
      .get(`/notificaciones/${id}`)
      .set('X-Usuario-Id', USUARIO)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/notificaciones/${id}`)
      .set('X-Usuario-Id', '9a9a9a9a-1111-4222-8333-444444444444')
      .expect(404);
    await request(app.getHttpServer())
      .post(`/notificaciones/${id}/leida`)
      .set('X-Usuario-Id', USUARIO)
      .expect(204);
    await request(app.getHttpServer())
      .post('/notificaciones/no-existe/leida')
      .set('X-Usuario-Id', USUARIO)
      .expect(404);
    const sinLeer = await request(app.getHttpServer())
      .get('/notificaciones?soloNoLeidas=true')
      .set('X-Usuario-Id', USUARIO)
      .expect(200);
    expect(sinLeer.body.total).toBe(1);
    const todas = await request(app.getHttpServer())
      .post('/notificaciones/leidas')
      .set('X-Usuario-Id', USUARIO)
      .expect(200);
    expect(todas.body).toEqual({ marcadas: 1 });
  });
});
