# 27-oct-2026 · Correo por Resend y envío bajo demanda

Rama: `feat/ms08/notificaciones/envio-correo-y-whatsapp` (desde `main`).

## Decisiones

- **ext06 pasa de SendGrid a Resend.** El dominio `accionesud.online` ya está verificado en Resend y `no-reply@accionesud.online` envía. El catálogo de arquitectura se actualizó.
- **Sin SDK:** `ResendCanal` llama `POST https://api.resend.com/emails` con `fetch` (Node 22+). Se evita una dependencia por un solo endpoint, y en las pruebas se inyecta un `fetch` falso.
- **El correo es un canal más** (`correo`) del mismo puerto `CanalEnvio`. El puerto recibe un `asunto` opcional que SMS y WhatsApp ignoran.
- `NOTIFICACIONES_MODO=twilio` ahora significa "proveedores reales": Twilio para SMS y WhatsApp, Resend para el correo. No se renombró para no tocar Infisical ni ms01. En modo `simulado` el correo va al buzón con su asunto.
- **`POST /interno/envios`** (ya estaba en el contrato, sin esquema): `canal`, `destino`, `mensaje` (1–1600) y `asunto` (obligatorio en correo). El `destino` se valida según el canal con un decorador propio (`EsDestinoDelCanal`).
- El enmascarado ahora cubre los correos: `dm***@gmail.com`.

## Configuración nueva (Infisical prod `/ms08`)

| Variable | Valor |
|---|---|
| `RESEND_API_KEY` | llave de Resend (secreto) |
| `RESEND_FROM` | `Acciones UD <no-reply@accionesud.online>` |

Si falta alguna de las dos, el canal `correo` responde 503 y los demás canales siguen funcionando.

## Verificación

- `make calidad`: tsc, oxlint, ESLint, Prettier, 50 pruebas unitarias (86 % de líneas), 17 e2e y build, todo sin errores.
- `make integracion` (simulado): 13 peticiones y 19 aserciones de Postman, sin fallos.
- Prueba real en local con `NOTIFICACIONES_MODO=twilio`:
  - Correo a `dmballesterosm@gmail.com`: **202**, aceptado por Resend.
  - WhatsApp a +573192075462: **502** con `codigoProveedor` 21654. La sesión de 24 h del sandbox estaba vencida (ver `2026-10-26-twilio-trial-y-sandbox.md`). El código del canal no cambió.

## Documentación OpenAPI (misma rama)

Se hizo en la misma rama porque documenta los endpoints nuevos, que aún no tienen commit.

- **Herramienta:** `@nestjs/swagger` 12.0.5. Se usan `@ApiProperty` explícitos y no el plugin del CLI de Nest: las pruebas con Vitest no pasan por ese plugin, y la especificación saldría vacía en ellas.
- **Rutas:**
  - `GET /docs/openapi.json` y `GET /docs/` (Swagger UI);
  - `/docs-json`, `/docs-yaml` y `/api-json` cerradas (404);
  - `GET /` excluido de la documentación.
- **`/docs` sin barra:** redirige a `/docs/` con el prefijo de `X-Forwarded-Prefix` (solo `/[a-z0-9-]+`, para que no sirva como redirección abierta). Sin la redirección, los recursos relativos de la UI se cargarían desde la raíz.
- **Contenido:**
  - servidores `/api` y `/`;
  - esquema `bearer` `jwt` (ningún endpoint lo usa todavía);
  - grupo "Interno · solo red backend";
  - cada operación con resumen y sus 400, 404, 502 y 503;
  - ejemplos con datos ficticios.
- **Verificación:**
  - `make calidad`: 56 pruebas unitarias (96 % de líneas) y 24 e2e, entre ellas `test/docs.e2e-spec.ts`;
  - Postman: 14 peticiones y 22 aserciones, con la petición nueva "Documentación OpenAPI";
  - con inf01 local (`make gateway`), `/ms08/docs/` responde 200.
