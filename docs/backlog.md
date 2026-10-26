# Backlog — ms08 Notificaciones

Tareas propias de este repositorio. Las globales y de interoperabilidad están en `ProyectoFinal/backlog.md`.

Estados: `[ ]` pendiente · `[~]` en curso · `[x]` hecho (con fecha).

## Hecho

- [x] 25-oct · `POST /interno/envios/mfa` (SMS/WhatsApp por Twilio o simulado) — S3-08.
- [x] 25-oct · `POST /interno/envios/prueba` con interruptor `ENVIOS_PRUEBA_HABILITADOS`.
- [x] 25-oct · Segundo linter (ESLint + typescript-eslint) y colección Postman.
- [x] 25-oct · Buzón del modo simulado (`GET /interno/envios/simulados`) para las pruebas de integración.

## Pendiente

- [ ] Configurar `TWILIO_SMS_FROM` en Infisical (`/ms08`, Production) cuando la cuenta Trial tenga número; verificar los 5 números (equipo + docente) — PV-05.
- [ ] Configurar `TWILIO_WHATSAPP_FROM` (sandbox `+14155238886`) y unir los números al sandbox de WhatsApp.
- [ ] Poner `ENVIOS_PRUEBA_HABILITADOS` y `NOTIFICACIONES_MODO` en `/srv/acciones-ud/config/ms08.env` de la VPS (o en Infisical) — hoy en prod el endpoint de prueba queda apagado.
- [ ] `POST /webhooks/twilio/estado` con validación de firma para registrar la entrega.
- [ ] Historial de envíos en db03 (`mdb_notificaciones`) con estado de entrega; el código MFA nunca se guarda.
- [ ] Límite de envíos MFA por destino (evitar abuso de cuota de Twilio).
- [ ] Canal de correo con SendGrid (ext06).
- [ ] Consumidor de RabbitMQ en `/soporte` (empezando por `UsuarioRegistrado`), con deduplicación por `event_id`.
- [ ] Plantillas por evento y canal.
- [ ] Sacar `tsconfig.build.tsbuildinfo` del repositorio y agregarlo al `.gitignore`.
- [ ] Agregar typecheck, lint y pruebas al workflow de CI antes del despliegue (hoy el CD solo construye y despliega).
