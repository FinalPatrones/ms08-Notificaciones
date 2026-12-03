# Contratos — ms08 Notificaciones

> **Estado: borrador.** Solo se enuncian los endpoints y eventos que debe tener el servicio. Los esquemas de petición y respuesta, los códigos de error y el versionado se definirán durante el desarrollo.

**Convenciones de rutas**

- Las rutas públicas se exponen como `/api/<ruta>` a través de inf01 (Nginx) y requieren el JWT emitido por ms01.
- `/interno/*` solo existe en la red `backend`; nunca se publica en inf01.
- `/webhooks/*` es pública, sin JWT, y se valida con la firma del proveedor.

## Endpoints REST

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/notificaciones?pagina=&tamano=&soloNoLeidas=` | JWT | Historial de notificaciones del usuario (centro de notificaciones). |
| GET | `/notificaciones/{id}` | JWT | Detalle y estado de entrega. |
| POST | `/notificaciones/{id}/leida` | JWT | Marca una como leída (204). |
| POST | `/notificaciones/leidas` | JWT | Marca todas como leídas (`{ marcadas }`). |
| POST | `/interno/envios/mfa` | Interno (solo ms01) | Envío inmediato del código MFA. |
| POST | `/interno/envios` | Interno | Envío bajo demanda por SMS, WhatsApp, correo o Telegram (reportes, administración). |
| POST | `/interno/envios/prueba` | Interno · solo con `ENVIOS_PRUEBA_HABILITADOS=true` | Envía un mensaje de prueba por un canal para verificar la integración. Apagado responde 404. |
| GET | `/interno/envios/simulados?destino=` | Interno · solo en modo simulado con `ENVIOS_PRUEBA_HABILITADOS=true` | Buzón en memoria (últimos 50) de lo que "envió" el modo simulado; las pruebas de integración leen aquí el código MFA. En cualquier otro caso responde 404. |
| GET | `/admin/plantillas` | JWT · administrador u oficial de cumplimiento (25-nov, UI-OFC-06) | **Implementado (14-nov):** catálogo de avisos con descripción, eventos que los generan, destinatarios (`PREFERENCIAS`, `CORREO`, `INTERESADOS`, `EQUIPO`) y un `ejemplo` (`titulo`, `texto`, `asunto`, `html`) con datos ficticios. Las plantillas viven en el código. |
| GET | `/admin/plantillas/{codigo}` | JWT · administrador u oficial de cumplimiento | **Implementado (14-nov):** una plantilla; 404 si no existe. La edición (PUT) no se implementa. |
| GET | `/admin/envios/fallidos?pagina=&tamano=` | JWT · administrador u oficial de cumplimiento | **Implementado (14-nov):** avisos con alguna entrega `fallido`, `{ items, total, pagina, tamano }` (`tamano` 1–50). |
| POST | `/admin/envios/{id}/reintentar` | JWT · administrador | **Implementado (14-nov):** reenvía solo los canales `fallido` con el contacto actual; 200 con el aviso y sus entregas, 404 si no existe. |
| GET | `/admin/envios/proveedores` | JWT · administrador | **Implementado (14-nov):** estado de Resend (`/domains`), Twilio (cuenta) y Telegram (`getMe`): `OPERATIVO`, `CAIDO`, `NO_CONFIGURADO`, `SIMULADO` o `APAGADO`, con latencia y detalle sin credenciales; se guarda 60 s. |
| POST | `/webhooks/twilio/estado` | Webhook (firma Twilio) | Callback de estado de entrega. |

### Esquemas implementados (25-oct-2026)

Canales: `sms` y `whatsapp` (Twilio, ext05) con `destino` en E.164; `correo` (Resend, ext06) con `destino` como correo electrónico; `telegram` (ext08) con `destino` como `chat_id` (lo entrega ms01 en `GET /interno/usuarios/{id}/telegram`). El `destino` se valida según el `canal` del mismo cuerpo.

**`POST /interno/envios`** — envío bajo demanda (27-oct-2026).

```json
{ "canal": "correo", "destino": "inversionista@ejemplo.com", "asunto": "Tu reporte mensual", "mensaje": "Hola, tu reporte está listo." }
```

```json
{ "canal": "whatsapp", "destino": "+573001234567", "mensaje": "Acciones UD: tu orden fue ejecutada." }
```

- `mensaje`: 1–1600 caracteres (máximo de Twilio por mensaje). `asunto`: 1–200 caracteres, obligatorio en `correo`; SMS y WhatsApp no lo usan.
- **Desde el 02-dic el correo va con la plantilla HTML de los avisos** (la misma del correo de una orden ejecutada: franja con el logo, tarjeta clara, título, párrafos, botón y pie); el `mensaje` queda como alternativa en texto. Cada bloque del `mensaje` separado por una línea en blanco es un párrafo y los saltos simples se conservan. Opcionales: `titulo` (1–120, encabezado del correo; si falta, el `asunto`) y `enlace` (ruta del frontend que empieza por `/`, para el botón "Ver en Acciones UD"). Lo usa ms10 para el reporte mensual (HU-57).

**`POST /interno/envios/mfa`** — solo ms01.

```json
{ "destino": "+573001234567", "codigo": "123456", "canal": "sms" }
```

- `destino`: teléfono E.164 (o correo si `canal` es `correo`). `codigo`: 6 dígitos. `canal`: `sms` (por defecto), `whatsapp` o `correo` (asunto "Acciones UD: código de verificación").

**`POST /interno/envios/prueba`**

```json
{ "destino": "+573001234567", "canal": "whatsapp", "mensaje": "opcional, 1–300 caracteres" }
```

**Respuesta de los tres (202 Accepted)**

```json
{
  "id": "uuid del envío",
  "tipo": "demanda | mfa | prueba",
  "canal": "sms | whatsapp | correo | telegram",
  "destino": "+57******4567 | in***@ejemplo.com",
  "estado": "aceptado | simulado",
  "proveedorId": "SID de Twilio, id de Resend, o SIM-<uuid> en modo simulado"
}
```

**`GET /interno/envios/simulados`** (200): lista del más reciente al más antiguo de `{ proveedorId, canal, destino, texto, asunto?, enviadoEn }`; `destino` acepta teléfono o correo. El `destino` va completo y codificado en la URL (`%2B57…`), porque un `+` sin codificar llega como espacio.

`aceptado` significa que el proveedor (Twilio o Resend) recibió el mensaje; la entrega se confirmará por `/webhooks/twilio/estado` (pendiente). La respuesta nunca incluye el código MFA ni el teléfono completo.

| Código | Cuándo |
|---|---|
| 400 | Cuerpo inválido o con campos fuera del contrato (destino que no corresponde al canal, correo sin asunto). |
| 404 | `/prueba` con `ENVIOS_PRUEBA_HABILITADOS` distinto de `true`. |
| 502 | El proveedor rechazó el envío; el cuerpo trae `codigoProveedor` (numérico en Twilio, p. ej. 21654; nombre en Resend, p. ej. `validation_error`). |
| 503 | Al canal le falta configuración (`TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM`, `RESEND_API_KEY`, `RESEND_FROM` o `TELEGRAM_BOT_TOKEN` con `TELEGRAM_ACTIVO=true`). |

### Centro de notificaciones (8-nov-2026)

El usuario sale de `X-Usuario-Id`, que pone inf01 después de validar el JWT (sin ella, 401). Un aviso de otro usuario responde 404.

**`GET /notificaciones`** (200): `pagina` ≥ 1 (1), `tamano` 1–50 (20), `soloNoLeidas` (false).

```json
{
  "items": [{
    "id": "6f1c9a2e-…:0b6e2f7c-…",
    "codigo": "ORDEN_EJECUTADA",
    "titulo": "Orden ejecutada: AAPL",
    "texto": "Acciones UD: Su orden de compra de 10 AAPL se ejecutó a US$ 228,41 por acción (US$ 2.284,10) el 9 de nov de 2026, 9:31 a. m. COT.",
    "enlace": "/app/ordenes/c3a1…",
    "entregas": [{ "canal": "correo", "estado": "enviado", "proveedorId": "re_…", "intentos": 1, "en": "2026-11-09T14:31:03Z" }],
    "leida": false,
    "creadaEn": "2026-11-09T14:31:02Z"
  }],
  "total": 42, "noLeidas": 3, "pagina": 1, "tamano": 20
}
```

- `codigo`: `ORDEN_EJECUTADA`, `ORDEN_RECHAZADA`, `ORDEN_CANCELADA`, `ORDEN_ESTADO`, `SALDO_ACTUALIZADO`, `MERCADO_APERTURA`, `MERCADO_CIERRE`, `HORARIO_MERCADO`, `ALERTA_PRECIO`, `BIENVENIDA`.
- `entregas[].estado`: `enviado` (el proveedor lo aceptó), `simulado`, `fallido` (tras los reintentos) u `omitido` (no se intentó); `detalle`: `sin_correo`, `sin_telefono`, `sin_vinculo` (Telegram), `cuota`, `canal_no_configurado`, `canal_no_disponible`, `proveedor[:código]`.
- `entregas: []` = solo centro de notificaciones (el usuario apagó el evento, o es un estado sin evento notificable).

## Eventos consumidos (RabbitMQ, vhost `/soporte`)

Cola `ms08.eventos` (enlace `#`, la crea inf05) con confirmación manual. Cuerpo que no es un evento o con datos inválidos → `ms08.eventos.dlq` sin reintentos; si falla ms01 o db03 → 3 intentos con espera creciente y luego la DLQ. Un aviso se identifica con `{eventId}:{destinatario}`: un evento repetido no se reenvía.

