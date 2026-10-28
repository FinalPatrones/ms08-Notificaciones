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
