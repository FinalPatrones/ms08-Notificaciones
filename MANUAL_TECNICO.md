# Manual técnico — ms08: Notificaciones

## 1. Descripción general

**ms08** concentra la entrega de comunicaciones de **Acciones UD** por correo, SMS, WhatsApp y Telegram. Ofrece envío síncrono interno, incluido MFA, y un flujo basado en eventos que construye avisos, selecciona destinatarios y canales, registra resultados y mantiene el centro de notificaciones del usuario.

También proporciona catálogo de plantillas, consulta y reintento de envíos fallidos, diagnóstico de proveedores y vinculación de Telegram mediante ms01. El envío aceptado por un proveedor no acredita por sí mismo la lectura o entrega final al destinatario.

## 2. Tecnologías y arquitectura interna

| Tecnología | Uso |
|---|---|
| Node.js 24, TypeScript | Runtime y código de aplicación |
| NestJS 12, Express | API y composición de módulos |
| class-validator / class-transformer | Validación y transformación de DTO |
| MongoDB, driver 7 | Historial y réplicas de contacto/preferencias |
| amqplib | Consumo de eventos RabbitMQ |
| Redis | Publicación de avisos hacia tiempo real |
| Twilio | SMS y WhatsApp |
| Resend, Telegram Bot API | Correo y Telegram |
| Swagger NestJS, Vitest, ESLint, Oxlint, Prettier | Contratos y calidad |

Las dependencias y scripts están en [package.json](package.json); las versiones instaladas se fijan en [package-lock.json](package-lock.json).

| Ruta | Responsabilidad |
|---|---|
| [src/main.ts](src/main.ts), [src/app.module.ts](src/app.module.ts) | Arranque, puerto, hooks y módulos |
| [src/envios](src/envios) | Envío inmediato, validación, canales y buzón simulado |
| [src/notificaciones](src/notificaciones) | Consumidor, preferencias, plantillas, cuotas, almacenamiento y centro de avisos |
| [src/administracion](src/administracion) | Consulta de plantillas, fallos y proveedores |
| [src/telegram](src/telegram) | Bot y vinculación |
| [src/docs](src/docs) | Documentación OpenAPI |
| [test](test), [postman](postman) | Pruebas HTTP e integración |

Se aplica inyección de dependencias con interfaces de canal, directorio, almacenamiento y publicación. Los proveedores externos se adaptan a una interfaz común. El notificador separa evento, plantilla, destinatario y resultado de cada canal.

```mermaid
flowchart LR
    Q[RabbitMQ /soporte] --> N[Notificador]
    I[ms01 y servicios internos] --> E[Envíos inmediatos]
    N --> M[(MongoDB)]
    N --> D[ms01: contactos y Telegram]
    N --> E
    E --> P[Resend / Twilio / Telegram]
    N --> R[Redis usuario.ID]
    R --> W[ms13: navegador]
```

## 3. Configuración e instalación

| Variable | Predeterminado / función |
|---|---|
| `PORT` | `3000` |
| `NOTIFICACIONES_MODO` | `twilio` o `simulado`; sin valor, usa real solo si hay credenciales Twilio completas |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Obligatorios cuando se selecciona modo `twilio` |
| `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM` | Remitentes de cada canal |
| `RESEND_API_KEY`, `RESEND_FROM` | Configuración de correo real |
| `TELEGRAM_ACTIVO`, `TELEGRAM_BOT_TOKEN` | Activación solo con texto `true`; token del bot |
| `MS01_URL` | Base para directorio y completar vinculación; definir en despliegue |
| `ENVIOS_PRUEBA_HABILITADOS` | Solo `true` habilita pruebas y buzón simulado |
| `MONGO_URL` | Vacío: almacén en memoria para local/pruebas |
| `RABBITMQ_URL_SOPORTE` | Vacío: sin consumo AMQP |
| `REDIS_CACHE_URL` | Publicación de avisos de tiempo real |
| `RABBITMQ_COLA`, `RABBITMQ_PREFETCH` | `ms08.eventos`, `10` |
| `NOTIFICACIONES_ZONA` | `America/Bogota`; zona IANA validada |
| `ALARMAS_TECNICAS_DESTINOS` | Lista `canal:destino` separada por comas |
| `CUOTA_SMS_MINUTO`, `CUOTA_WHATSAPP_MINUTO` | `10`, `20` |
| `CUOTA_CORREO_MINUTO`, `CUOTA_TELEGRAM_MINUTO` | `60`, `30` |
| `NOTIFICACIONES_INTENTOS`, `NOTIFICACIONES_ESPERA_MS` | `3`, `1000`; reintentos de proveedor |
| `EVENTOS_INTENTOS` | `3`; intentos antes de rechazo definitivo |

