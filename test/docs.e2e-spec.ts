import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import {
  configurarDocumentacion,
  ETIQUETA_INTERNO,
} from './../src/docs/openapi.js';

interface Especificacion {
  servers: { url: string }[];
  paths: Record<string, Record<string, { tags?: string[] }>>;
  components: { securitySchemes: Record<string, { scheme: string }> };
}

describe('Documentación OpenAPI (e2e)', () => {
  let app: INestApplication<App>;
  const ENTORNO_ORIGINAL = { ...process.env };

  beforeAll(async () => {
    process.env = { ...ENTORNO_ORIGINAL, NOTIFICACIONES_MODO: 'simulado' };
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    configurarDocumentacion(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = { ...ENTORNO_ORIGINAL };
  });

  it('GET /docs/openapi.json tiene servidores, rutas y esquema bearer', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/docs/openapi.json')
      .expect(200);
    const spec = respuesta.body as Especificacion;

    expect(spec.servers.map((s) => s.url)).toEqual(['/api', '/']);
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        '/interno/envios',
        '/interno/envios/mfa',
        '/interno/envios/prueba',
        '/interno/envios/simulados',
        '/salud',
      ]),
    );
    expect(spec.paths['/interno/envios'].post.tags).toEqual([ETIQUETA_INTERNO]);
    expect(spec.paths['/']).toBeUndefined();
    expect(spec.components.securitySchemes.jwt.scheme).toBe('bearer');
  });

  it('GET /docs/ sirve Swagger UI con recursos relativos', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/docs/')
      .expect(200);
    expect(respuesta.text).toContain('src="./swagger-ui-bundle.js"');
  });

  it('GET /docs redirige a /docs/ con el prefijo de inf01', async () => {
    await request(app.getHttpServer())
      .get('/docs')
      .expect(302)
      .expect('Location', '/docs/');
    await request(app.getHttpServer())
      .get('/docs')
      .set('X-Forwarded-Prefix', '/ms08')
      .expect(302)
      .expect('Location', '/ms08/docs/');
  });

  it('ignora un prefijo que no es de inf01', async () => {
    await request(app.getHttpServer())
      .get('/docs')
      .set('X-Forwarded-Prefix', '//otro-sitio.com')
      .expect(302)
      .expect('Location', '/docs/');
  });

  it.each(['/docs-json', '/docs-yaml', '/api-json'])(
    '%s queda cerrada',
    async (ruta) => {
      await request(app.getHttpServer()).get(ruta).expect(404);
    },
  );
});
