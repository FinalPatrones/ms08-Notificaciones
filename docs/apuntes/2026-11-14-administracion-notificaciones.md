# Administración de notificaciones e integraciones (14-nov)

## Hallazgo

La pestaña *Notificaciones* del administrador (UI-ADM-06) decía "en construcción". El
contrato de ms08 tenía `/admin/plantillas/{id}`, `/admin/envios/fallidos` y
`/admin/envios/{id}/reintentar` (e inf01 ya enruta `/api/admin/plantillas` y
`/api/admin/envios` a ms08), pero **no estaban implementados**: las plantillas existen y
funcionan, solo que viven en el código (`notificaciones/plantillas.ts`) y no había API.

## Qué se hizo

- `administracion/catalogo.ts`: cada aviso con nombre, descripción, eventos que lo generan,
  destinatarios y un ejemplo generado por la plantilla real con un evento ficticio.
- `GET /admin/plantillas` y `/admin/plantillas/{codigo}` (solo lectura; editar queda pendiente
  porque exigiría guardarlas en db03).
- `GET /admin/envios/fallidos` (consulta `entregas.estado = fallido`, con índice nuevo) y
  `POST /admin/envios/{id}/reintentar`: reenvía solo los canales fallidos con el contacto actual
  (o los destinos de alarmas si es del equipo técnico), suma los intentos y guarda las entregas.
- `GET /admin/envios/proveedores` (bajo `/admin/envios` para no tocar inf01): Resend
  (`GET /domains`; una llave solo de envío responde 401 `restricted_api_key`, que prueba que es
  válida), Twilio (`GET /Accounts/{sid}.json`, estado y tipo de cuenta) y Telegram (`getMe`).
  No envía mensajes, no devuelve credenciales y guarda el resultado 60 s.
- Autorización: `X-Usuario-Id` (401) y `X-Usuario-Roles` con `ADMINISTRADOR` (403), que pone inf01.

## Verificación

`make calidad`: 170 pruebas unitarias y 32 e2e, cobertura 89 %. Postman en modo simulado:
27 peticiones, 37 aserciones, 0 fallos (6 nuevas).
