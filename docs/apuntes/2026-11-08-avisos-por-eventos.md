# Avisos por eventos y centro de notificaciones (S5-02 · S6-03b)

8-nov-2026 · AUD-157, AUD-206 (épica AUD-95 EP-08) · rama `feat/ms08/notificaciones/eventos-canal-preferido`

## Qué se hizo

- **Consumidor de `ms08.eventos`** (`src/notificaciones/consumidor.ts`, `amqplib`). La cola, su DLQ y el enlace `#` en `/soporte` ya los creaba inf05 (`inf02_consumidores.soporte.ms08`). ms08 solo hace `checkQueue`. Usa confirmación manual y `prefetch` 10, y se reconecta cada 5 s si inf02 se cae.
- **Réplicas en db03** (`mdb_notificaciones`, driver oficial `mongodb`):
  - `preferencias`: foto de E02, con índice por `interesesMercado`.
  - `contactos`: datos de E01, o de ms01 si faltan.
  - `notificaciones`: historial con el estado de entrega por canal.
  - Sin `MONGO_URL` se usa un almacén en memoria.
- **Núcleo** (`notificador.ts`): decide quién recibe cada evento, por qué canales y con qué plantilla, y luego guarda y envía. La tabla completa está en `contratos.md`.
- **Plantillas** (`plantillas.ts`): un texto corto para SMS, WhatsApp y Telegram, el título del centro de notificaciones y el correo HTML, que reutiliza el marco del correo del código.
  - Dinero en formato colombiano (`US$ 2.284,10`).
  - Totales calculados con enteros escalados (`BigInt`), nunca con float.
  - Fechas en `America/Bogota` con su abreviatura (`9:31 a. m. COT`).
  - Días de mercado sin desfase de zona.
- **Centro de notificaciones:** `GET /notificaciones` (paginado, `soloNoLeidas`), `GET /notificaciones/{id}`, `POST /notificaciones/{id}/leida` y `POST /notificaciones/leidas`. El usuario sale de `X-Usuario-Id` (inf01).
- **AUD-206:** `AlertaDisparada` llega al usuario, `HorarioMercadoCambiado` a los interesados en el mercado y `AlarmaTecnica` al equipo técnico configurado.

## Decisiones

1. **Deduplicación por aviso, no por evento.** El aviso se crea con `_id = {eventId}:{destinatario}` antes de enviar. Si el evento llega dos veces, el `insert` choca y no se reenvía, que es lo que pide el criterio "un reintento no envía dos SMS".
   - Costo: si ms08 se cae entre crear el aviso y enviarlo, ese aviso se pierde. Es al menos una vez por evento y a lo sumo una vez por canal.
   - El correo y el teléfono se resuelven **antes** de crear el aviso. Si ms01 no responde, el evento entero se reintenta y no queda un aviso vacío.
2. **Reintentos en dos niveles.**
   - Una falla del proveedor (Twilio, Resend, Telegram) se reintenta 3 veces con espera de 1 s y 2 s, y queda `fallido` en el historial sin frenar la cola.
   - Una falla de infraestructura (ms01, db03) reintenta el evento 3 veces y luego lo manda a la DLQ.
   - Un evento mal formado va directo a la DLQ.
3. **Cuotas por canal** (ventana de un minuto: SMS 10, WhatsApp 20, correo 60, Telegram 30). `HorarioMercadoCambiado` puede ir a muchos usuarios a la vez; lo que pasa del tope queda `omitido` por cuota y se ve en el centro de notificaciones.
4. **Predeterminadas.** Mientras un usuario no publique E02, todo va por `EMAIL`, como dice el contrato de ms01. Ese usuario no aparece entre los interesados de un mercado, porque sus intereses llegan en E02.
5. **Centro de notificaciones.** Los eventos de su dinero, sus órdenes y sus alertas quedan en el historial aunque haya apagado todos los canales. Los de mercado solo quedan si eligió al menos un canal, para no llenar la bandeja con aperturas y cierres que no pidió.
6. **`SaldoActualizado`** solo avisa depósitos y retiros. `COMPRA` y `VENTA` ya llegan como orden ejecutada, y las reservas y liberaciones serían ruido.
7. **`OrdenEstadoCambiado`** solo alimenta el centro de notificaciones con `ENVIADA`, `EN_REVISION` y `DETENIDA`. Los demás estados tienen evento propio (E11, E12, E14) y se avisarían dos veces.
8. **`HorarioMercadoCambiado`** no tiene evento notificable en ms01. Va a quien tiene el mercado en sus intereses y algún canal para `MERCADO_APERTURA` o `MERCADO_CIERRE`, por la unión de esos canales.

