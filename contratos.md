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
| GET, PUT | `/admin/plantillas/{id}` | JWT · administrador | Consulta o edita una plantilla. |
| GET | `/admin/envios/fallidos` | JWT · administrador | Envíos fallidos o en la DLQ. |
| POST | `/admin/envios/{id}/reintentar` | JWT · administrador | Reintenta un envío. |
| POST | `/webhooks/twilio/estado` | Webhook (firma Twilio) | Callback de estado de entrega. |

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
