import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';

/** Grupo de las rutas que inf01 nunca publica (`repositorios/CLAUDE.md` §10). */
export const ETIQUETA_INTERNO = 'Interno · solo red backend';
export const ETIQUETA_SALUD = 'Salud';

export function crearDocumento(app: INestApplication): OpenAPIObject {
  const configuracion = new DocumentBuilder()
    .setTitle('ms08 · Notificaciones')
    .setDescription(
      'Envíos por SMS y WhatsApp (Twilio, ext05), por correo (Resend, ext06) y por Telegram (ext08). ' +
        'Las rutas `/interno/*` solo existen en la red `backend`: inf01 no las publica.',
    )
    .setVersion('0.0.1')
    .addServer('/api', 'Detrás de inf01 (Nginx)')
    .addServer('/', 'Directo al servicio')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'jwt',
    )
    .addTag(ETIQUETA_INTERNO, 'Solo red backend; nunca se publica en inf01.')
    .addTag('Administración', 'Solo el rol ADMINISTRADOR.')
    .addTag(ETIQUETA_SALUD)
    .build();
  return SwaggerModule.createDocument(app, configuracion);
}

/** Solo prefijos de inf01 como `/ms08`, para no redirigir a otro sitio. */
const PREFIJO_VALIDO = /^\/[a-z0-9-]{1,32}$/;

/**
 * `/docs` sin barra rompería los recursos relativos de la UI: redirige a
 * `/docs/`, respetando el prefijo que pone inf01 (`X-Forwarded-Prefix: /ms08`).
 */
export function redirigirDocsSinBarra(
  req: Request,
  res: Response,
  siguiente: NextFunction,
): void {
  if (req.method !== 'GET' || req.path !== '/docs') {
    siguiente();
    return;
  }
  const prefijo = req.get('X-Forwarded-Prefix') ?? '';
  res.redirect(302, `${PREFIJO_VALIDO.test(prefijo) ? prefijo : ''}/docs/`);
}

/**
 * Especificación en `GET /docs/openapi.json` y Swagger UI en `GET /docs/`.
 * Las demás rutas por defecto (`/docs-json`, `/docs-yaml`) quedan cerradas. Los
 * recursos de la UI son relativos, así que funcionan detrás de `/ms08/docs/`.
 */
export function configurarDocumentacion(app: INestApplication): void {
  app.use(redirigirDocsSinBarra);
  SwaggerModule.setup('docs', app, () => crearDocumento(app), {
    jsonDocumentUrl: 'docs/openapi.json',
    raw: ['json'],
    customSiteTitle: 'ms08 · Notificaciones',
  });
}