## Hallazgos

- **Contrato E06 con un campo `tipo` que choca con el sobre.** `contratos-eventos.md` define en `HorarioMercadoCambiado` un campo `tipo` (MEDIA_JORNADA, REGULAR…), pero `tipo` es el nombre del evento en el sobre plano. Al probar con RabbitMQ, un mensaje con ese campo llegó con `tipo: "MEDIA_JORNADA"` y ms08 lo ignoró.
  - Se propuso renombrarlo a **`tipoHorario`** y se anotó en `ProyectoFinal/docs/arquitectura/contratos-eventos.md`.
  - ms02 todavía no publica E06, así que no hay nada que migrar.
- **ms01 no tenía cómo darle el contacto a ms08.** `UsuarioRegistrado` solo llega una vez, y los usuarios anteriores a este consumidor no estaban en la réplica. Se agregó `GET /interno/usuarios/{id}/contacto` en ms01 (rama `feat/ms01/notificaciones/contacto-interno`). `datos-broker` no se reutilizó porque trae documento y declaraciones que ms08 no necesita.

## Cómo se verificó

- `make calidad`:
  - `tsc` y Prettier sin errores; oxlint y ESLint con 0 avisos.
  - 156 pruebas unitarias. Cobertura de líneas: 95,3 % con MongoDB (`MONGO_URL_PRUEBAS`) y 90,7 % sin él.
  - 28 e2e (el centro de notificaciones con almacén en memoria) y build correcto.
- **Integración real en contenedores:**
  - Montaje: `mongo:7.0`, `rabbitmq:4-management-alpine` con la topología de inf05 (vhost `/soporte`, `acciones.eventos`, `ms08.eventos` con DLX hacia `ms08.eventos.dlq`) y ms08 compilado en modo simulado.
  - Eventos publicados en el exchange:
    - `UsuarioRegistrado`: bienvenida por correo.
    - `PreferenciasActualizadas`: réplica actualizada.
    - `OrdenEjecutada` dos veces con el mismo `eventId`: se envió una sola vez por correo y WhatsApp.
    - `AlertaDisparada`: SMS.
    - `HorarioMercadoCambiado`: correo a la interesada en NYSE.
    - `AlarmaTecnica`: correo al equipo.
    - `OrdenLista`: confirmado e ignorado.
    - Un usuario sin contacto ni `MS01_URL`: 3 intentos y DLQ.
    - Un cuerpo que no es JSON: DLQ directo.
  - `GET /notificaciones` devolvió los avisos con su entrega; sin cabecera respondió 401.
- **Postman:** `make integracion` con 21 peticiones y 31 aserciones, 0 fallas. Se agregaron 5 peticiones del centro de notificaciones y las rutas nuevas en la verificación de OpenAPI.

## Pendiente

- ms01: merge de `GET /interno/usuarios/{id}/contacto` antes de desplegar ms08. Sin él, un usuario sin `UsuarioRegistrado` en la réplica manda sus eventos a la DLQ.
- `ALARMAS_TECNICAS_DESTINOS` en Infisical (`/ms08`), por ejemplo el correo del equipo.
- `RESUMEN_DIARIO` (evento notificable de ms01) no tiene productor todavía.
- Webhook de entrega de Twilio y Resend: hoy `enviado` significa "aceptado por el proveedor".
- ms08 aún no distingue la "orden vencida" por un evento propio; usa `OrdenCancelada` con `motivo` `EXPIRADA` o `VENCIMIENTO` (backlog global).