**Qué hace ms08 con cada evento (8-nov-2026)**

| Evento | Destinatario | Evento notificable (preferencias de ms01) | Nota |
|---|---|---|---|
| `UsuarioRegistrado` | el usuario | — (siempre por correo) | Guarda nombre, correo y teléfono; envía la bienvenida. |
| `PreferenciasActualizadas` | — | — | Réplica de la foto completa; uno con `ocurridoEn` más viejo que el guardado se ignora. |
| `OrdenEjecutada`, `OrdenEjecucionParcial` | el usuario | `ORDEN_EJECUTADA` | Cantidad, precio y total exacto. |
| `OrdenRechazada` | el usuario | `ORDEN_RECHAZADA` | `origen: ENVIO` → "no pudimos enviar". |
| `OrdenCancelada` | el usuario | `ORDEN_CANCELADA` | `motivo` `EXPIRADA` o `VENCIMIENTO` → "orden vencida". |
| `OrdenEstadoCambiado` | el usuario | — (solo centro de notificaciones) | Solo `ENVIADA`, `EN_REVISION` y `DETENIDA`; los demás estados llegan por su evento propio. |
| `SaldoActualizado` | el usuario | `SALDO_ACTUALIZADO` | Solo `DEPOSITO` y `RETIRO` (compras y ventas ya llegan como orden ejecutada). |
| `AlertaDisparada` | el usuario | `ALERTA_PRECIO` | |
| `TransferenciaRechazada` (E33, 9-nov) | el usuario | `SALDO_ACTUALIZADO` | Depósito o retiro que Alpaca rechazó y ms06 revirtió, con el motivo en palabras del usuario. El `SaldoActualizado` del reverso no se avisa aparte. |
| `UsuarioRestringido` (E28, ms09, 12-nov) | el usuario | siempre `EMAIL` | Restricción de operaciones: desde cuándo, `motivo` y, si trae `venceEn`, hasta cuándo (al vencer la levanta un administrador). Con `origen: FRAUDE` (S7-08) explica que no vence porque se confirmó un caso de fraude. Enlaza a `/cuenta-restringida`. Código del aviso: `RESTRICCION`. |
| `RestriccionLevantada` (E29, ms09, 12-nov) | el usuario | siempre `EMAIL` | Ya puede volver a operar. El `motivo` del levantamiento es una nota interna y no se muestra. Código: `RESTRICCION_LEVANTADA`. |
| `UsuarioEstadoCambiado` (E03, ms01) | el usuario | siempre `EMAIL` | Solo con `actorId` (un administrador lo cambió directo en ms01) y hacia `OPERACIONES_RESTRINGIDAS` o de ahí a `ACTIVO`: mismos avisos que E28/E29. Sin `actorId` es la consecuencia de un E28/E29 ya avisado y se ignora. |
| `CuentaBrokerCreada` con `estado: REJECTED` (E15, 12-nov) | el usuario | siempre `EMAIL` + los de `SALDO_ACTUALIZADO` | Alpaca no abrió la cuenta. Con `interno: false` nombra los `campos` a corregir y enlaza a `/app/perfil/datos-broker`; con `interno: true` dice que el equipo lo revisa. Los demás estados de E15 no se avisan. Código del aviso: `CUENTA_BROKER`. |
| `MercadoAbierto`, `MercadoCerrado` | interesados en el mercado (`interesesMercado` de E02) | `MERCADO_APERTURA`, `MERCADO_CIERRE` | Solo quien tiene al menos un canal para el evento. |
| `HorarioMercadoCambiado` | interesados en el mercado | unión de `MERCADO_APERTURA` y `MERCADO_CIERRE` | El tipo de día especial se lee de `tipoHorario` (ver la nota de E06 en `contratos-eventos.md`). |
| `AlarmaTecnica` | equipo técnico (`ALARMAS_TECNICAS_DESTINOS`) | — | |
| `AnomaliaDetectada` (ms09, S7-08) | el usuario · oficial de cumplimiento y administrador | usuario: siempre `EMAIL` (solo centro si `restringido: true`, porque ya le llega E28) · personal: `EMAIL` | Usuario: aviso de seguridad sin el detalle de la regla (`ACTIVIDAD_INUSUAL`). Personal: regla y explicación (`ANOMALIA_DETECTADA`), enlace `/cumplimiento/alertas` o `/admin/casos-fraude`. El personal se pide a ms01 (`GET /interno/usuarios/contactos?rol=`). |
| `CasoFraudeActualizado` (ms09, S7-08) | oficial y administrador; la junta directiva solo si `fraudulento: true` | `EMAIL` | Solo `accion` `APERTURA` y `CAMBIO_ESTADO` (las notas y las anomalías vinculadas no avisan). No se avisa a quien hizo el cambio (`actorId`). Del usuario solo la cédula. Enlace `/{cumplimiento|admin|junta}/casos-fraude/{casoId}`. Código `CASO_FRAUDE`. |
| `ComisionistaLiquidado` (ms06, 28-nov · HU-66) | el comisionista (`usuarioId`) | siempre `EMAIL` | Un administrador registró el pago de sus comisiones: total, periodo (`periodoDesde`–`periodoHasta`), número de comisiones, fecha de pago y referencia. Las notas del pago no viajan. Enlace `/asesor/liquidaciones`. Código `LIQUIDACION_COMISIONES`. |
| los demás (`OrdenLista`, `OrdenCreada`…) | — | — | Se confirman sin hacer nada. |