Se requieren Node 24 y npm. El modo real utiliza credenciales de cada proveedor; no incluirlas en archivos versionados. La denominación `twilio` agrupa los adaptadores reales de los cuatro canales, incluido correo por Resend.

```powershell
npm ci
$env:NOTIFICACIONES_MODO = 'simulado'
$env:ENVIOS_PRUEBA_HABILITADOS = 'true'
$env:PORT = '3108'
npm run start:dev

# Ejecución compilada
npm run build
node dist/main.js
```

El puerto local de ejemplo es 3108; producción interna usa 3000. Configurar MongoDB, RabbitMQ y Redis para persistencia, consumo y tiempo real. La topología del bus y los permisos se suministran desde infraestructura.

```powershell
docker build -t acciones-ud/ms08:local .
docker run -d --name ms08 -p 127.0.0.1:8108:3000 --env-file <archivo-env-seguro> acciones-ud/ms08:local
```

[Dockerfile](Dockerfile) utiliza Node 24 slim, compila, elimina dependencias de desarrollo y ejecuta como usuario `node`. Las URL deben ser accesibles desde el contenedor; utilizar DNS de red Docker o `host.docker.internal` en Docker Desktop.

## 4. Funcionamiento y persistencia

**Envío inmediato.** El DTO verifica canal, destino y campos requeridos. El endpoint MFA construye el mensaje del código y devuelve identificador/resultado sin devolver código o destino completo. Este flujo no utiliza RabbitMQ. El buzón simulado permite a pruebas recuperar mensajes y códigos únicamente con modo y bandera de pruebas habilitados.

**Eventos.** El notificador resuelve una plantilla y destinatarios, obtiene preferencias/contactos de su réplica o ms01 y crea un aviso con identidad `eventId:destinatario`. Si ya existe, no reenvía por una reentrega ordinaria. El historial puede conservarse aunque el usuario haya desactivado canales externos; algunos avisos obligatorios, como restricciones, van siempre por correo.

Los avisos de mercado se dirigen según intereses. Anomalías y casos de fraude pueden notificar a cumplimiento, administración y junta según el contenido. El catálogo de plantillas se consulta desde API y se mantiene en código.

**Entrega.** Cada canal registra estado `enviado`, `simulado`, `fallido` u `omitido`, intentos y referencia de proveedor cuando existe. Cuotas agotadas o falta de destino pueden omitir un canal; los fallos externos tienen reintentos crecientes. El administrador reintenta solo canales fallidos. Las cuotas están gestionadas por el componente de cuota del proceso, no por una reserva distribuida común entre réplicas.

**Persistencia.** El almacén MongoDB conserva avisos, entregas, lectura, contactos y preferencias; la alternativa en memoria es efímera. El historial no es una cola transaccional de entrega: se crea antes de enviar y después se actualizan entregas. Una caída entre ambas operaciones requiere revisar el aviso; la deduplicación no proporciona exactamente una vez en el proveedor externo.

**Tiempo real.** Tras guardar el aviso y sus entregas se publica una vista sin campos internos al canal Redis `usuario.{id}` para ms13. Es una salida efímera adicional al historial persistido.

## 5. Comunicación e integraciones

| Método | Ruta | Función |
|---|---|---|
| POST | `/interno/envios` | Envío bajo demanda; correo exige asunto |
| POST | `/interno/envios/mfa` | Código de ms01; 202 si se acepta |
| POST | `/interno/envios/prueba` | Prueba habilitada expresamente |
| GET | `/interno/envios/simulados` | Últimos cincuenta mensajes simulados, filtrables |
| GET | `/notificaciones`, `/notificaciones/{id}` | Centro propio y detalle |
| POST | `/notificaciones/leidas`, `/notificaciones/{id}/leida` | Marcar todas o una |
| GET | `/admin/plantillas`, `/admin/plantillas/{codigo}` | Catálogo de plantillas |
| GET | `/admin/envios/fallidos` | Historial de fallos |
| POST | `/admin/envios/{id}/reintentar` | Reintento administrativo |
| GET | `/admin/envios/proveedores` | Diagnóstico sin enviar mensajes, caché de 60 s |

