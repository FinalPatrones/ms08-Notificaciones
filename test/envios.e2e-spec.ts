import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { CLIENTE_TWILIO } from './../src/envios/canales/twilio.canal.js';

const ENTORNO_ORIGINAL = { ...process.env };

async function crearApp(entorno: Record<string, string>) {
  process.env = { ...ENTORNO_ORIGINAL, ...entorno };
  const create = vi.fn().mockResolvedValue({ sid: 'SM-e2e' });
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CLIENTE_TWILIO)
    .useValue({ messages: { create } })
    .compile();
  const app: INestApplication<App> = modulo.createNestApplication();
  await app.init();
  return { app, create };
}

describe('Envíos internos (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
    process.env = { ...ENTORNO_ORIGINAL };
  });

  describe('con Twilio (cliente falso)', () => {
    let create: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      ({ app, create } = await crearApp({
        NOTIFICACIONES_MODO: 'twilio',
        TWILIO_ACCOUNT_SID: 'AC-e2e',
        TWILIO_AUTH_TOKEN: 'token-e2e',
        TWILIO_SMS_FROM: '+15550001111',
        ENVIOS_PRUEBA_HABILITADOS: 'true',
      }));
    });

    it('POST /interno/envios/mfa entrega el código a Twilio', async () => {
      const respuesta = await request(app.getHttpServer())
        .post('/interno/envios/mfa')
        .send({ destino: '+573001234567', codigo: '123456' })
        .expect(202);

      expect(respuesta.body).toMatchObject({
        tipo: 'mfa',
        canal: 'sms',
        estado: 'aceptado',
        proveedorId: 'SM-e2e',
        destino: '+57******4567',
      });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          to: '+573001234567',
          from: '+15550001111',
        }),
      );
    });

    it('rechaza un código MFA mal formado con 400', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/mfa')
        .send({ destino: '+573001234567', codigo: '12ab' })
        .expect(400);
      expect(create).not.toHaveBeenCalled();
    });

    it('rechaza campos que no están en el contrato', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/prueba')
        .send({ destino: '+573001234567', canal: 'sms', extra: 1 })
        .expect(400);
    });

    it('GET /interno/envios/simulados no existe en modo twilio', async () => {
      await request(app.getHttpServer())
        .get('/interno/envios/simulados')
        .expect(404);
    });

    it('responde 503 si WhatsApp no tiene remitente', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/prueba')
        .send({ destino: '+573001234567', canal: 'whatsapp' })
        .expect(503);
    });
  });

  describe('en modo simulado', () => {
    beforeEach(async () => {
      ({ app } = await crearApp({
        NOTIFICACIONES_MODO: 'simulado',
        ENVIOS_PRUEBA_HABILITADOS: 'true',
      }));
    });

    it('POST /interno/envios/prueba responde simulado', async () => {
      const respuesta = await request(app.getHttpServer())
        .post('/interno/envios/prueba')
        .send({ destino: '+573001234567', canal: 'whatsapp' })
        .expect(202);

      expect(respuesta.body.estado).toBe('simulado');
      expect(respuesta.body.proveedorId).toMatch(/^SIM-/);
    });

    it('GET /interno/envios/simulados devuelve el código MFA enviado', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/mfa')
        .send({ destino: '+573001234567', codigo: '246810' })
        .expect(202);

      const respuesta = await request(app.getHttpServer())
        .get('/interno/envios/simulados')
        .query({ destino: '+573001234567' })
        .expect(200);

      expect(respuesta.body[0].texto).toContain('246810');
    });

    it('GET /interno/envios/simulados valida el destino', async () => {
      await request(app.getHttpServer())
        .get('/interno/envios/simulados')
        .query({ destino: '300' })
        .expect(400);
    });
  });

  describe('con las pruebas deshabilitadas', () => {
    beforeEach(async () => {
      ({ app } = await crearApp({ NOTIFICACIONES_MODO: 'simulado' }));
    });

    it('POST /interno/envios/prueba responde 404', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/prueba')
        .send({ destino: '+573001234567', canal: 'sms' })
        .expect(404);
    });
  });
});
