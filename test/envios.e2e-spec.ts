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
  // ResendCanal toma `fetch` al construirse: se reemplaza antes de compilar.
  const http = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ id: 're-e2e' }), { status: 200 }),
    );
  vi.stubGlobal('fetch', http);
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CLIENTE_TWILIO)
    .useValue({ messages: { create } })
    .compile();
  const app: INestApplication<App> = modulo.createNestApplication();
  await app.init();
  return { app, create, http };
}

describe('Envíos internos (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
    process.env = { ...ENTORNO_ORIGINAL };
    vi.unstubAllGlobals();
  });

  describe('con Twilio (cliente falso)', () => {
    let create: ReturnType<typeof vi.fn>;
    let http: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      ({ app, create, http } = await crearApp({
        NOTIFICACIONES_MODO: 'twilio',
        TWILIO_ACCOUNT_SID: 'AC-e2e',
        TWILIO_AUTH_TOKEN: 'token-e2e',
        TWILIO_SMS_FROM: '+15550001111',
        TWILIO_WHATSAPP_FROM: '+14155238886',
        RESEND_API_KEY: 're-llave-e2e',
        RESEND_FROM: 'Acciones UD <no-reply@accionesud.online>',
        ENVIOS_PRUEBA_HABILITADOS: 'true',
      }));
    });

    it('POST /interno/envios manda un correo por Resend', async () => {
      const respuesta = await request(app.getHttpServer())
        .post('/interno/envios')
        .send({
          canal: 'correo',
          destino: 'inversionista@ejemplo.com',
          asunto: 'PruebaDesdeAPI',
          mensaje: 'Hola Mundo',
        })
        .expect(202);

      expect(respuesta.body).toMatchObject({
        tipo: 'demanda',
        canal: 'correo',
        estado: 'aceptado',
        proveedorId: 're-e2e',
        destino: 'in***@ejemplo.com',
      });
      const cuerpo = JSON.parse(
        (http.mock.calls[0][1] as RequestInit).body as string,
      );
      expect(cuerpo).toMatchObject({
        to: ['inversionista@ejemplo.com'],
        subject: 'PruebaDesdeAPI',
      });
    });

    it('POST /interno/envios manda un WhatsApp por Twilio', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios')
        .send({
          canal: 'whatsapp',
          destino: '+573001234567',
          mensaje: 'Tu orden fue ejecutada',
        })
        .expect(202);

      expect(create).toHaveBeenCalledWith({
        to: 'whatsapp:+573001234567',
        from: 'whatsapp:+14155238886',
        body: 'Tu orden fue ejecutada',
      });
    });

    it('POST /interno/envios exige asunto en el correo', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios')
        .send({
          canal: 'correo',
          destino: 'inversionista@ejemplo.com',
          mensaje: 'Hola',
        })
        .expect(400);
      expect(http).not.toHaveBeenCalled();
    });

    it('POST /interno/envios valida el destino según el canal', async () => {
      const respuesta = await request(app.getHttpServer())
        .post('/interno/envios')
        .send({
          canal: 'correo',
          destino: '+573001234567',
          mensaje: 'x',
          asunto: 'x',
        })
        .expect(400);
      expect((respuesta.body as { message: string[] }).message).toContain(
        'destino debe ser un correo electrónico',
      );

      await request(app.getHttpServer())
        .post('/interno/envios')
        .send({ canal: 'whatsapp', destino: 'a@ejemplo.com', mensaje: 'x' })
        .expect(400);
    });

    it('POST /interno/envios responde 502 si Resend rechaza', async () => {
      http.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ name: 'validation_error', message: 'no' }),
          { status: 403 },
        ),
      );
      const respuesta = await request(app.getHttpServer())
        .post('/interno/envios')
        .send({
          canal: 'correo',
          destino: 'inversionista@ejemplo.com',
          asunto: 'x',
          mensaje: 'x',
        })
        .expect(502);
      expect(respuesta.body.codigoProveedor).toBe('validation_error');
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
  });

  describe('con Twilio sin remitentes ni Resend', () => {
    beforeEach(async () => {
      ({ app } = await crearApp({
        NOTIFICACIONES_MODO: 'twilio',
        TWILIO_ACCOUNT_SID: 'AC-e2e',
        TWILIO_AUTH_TOKEN: 'token-e2e',
        ENVIOS_PRUEBA_HABILITADOS: 'true',
      }));
    });

    it('responde 503 si WhatsApp no tiene remitente', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/prueba')
        .send({ destino: '+573001234567', canal: 'whatsapp' })
        .expect(503);
    });

    it('responde 503 si falta RESEND_API_KEY', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios/prueba')
        .send({ destino: 'inversionista@ejemplo.com', canal: 'correo' })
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

    it('el buzón guarda el correo con su asunto', async () => {
      await request(app.getHttpServer())
        .post('/interno/envios')
        .send({
          canal: 'correo',
          destino: 'inversionista@ejemplo.com',
          asunto: 'Reporte',
          mensaje: 'Tu reporte está listo',
        })
        .expect(202);

      const respuesta = await request(app.getHttpServer())
        .get('/interno/envios/simulados')
        .query({ destino: 'inversionista@ejemplo.com' })
        .expect(200);

      expect(respuesta.body[0]).toMatchObject({
        canal: 'correo',
        asunto: 'Reporte',
        texto: 'Tu reporte está listo',
      });
    });

    it('GET /interno/envios/simulados valida el destino', async () => {
      await request(app.getHttpServer())
        .get('/interno/envios/simulados')
        .query({ destino: 'abc' })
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
