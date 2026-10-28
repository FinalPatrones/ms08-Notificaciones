import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from '../app.module.js';
import {
  crearDocumento,
  ETIQUETA_INTERNO,
  redirigirDocsSinBarra,
} from './openapi.js';

function peticion(ruta: string, prefijo?: string, metodo = 'GET'): Request {
  return {
    method: metodo,
    path: ruta,
    get: (cabecera: string) =>
      cabecera === 'X-Forwarded-Prefix' ? prefijo : undefined,
  } as unknown as Request;
}

describe('redirigirDocsSinBarra', () => {
  function ejecutar(req: Request) {
    const redirect = vi.fn();
    const siguiente = vi.fn() as unknown as NextFunction;
    redirigirDocsSinBarra(req, { redirect } as unknown as Response, siguiente);
    return { redirect, siguiente };
  }

  it('redirige /docs a /docs/ con el prefijo de inf01', () => {
    expect(ejecutar(peticion('/docs', '/ms08')).redirect).toHaveBeenCalledWith(
      302,
      '/ms08/docs/',
    );
    expect(ejecutar(peticion('/docs')).redirect).toHaveBeenCalledWith(
      302,
      '/docs/',
    );
  });

  it('descarta un prefijo que podría llevar a otro sitio', () => {
    expect(
      ejecutar(peticion('/docs', '//otro-sitio.com')).redirect,
    ).toHaveBeenCalledWith(302, '/docs/');
  });

  it('deja pasar las demás rutas y métodos', () => {
    expect(ejecutar(peticion('/docs/')).siguiente).toHaveBeenCalled();
    expect(
      ejecutar(peticion('/docs', undefined, 'POST')).siguiente,
    ).toHaveBeenCalled();
  });
});

describe('crearDocumento', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
  });

  afterAll(() => app.close());

  it('documenta las rutas internas en su grupo y con sus errores', () => {
    const doc = crearDocumento(app);
    const envio = doc.paths['/interno/envios'].post;

    expect(envio?.tags).toEqual([ETIQUETA_INTERNO]);
    expect(Object.keys(envio?.responses ?? {})).toEqual(
      expect.arrayContaining(['202', '400', '502', '503']),
    );
    expect(doc.paths['/interno/envios/prueba'].post?.responses).toHaveProperty(
      '404',
    );
    expect(doc.servers?.map((s) => s.url)).toEqual(['/api', '/']);
  });

  it('incluye los esquemas con ejemplos ficticios', () => {
    const esquemas = crearDocumento(app).components?.schemas ?? {};

    expect(Object.keys(esquemas)).toEqual(
      expect.arrayContaining([
        'EnvioDto',
        'EnvioMfaDto',
        'EnvioPruebaDto',
        'ResultadoEnvioRespuesta',
        'MensajeSimuladoRespuesta',
        'ErrorValidacionRespuesta',
        'ErrorProveedorRespuesta',
      ]),
    );
    expect(JSON.stringify(esquemas.EnvioDto)).toContain('ejemplo.com');
  });

  it('no documenta la ruta raíz', () => {
    expect(crearDocumento(app).paths['/']).toBeUndefined();
  });
});
