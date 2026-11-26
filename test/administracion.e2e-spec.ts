import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';

const ADMIN = { 'x-usuario-id': 'admin-1', 'x-usuario-roles': 'ADMINISTRADOR' };
const OFICIAL = {
  'x-usuario-id': 'oficial-1',
  'x-usuario-roles': 'OFICIAL_CUMPLIMIENTO',
};

/** Administración de notificaciones con el almacén en memoria y el modo simulado. */
describe('Administración de notificaciones (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    delete process.env.MONGO_URL;
    delete process.env.RABBITMQ_URL_SOPORTE;
    process.env.NOTIFICACIONES_MODO = 'simulado';
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('pide el usuario de inf01 y el rol ADMINISTRADOR', async () => {
    await request(app.getHttpServer()).get('/admin/plantillas').expect(401);
    await request(app.getHttpServer())
      .get('/admin/plantillas')
      .set({ 'x-usuario-id': 'u1', 'x-usuario-roles': 'INVERSIONISTA' })
      .expect(403);
  });

  it('el oficial de cumplimiento solo consulta (UI-OFC-06)', async () => {
    const servidor = app.getHttpServer();
    await request(servidor).get('/admin/plantillas').set(OFICIAL).expect(200);
    await request(servidor)
      .get('/admin/plantillas/BIENVENIDA')
      .set(OFICIAL)
      .expect(200);
    await request(servidor)
      .get('/admin/envios/fallidos')
      .set(OFICIAL)
      .expect(200);
    await request(servidor)
      .post('/admin/envios/no-existe/reintentar')
      .set(OFICIAL)
      .expect(403);
    await request(servidor)
      .get('/admin/envios/proveedores')
      .set(OFICIAL)
      .expect(403);
  });

  it('lista las plantillas y consulta una', async () => {
    const lista = await request(app.getHttpServer())
      .get('/admin/plantillas')
      .set(ADMIN)
      .expect(200);
    expect((lista.body as { codigo: string }[]).map((p) => p.codigo)).toContain(
      'ORDEN_EJECUTADA',
    );
    const una = await request(app.getHttpServer())
      .get('/admin/plantillas/BIENVENIDA')
      .set(ADMIN)
      .expect(200);
    expect(
      (una.body as { ejemplo: { asunto: string } }).ejemplo.asunto,
    ).toContain('Bienvenid');
    await request(app.getHttpServer())
      .get('/admin/plantillas/NO_EXISTE')
      .set(ADMIN)
      .expect(404);
  });

  it('lista los envíos fallidos, valida la página y no reintenta lo que no existe', async () => {
    const r = await request(app.getHttpServer())
      .get('/admin/envios/fallidos?pagina=1&tamano=10')
      .set(ADMIN)
      .expect(200);
    expect(r.body).toMatchObject({
      items: [],
      total: 0,
      pagina: 1,
      tamano: 10,
    });
    await request(app.getHttpServer())
      .get('/admin/envios/fallidos?tamano=500')
      .set(ADMIN)
      .expect(400);
    await request(app.getHttpServer())
      .post('/admin/envios/no-existe/reintentar')
      .set(ADMIN)
      .expect(404);
  });

  it('informa el estado de los proveedores (simulado)', async () => {
    const r = await request(app.getHttpServer())
      .get('/admin/envios/proveedores')
      .set(ADMIN)
      .expect(200);
    expect(r.body).toMatchObject({ modo: 'simulado' });
    expect(
      (r.body as { proveedores: { proveedor: string }[] }).proveedores.map(
        (p) => p.proveedor,
      ),
    ).toEqual(['Resend', 'Twilio', 'Telegram']);
  });
});
