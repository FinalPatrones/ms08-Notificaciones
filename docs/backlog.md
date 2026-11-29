# Backlog — ms08 Notificaciones

Tareas propias de este repositorio. Las globales y de interoperabilidad están en `ProyectoFinal/backlog.md`.

Estados: `[ ]` pendiente · `[~]` en curso · `[x]` hecho (con fecha).

## Hecho

- [x] 28-nov · **Aviso de pago de comisiones al comisionista (HU-66):** `ComisionistaLiquidado` de ms06 → correo siempre y centro de notificaciones, código `LIQUIDACION_COMISIONES`, enlace `/asesor/liquidaciones`; plantilla en el catálogo de administración. Rama `feat/ms08/notificaciones/aviso-liquidacion-comisionista`. Apunte `2026-11-28-aviso-liquidacion-comisionista.md`.
- [x] 25-nov · **Lectura para el oficial de cumplimiento (UI-OFC-06, HU-43):** `GET /admin/plantillas`, `/admin/plantillas/{codigo}` y `/admin/envios/fallidos` admiten también `OFICIAL_CUMPLIMIENTO`; reintentar y el estado de los proveedores siguen solo para ADMINISTRADOR. Rama `feat/ms08/administracion/lectura-oficial`. Apunte `2026-11-25-lectura-oficial.md`.
- [x] 28-nov · `npm ci` con el `package-lock.json` de `main` funciona en `node:24-slim` (se regeneró en algún PR posterior); lo que fallaba en Fedora era el volumen de Docker sin `:Z` (SELinux), que hace ver el lockfile como inexistente.

- [x] 14-nov · **Administración de notificaciones e integraciones** (UI-ADM-06 y UI-ADM-08): `GET /admin/plantillas` y `/admin/plantillas/{codigo}` (catálogo con ejemplo; sin edición), `GET /admin/envios/fallidos`, `POST /admin/envios/{id}/reintentar` (solo los canales fallidos) y `GET /admin/envios/proveedores` (Resend, Twilio, Telegram). Rol ADMINISTRADOR por `X-Usuario-Roles`. Rama `feat/ms08/administracion/plantillas-envios-integraciones`. Apunte `2026-11-14-administracion-notificaciones.md`.
- [ ] Edición de plantillas (`PUT /admin/plantillas/{id}`): hoy viven en el código.
- [x] 12-nov · Aviso de restricción de operaciones (AUD-226): `UsuarioRestringido` y `RestriccionLevantada` de ms09, y el cambio de estado que hace un administrador directo en ms01 (E03 con `actorId`), siempre por correo y en el centro de notificaciones. Rama `feat/ms08/cumplimiento/aviso-restriccion`.
- [x] 12-nov · Aviso de cuenta rechazada por Alpaca (E15 `REJECTED`): por correo siempre y por los canales de saldo, con los campos a corregir o "en revisión" si es interno. El aviso de depósito rechazado por `CUENTA_RECHAZADA` enlaza a la corrección. Rama `feat/ms08/cuentas/aviso-cuenta-rechazada`.
- [x] 09-nov · Aviso de `TransferenciaRechazada` (E33): depósito o retiro rechazado por Alpaca y revertido, con el motivo explicado. Rama `feat/ms08/fondos/aviso-transferencia-rechazada`.
- [x] 05-nov · Canal `telegram` (ext08) y bot con long polling que completa la vinculación con ms01. Apunte `2026-11-05-canal-telegram.md`.
- [x] 25-oct · `POST /interno/envios/mfa` (SMS/WhatsApp por Twilio o simulado) — S3-08.
- [x] 25-oct · `POST /interno/envios/prueba` con interruptor `ENVIOS_PRUEBA_HABILITADOS`.
- [x] 25-oct · Segundo linter (ESLint + typescript-eslint) y colección Postman.
- [x] 25-oct · Buzón del modo simulado (`GET /interno/envios/simulados`) para las pruebas de integración.
- [x] 27-oct · Canal de correo con Resend (ext06, reemplaza a SendGrid) y `POST /interno/envios` bajo demanda por SMS, WhatsApp o correo. El MFA y la prueba también aceptan `correo`.
- [x] 27-oct · Documentación OpenAPI con `@nestjs/swagger` (§10): `/docs/openapi.json` y `/docs/`; inf01 la publica en `/ms08/docs/` (rama `feat/inf04/inf01/documentacion-ms08`).