Sin `PreferenciasActualizadas` de un usuario rigen las predeterminadas de ms01: todo por `EMAIL`. Los eventos de su dinero y sus órdenes quedan en el centro de notificaciones aunque haya apagado todos los canales. Los canales `EMAIL`, `SMS`, `WHATSAPP` y `TELEGRAM` se envían por `correo` (Resend), `sms` y `whatsapp` (Twilio) y `telegram`. El correo y el teléfono salen de `UsuarioRegistrado` o, si no están, de `GET /interno/usuarios/{id}/contacto` de ms01; el chat de Telegram, de `GET /interno/usuarios/{id}/telegram`.

**Tabla de eventos enlazados**

| Evento | Publicador |
|---|---|
| `UsuarioRegistrado`, `PreferenciasActualizadas` | ms01 |
| `MercadoAbierto`, `MercadoCerrado`, `HorarioMercadoCambiado` | ms02 |
| `FluctuacionSignificativa` | ms03 |
| `OrdenEstadoCambiado`, `OrdenCancelada` | ms04 |
| `OrdenEjecutada`, `OrdenEjecucionParcial`, `OrdenRechazada`, `CuentaBrokerCreada` | ms05 |
| `SaldoActualizado`, `PortafolioActualizado` | ms06 |
| `AlertaDisparada` | ms07 |
| `AnomaliaDetectada`, `UsuarioRestringido`, `RestriccionLevantada` | ms09 |
| `SuscripcionActivada`, `SuscripcionCancelada`, `PagoFallido` | ms11 |
| `AsociacionCreada`, `PropuestaCreada`, `PropuestaAprobada` | ms12 |
| `AlarmaTecnica` | ms14 |

