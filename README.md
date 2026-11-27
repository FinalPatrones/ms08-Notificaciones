# ms08 — Notificaciones

Microservicio de **Acciones UD**, plataforma web de day trading del proyecto final de *Diseño Arquitectural de Software y Patrones* (Universidad Distrital).

| Campo | Valor |
|---|---|
| ID | ms08 |
| Dominio | Transparencia |
| Lenguaje / framework | TypeScript (Node.js) · NestJS |
| Almacenamiento | db03 MongoDB (`mdb_notificaciones`) |
| Externos | ext05 Twilio (SMS y WhatsApp) · ext06 Resend (correo) · ext08 Telegram |
| Contratos | [contratos.md](contratos.md) (borrador) |
| Estado | Códigos MFA y envíos bajo demanda; avisos por eventos de `/soporte` al canal preferido (S5-02, S6-03b) y centro de notificaciones (`GET /notificaciones`) |

## Qué hace

Convierte los eventos de negocio en **mensajes para el usuario** por el canal que este eligió, y guarda la evidencia de cada envío.

- Consumo de eventos: órdenes, saldo, alertas, apertura y cierre de mercados, cambios de horario, cancelaciones, suscripción y anomalías.
- Copia local de las preferencias de cada usuario (a partir de `PreferenciasActualizadas`).
- Resolución de destinatarios: el usuario, los suscritos a un mercado, el comisionista o el área de cumplimiento.
- Plantillas por evento y por canal.
- Envío por SMS y WhatsApp (Twilio) y por correo (SendGrid).
- Envío inmediato del código MFA por endpoint interno, sin pasar por el bus.
- Resumen diario de operaciones programado para quien lo solicitó.
- Reintentos con espera, cola de mensajes muertos (DLQ) y deduplicación.
- Historial de envíos con su estado de entrega y control de cuotas de los proveedores.

## Para qué lo hace

Casi todo lo que pasa en la plataforma debe llegarle a alguien: una orden ejecutada, una alerta de precio, un mercado que abre, una anomalía para cumplimiento. Si cada servicio enviara sus propios SMS y correos, se duplicaría la integración con los proveedores y se ignorarían las preferencias del usuario. ms08 **centraliza la comunicación saliente**: ningún servicio lo invoca, todos publican eventos y él decide a quién, por qué canal y con qué plantilla. Si Twilio falla, las órdenes siguen fluyendo.

## Cómo lo hace

**Stack previsto**

- **NestJS** (módulos, decoradores e inyección de dependencias) sobre Node.js.
- Consumidor de RabbitMQ (por ejemplo `@golevelup/nestjs-rabbitmq` o `@nestjs/microservices`) en el vhost `/soporte`.
- Mongoose para MongoDB (db03).
- SDK oficiales `twilio` y `@sendgrid/mail`; plantillas con Handlebars y MJML para correo.

**Canales como adaptadores:** cada canal (SMS, WhatsApp, correo, panel) implementa la misma interfaz. Agregar un canal (por ejemplo, push) es agregar un adaptador, sin tocar el núcleo.

**Flujo por evento**

1. Llega un evento de `/soporte` a la cola propia de ms08.
2. Se resuelven los destinatarios y sus preferencias desde la copia local en db03.
3. Se renderiza la plantilla del evento para cada canal elegido.
4. Se envía con deduplicación por `event_id` + destinatario + canal; si falla, se reintenta con espera y, al agotar reintentos, va a la DLQ.
5. Se registra el envío y su estado de entrega (Twilio informa por webhook).

**Implementado (8-nov, S5-02 · S6-03b):** consumidor `amqplib` de `ms08.eventos` con confirmación manual y DLQ; MongoDB con el driver oficial (`mongodb`), sin Mongoose; plantillas en TypeScript (texto para SMS, WhatsApp y Telegram, y el mismo marco HTML del correo del código). La deduplicación es por `{eventId}:{destinatario}`. Detalle en `docs/apuntes/2026-11-08-avisos-por-eventos.md`.

**Excepción MFA:** el código MFA llega por `POST /interno/envios/mfa` de forma síncrona desde ms01. No pasa por RabbitMQ y no queda en colas ni en la auditoría.

**Datos**

| Almacén | Contenido |
|---|---|
| db03 · `mdb_notificaciones` | plantillas, preferencias replicadas, historial de envíos |

**Eventos**

- Consume prácticamente todos los eventos de negocio (vhost `/soporte`). Ver [contratos.md](contratos.md).

**Principios de diseño**

| Principio | Qué facilita |
|---|---|
| Consumidor reactivo | Nadie invoca a ms08: publican eventos y él reacciona. |
| Abierto/cerrado (canales como plugins) | Nuevos canales sin tocar el núcleo. |
| Idempotencia y deduplicación | Un reintento no envía dos SMS iguales. |
| Aislamiento de fallos | Opera en `/soporte` con DLQ y límite de cola. |
| Minimización de datos | El código MFA no queda en colas ni en la auditoría. |

## Pendientes

- **PV-05:** cuotas vigentes del plan gratuito de Twilio (números verificados: los cuatro integrantes y el docente).

## Ejecución local