La documentación se configura desde [src/docs/openapi.ts](src/docs/openapi.ts) y los contratos escritos están en [contratos.md](contratos.md). La API pública se encamina mediante inf01; las rutas internas se limitan al backend.

El consumidor de `/soporte` procesa preferencias/registro, ejecuciones y estados de orden, saldo y rechazos de transferencia, cuenta rechazada, `AlertaDisparada`, restricciones, aperturas/cierres y cambios de horario, `AlarmaTecnica`, `AnomaliaDetectada`, `CasoFraudeActualizado` y `ComisionistaLiquidado`. Los tipos sin comportamiento reconocido se ignoran. La salida del componente son envíos externos y Redis de usuario; no publica un evento RabbitMQ propio desde ese notificador.

ms01 proporciona contactos, selección por rol, chat y cierre de vinculación Telegram. El bot recibe la interacción del usuario y completa el vínculo con ms01. Twilio, Resend y Telegram ejecutan el transporte externo.

## 6. Seguridad y tolerancia a fallos

La identidad pública se recibe por cabeceras confiables de inf01; el componente no verifica JWT por sí mismo. El centro comprueba UUID y propietario. Consultar plantillas/fallos admite ADMINISTRADOR u OFICIAL_CUMPLIMIENTO; reintentar y consultar proveedores exige ADMINISTRADOR.

Las rutas internas de envío dependen del aislamiento de red, sin autenticación de servicio añadida por sus controladores. Restringir acceso directo y deshabilitar pruebas en producción. El buzón simulado contiene contenido sensible de prueba, incluidos códigos. Las respuestas y logs operativos enmascaran destinos; las vistas de usuario excluyen datos internos de entregas.

La aceptación por proveedor produce 202; configuración ausente produce 503, rechazo de proveedor 502 y DTO inválido 400. Las funciones de usuario/administración añaden 401, 403 y 404. El consumo diferencia errores de evento y proveedor, reintenta según configuración y rechaza a la DLQ cuando corresponde. La persistencia y deduplicación evitan reenvío ordinario de avisos ya creados, sin prometer entrega externa exactamente una vez.

## 7. Pruebas, operación y mantenimiento

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:cov
npm run test:e2e
npm run build
npm run test:postman
```

[Makefile](Makefile) y las configuraciones Vitest agrupan los controles y cobertura. Las pruebas verifican proveedores, enmascaramiento, DTO, almacenamiento, notificador, consumo, plantillas, administración y Telegram. Ejecutar Postman en modo simulado con pruebas habilitadas y dependencias requeridas por la colección.

Supervisar consumidor, disponibilidad MongoDB, fallos/omisiones por canal, cuota y conectividad con ms01. Consultar proveedores sin enviar mensajes y revisar historial antes de reintentar para evitar duplicaciones externas. Los hooks de apagado detienen el bot y liberan recursos del proceso.

| Síntoma | Comprobación |
|---|---|
| Se inicia en simulado | Revisar modo y par completo de credenciales Twilio |
| Correo/SMS devuelve 503 | Revisar configuración específica del canal |
| WhatsApp rechaza | Revisar remitente y condiciones de conversación del proveedor |
| Aviso está en historial sin envío | Revisar preferencias, destino, cuota y resultado de entrega |
| No llegan eventos | Revisar URL, cola, bindings y DLQ |
| No aparece toast | Revisar Redis y ms13; contrastar historial persistido |
| Telegram no entrega | Revisar bandera, token y vínculo de usuario en ms01 |

Respaldar MongoDB y revisar retención de avisos/contactos. Mantener contratos y plantillas coherentes con productores y UI. Coordinar cambios de credenciales con cada proveedor sin incluirlas en logs, y verificar reintentos con modo simulado antes de operar sobre destinatarios reales.

Manual elaborado por inspección del código y configuración; no se ejecutaron instalaciones ni pruebas.