- [x] 08-nov · **Avisos por eventos (S5-02 · AUD-157, S6-03b · AUD-206):** consumidor de `ms08.eventos` en `/soporte` con DLQ, réplica de preferencias (E02) y contactos (E01) en db03, plantillas por evento, envío al canal preferido con reintentos, cuota por canal y deduplicación por `{eventId}:{destinatario}`. Apunte `2026-11-08-avisos-por-eventos.md`.
- [x] 08-nov · Centro de notificaciones: `GET /notificaciones`, `GET /notificaciones/{id}`, `POST /notificaciones/{id}/leida`, `POST /notificaciones/leidas`.
- [x] 08-nov · Historial de envíos en db03 (`mdb_notificaciones.notificaciones`) con estado por canal; el código MFA nunca se guarda.
- [x] 08-nov · Consumidor de RabbitMQ en `/soporte` y plantillas por evento y canal.
- [x] 08-nov · Aviso en tiempo real: cada notificación nueva se publica en `usuario.{id}` (db04) para el toast vía ms13 `/ws`. Los enlaces de órdenes y alertas llevan a `/app/acciones/{ticker}` y la bienvenida a `/app/perfil`. Apunte `2026-11-08-tiempo-real-y-enlaces.md`.

- [x] 25-nov · **Avisos de fraude y anomalías (S7-08, AUD-312):** `AnomaliaDetectada` al usuario (aviso de seguridad) y al oficial y al administrador; `CasoFraudeActualizado` al personal (junta si se confirma); restricción por fraude sin vencimiento. Personal por `GET /interno/usuarios/contactos?rol=` de ms01. Rama `feat/ms08/cumplimiento/avisos-fraude`.

## Pendiente

- [ ] Configurar `TWILIO_SMS_FROM` en Infisical (`/ms08`, Production) cuando la cuenta Trial tenga número; verificar los 5 números (equipo + docente) — PV-05.
- [x] 26-oct · `TWILIO_WHATSAPP_FROM=+14155238886` y modo `twilio` en Infisical (MFA por WhatsApp sandbox).
- [ ] Unir al sandbox de WhatsApp los números del equipo y del docente (cada uno envía `join <palabra>`).
- [ ] Poner `ENVIOS_PRUEBA_HABILITADOS` y `NOTIFICACIONES_MODO` en `/srv/acciones-ud/config/ms08.env` de la VPS (o en Infisical) — hoy en prod el endpoint de prueba queda apagado.
- [ ] `POST /webhooks/twilio/estado` con validación de firma para registrar la entrega.
- [ ] Límite de envíos MFA por destino (evitar abuso de cuota de Twilio).
- [x] 27-oct · `RESEND_API_KEY` y `RESEND_FROM` en Infisical `/ms08` (Production).
- [ ] Correo en HTML con plantilla (hoy solo texto plano) y webhook de entrega de Resend.
- [ ] Sacar `tsconfig.build.tsbuildinfo` del repositorio y agregarlo al `.gitignore`.
- [x] 25-oct · `Makefile` (`make calidad`, `make integracion`) y `.github/workflows/calidad.yml` en los PR hacia `main`.
- [ ] `ALARMAS_TECNICAS_DESTINOS` en Infisical `/ms08` (correo o grupo de Telegram del equipo).
- [ ] Desplegar después del merge de ms01 `feat/ms01/notificaciones/contacto-interno` (`GET /interno/usuarios/{id}/contacto`).
- [ ] `RESUMEN_DIARIO`: programar el resumen (hoy no hay productor).
- [ ] Pantalla de administración de plantillas (`/admin/plantillas`) y de envíos fallidos (`/admin/envios/fallidos`, reintento manual desde la DLQ).
