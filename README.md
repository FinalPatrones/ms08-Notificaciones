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
| Estado | Envío de código MFA y endpoint de prueba (SMS/WhatsApp por Twilio o simulado); sin consumo de eventos todavía |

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