Esqueleto generado con `nest new` (NestJS 12.1.3, TypeScript estricto, Vitest, oxlint).

```bash
npm install
npm test              # pruebas unitarias
npm run test:e2e      # pruebas e2e del módulo (supertest, Twilio falso)
npm run start:dev     # levanta el servicio en http://localhost:3000
```

Requiere Node.js 24 o superior (npm 11). Con npm 10 la instalación falla; si la máquina tiene npm 10, `npx -y npm@11 install`.

### Variables de entorno

Los secretos viven en **Infisical** (proyecto DesarrolloAccionesUd, carpeta `/ms08` del entorno Production). Para correr con ellos:

```bash
infisical run --env prod --path /ms08 -- npm run start:dev
```

| Variable | Uso |
|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Credenciales de ext05 (en Infisical). |
| `TWILIO_SMS_FROM` | Número de Twilio que envía los SMS (E.164). **Pendiente:** la cuenta Trial aún no tiene número. |
| `TWILIO_WHATSAPP_FROM` | Remitente de WhatsApp (sandbox: `+14155238886`). En producción el MFA va por aquí mientras la cuenta sea Trial. |
| `TELEGRAM_ACTIVO` | `true` enciende el canal y el bot (Infisical `/compartidos`); cualquier otro valor lo apaga. |
| `TELEGRAM_BOT_TOKEN` | Token de ext08 (Infisical `/ms08`). Nunca se registra. |
| `MS01_URL` | Base de ms01 para completar la vinculación; la define el compose de inf04. Sin ella, el bot no arranca. |
| `NOTIFICACIONES_MODO` | `twilio` o `simulado`. Si no se define: `twilio` cuando hay credenciales, `simulado` si no. |
| `ENVIOS_PRUEBA_HABILITADOS` | `true` habilita `POST /interno/envios/prueba` y, en modo simulado, el buzón `GET /interno/envios/simulados`; cualquier otro valor responde 404. |
| `PORT` | Puerto HTTP (3000 por defecto). |
| `REDIS_CACHE_URL` | db04; llega en `ms08.datos.env` desde inf05 `feat/inf05/bases-datos/ms08-redis-cache`. Publica cada aviso en `usuario.{id}` para el toast (ms13 `/ws`). Sin ella no hay aviso en vivo. |
| `MONGO_URL` | db03 (`mdb_notificaciones`); llega en `ms08.datos.env` (inf05). Sin ella, historial y preferencias en memoria (solo desarrollo). |
| `RABBITMQ_URL_SOPORTE` | inf02, vhost `/soporte`; llega en `ms08.datos.env`. Sin ella no se consumen eventos. |
| `RABBITMQ_COLA`, `RABBITMQ_PREFETCH` | Cola (`ms08.eventos`) y mensajes sin confirmar a la vez (10). |
| `NOTIFICACIONES_ZONA` | Zona de las fechas en los avisos (`America/Bogota`). |
| `ALARMAS_TECNICAS_DESTINOS` | Equipo técnico para `AlarmaTecnica`: `correo:ops@accionesud.online,telegram:-100…`. Vacío = solo queda en el historial. |
| `CUOTA_SMS_MINUTO`, `CUOTA_WHATSAPP_MINUTO`, `CUOTA_CORREO_MINUTO`, `CUOTA_TELEGRAM_MINUTO` | Envíos por minuto y canal (10, 20, 60, 30); lo que pasa queda `omitido` por cuota. |
| `NOTIFICACIONES_INTENTOS`, `NOTIFICACIONES_ESPERA_MS` | Intentos por canal si el proveedor falla (3) y espera base, que se duplica (1000 ms). |
| `EVENTOS_INTENTOS` | Intentos de un evento antes de la DLQ cuando falla ms01 o db03 (3). |

### Calidad

```bash
make calidad   # tsc --noEmit + oxlint + ESLint (typescript-eslint) + Prettier + pruebas con cobertura >= 80 % + e2e + build
```

Lo mismo corre en `.github/workflows/calidad.yml` en cada PR hacia `main` (servidores de GitHub, Node 24), junto con la integración Postman en modo simulado.

### Pruebas de integración (Postman)

La colección `postman/ms08-notificaciones.postman_collection.json` prueba los envíos contra el servicio en ejecución:

```bash
make integracion   # compila, levanta ms08 simulado en el puerto 3108, corre la colección y lo detiene
```

Con `NOTIFICACIONES_MODO=twilio` los mensajes son reales: `destino` debe ser un número verificado en la cuenta Trial.

## Referencias

- Catálogo de arquitectura, sección 5.1 y sección 9.3.
- [contratos.md](contratos.md)

## Licencia

Software propietario. © 2026 Daniel Mateo Ballesteros Molina, Carlos Alberto Barriga Gamez, Laura Culma y Alejandro Nuñez. Todos los derechos reservados.

No se permite usar, copiar, modificar, distribuir ni desplegar este código sin autorización escrita de los titulares. El docente y los evaluadores de la Universidad Distrital pueden consultarlo y ejecutarlo para revisarlo y calificarlo. Las dependencias de terceros conservan sus propias licencias. Las condiciones completas están en [`LICENSE`](LICENSE).