## Eventos publicados

Ninguno en RabbitMQ.

## Tiempo real (Redis Pub/Sub, db04)

Con cada aviso nuevo de un usuario (no los del equipo técnico), ms08 publica en `usuario.{id}`:

```json
{ "tipo": "notificacion", "datos": { "id": "…", "codigo": "ORDEN_EJECUTADA", "titulo": "Orden ejecutada: AAPL", "texto": "…", "enlace": "/app/acciones/AAPL", "entregas": [ … ], "leida": false, "creadaEn": "…" } }
```

ms13 lo reenvía por `/ws` y el frontend muestra el toast. Es efímero: si el usuario no está conectado se pierde, pero el aviso sigue en `GET /notificaciones`. Si Redis falla, el aviso se guarda y se envía igual (solo se registra la falla). Sin `REDIS_CACHE_URL` no se publica.

**Enlaces (8-nov):**
- `ORDEN_*` y `ALERTA_PRECIO` → `/app/acciones/{ticker}`, el detalle con el gráfico (antes `/app/ordenes/{id}`).
- `SALDO_ACTUALIZADO` → `/app/fondos`.
- `MERCADO_*` y `HORARIO_MERCADO` → `/app/mercados`.
- `BIENVENIDA` → `/app/perfil`.

## Integraciones externas

| ID | API | Uso |
|---|---|---|
| ext05 | Twilio | SMS, WhatsApp y callbacks de estado de entrega. |
| ext08 | Telegram Bot API | Envío (`sendMessage`) y lectura del bot por long polling (`getUpdates`). Sin webhook. |
| ext06 | Resend | Correo transaccional (resúmenes, confirmaciones, reportes) desde `no-reply@accionesud.online`. Reemplaza a SendGrid desde el 27-oct. |
