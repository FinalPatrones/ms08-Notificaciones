# Backlog — ms08 Notificaciones

Tareas propias de este repositorio. Las globales y de interoperabilidad están en `ProyectoFinal/backlog.md`.

Estados: `[ ]` pendiente · `[~]` en curso · `[x]` hecho (con fecha).

## Hecho

- [x] 05-nov · Canal `telegram` (ext08) y bot con long polling que completa la vinculación con ms01. Apunte `2026-11-05-canal-telegram.md`.
- [x] 25-oct · `POST /interno/envios/mfa` (SMS/WhatsApp por Twilio o simulado) — S3-08.
- [x] 25-oct · `POST /interno/envios/prueba` con interruptor `ENVIOS_PRUEBA_HABILITADOS`.
- [x] 25-oct · Segundo linter (ESLint + typescript-eslint) y colección Postman.
- [x] 25-oct · Buzón del modo simulado (`GET /interno/envios/simulados`) para las pruebas de integración.
- [x] 27-oct · Canal de correo con Resend (ext06, reemplaza a SendGrid) y `POST /interno/envios` bajo demanda por SMS, WhatsApp o correo. El MFA y la prueba también aceptan `correo`.
- [x] 27-oct · Documentación OpenAPI con `@nestjs/swagger` (§10): `/docs/openapi.json` y `/docs/`; inf01 la publica en `/ms08/docs/` (rama `feat/inf04/inf01/documentacion-ms08`).

## Pendiente

- [ ] Configurar `TWILIO_SMS_FROM` en Infisical (`/ms08`, Production) cuando la cuenta Trial tenga número; verificar los 5 números (equipo + docente) — PV-05.
- [x] 26-oct · `TWILIO_WHATSAPP_FROM=+14155238886` y modo `twilio` en Infisical (MFA por WhatsApp sandbox).
- [ ] Unir al sandbox de WhatsApp los números del equipo y del docente (cada uno envía `join <palabra>`).
- [ ] Poner `ENVIOS_PRUEBA_HABILITADOS` y `NOTIFICACIONES_MODO` en `/srv/acciones-ud/config/ms08.env` de la VPS (o en Infisical) — hoy en prod el endpoint de prueba queda apagado.
- [ ] `POST /webhooks/twilio/estado` con validación de firma para registrar la entrega.
- [ ] Historial de envíos en db03 (`mdb_notificaciones`) con estado de entrega; el código MFA nunca se guarda.
- [ ] Límite de envíos MFA por destino (evitar abuso de cuota de Twilio).
- [x] 27-oct · `RESEND_API_KEY` y `RESEND_FROM` en Infisical `/ms08` (Production).
- [ ] Correo en HTML con plantilla (hoy solo texto plano) y webhook de entrega de Resend.
- [ ] Consumidor de RabbitMQ en `/soporte` (empezando por `UsuarioRegistrado`), con deduplicación por `event_id`.
- [ ] Plantillas por evento y canal.
- [ ] Sacar `tsconfig.build.tsbuildinfo` del repositorio y agregarlo al `.gitignore`.
- [x] 25-oct · `Makefile` (`make calidad`, `make integracion`) y `.github/workflows/calidad.yml` en los PR hacia `main`.
