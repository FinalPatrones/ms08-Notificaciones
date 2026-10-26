# Contratos — ms08 Notificaciones

> **Estado: borrador.** Solo se enuncian los endpoints y eventos que debe tener el servicio. Los esquemas de petición y respuesta, los códigos de error y el versionado se definirán durante el desarrollo.

**Convenciones de rutas**

- Las rutas públicas se exponen como `/api/<ruta>` a través de inf01 (Nginx) y requieren el JWT emitido por ms01.
- `/interno/*` solo existe en la red `backend`; nunca se publica en inf01.
- `/webhooks/*` es pública, sin JWT, y se valida con la firma del proveedor.

## Endpoints REST

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/notificaciones` | JWT | Historial de notificaciones del usuario. |
| GET | `/notificaciones/{id}` | JWT | Detalle y estado de entrega. |
| POST | `/interno/envios/mfa` | Interno (solo ms01) | Envío inmediato del código MFA. |
| POST | `/interno/envios` | Interno | Envío bajo demanda (reportes, administración). |
| POST | `/interno/envios/prueba` | Interno · solo con `ENVIOS_PRUEBA_HABILITADOS=true` | Envía un mensaje de prueba por un canal para verificar la integración. Apagado responde 404. |
| GET | `/interno/envios/simulados?destino=` | Interno · solo en modo simulado con `ENVIOS_PRUEBA_HABILITADOS=true` | Buzón en memoria (últimos 50) de lo que "envió" el modo simulado; las pruebas de integración leen aquí el código MFA. En cualquier otro caso responde 404. |
| GET, PUT | `/admin/plantillas/{id}` | JWT · administrador | Consulta o edita una plantilla. |
| GET | `/admin/envios/fallidos` | JWT · administrador | Envíos fallidos o en la DLQ. |
| POST | `/admin/envios/{id}/reintentar` | JWT · administrador | Reintenta un envío. |
| POST | `/webhooks/twilio/estado` | Webhook (firma Twilio) | Callback de estado de entrega. |

### Esquemas implementados (25-oct-2026)

**`POST /interno/envios/mfa`** — solo ms01.

```json
{ "destino": "+573001234567", "codigo": "123456", "canal": "sms" }
```

- `destino`: teléfono E.164. `codigo`: 6 dígitos. `canal`: `sms` (por defecto) o `whatsapp`.

**`POST /interno/envios/prueba`**

```json
{ "destino": "+573001234567", "canal": "whatsapp", "mensaje": "opcional, 1–300 caracteres" }
```

**Respuesta de ambos (202 Accepted)**

```json
{
  "id": "uuid del envío",
  "tipo": "mfa | prueba",
  "canal": "sms | whatsapp",
  "destino": "+57******4567",
  "estado": "aceptado | simulado",
  "proveedorId": "SID de Twilio, o SIM-<uuid> en modo simulado"
}
```

**`GET /interno/envios/simulados`** (200): lista del más reciente al más antiguo de `{ proveedorId, canal, destino, texto, enviadoEn }`. El `destino` va completo y codificado en la URL (`%2B57…`), porque un `+` sin codificar llega como espacio.

`aceptado` significa que Twilio recibió el mensaje; la entrega se confirmará por `/webhooks/twilio/estado` (pendiente). La respuesta nunca incluye el código MFA ni el teléfono completo.

| Código | Cuándo |
|---|---|
| 400 | Cuerpo inválido o con campos fuera del contrato. |
| 404 | `/prueba` con `ENVIOS_PRUEBA_HABILITADOS` distinto de `true`. |
| 502 | Twilio rechazó el envío; el cuerpo trae `codigoProveedor`. |
| 503 | El canal no tiene remitente configurado (`TWILIO_SMS_FROM` o `TWILIO_WHATSAPP_FROM`). |

## Eventos consumidos (RabbitMQ, vhost `/soporte`)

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

Ninguno.

## Integraciones externas

| ID | API | Uso |
|---|---|---|
| ext05 | Twilio | SMS, WhatsApp y callbacks de estado de entrega. |
| ext06 | SendGrid | Correo transaccional (resúmenes, confirmaciones, reportes). |
