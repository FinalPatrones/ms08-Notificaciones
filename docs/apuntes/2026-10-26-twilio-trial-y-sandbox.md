# 26-oct-2026 · Twilio Trial: SMS con plantillas y WhatsApp sandbox

Rama: `feat/ms08/notificaciones/whatsapp-sandbox-y-calidad` (desde `main`).

## Hallazgos (prueba real al número del equipo, +573192075462)

- La cuenta es **Trial**, sin número propio ni números verificados por API. El único SMS entregado (8-oct) salió de +17372508034, que ya no está en la cuenta.
- **SMS:** Twilio rechaza con **572006** "Trial accounts can only use predefined SMS templates": en Trial el `body` debe ser una plantilla de Twilio (`sms_2fa`, `sms_order_confirmation`…), no texto propio. No sirve para nuestro código MFA hasta actualizar la cuenta.
- **WhatsApp sandbox (+14155238886):** rechaza con **21654** "ContentSid Required" fuera de la sesión: el texto libre solo se permite durante 24 h después de que el usuario escribe al sandbox (`join <palabra>` desde la consola de Twilio). Dentro de la sesión, el envío normal de ms08 funciona.

## Decisiones

- En producción: `NOTIFICACIONES_MODO=twilio`, `TWILIO_WHATSAPP_FROM=+14155238886`, `ENVIOS_PRUEBA_HABILITADOS=true` (Infisical `/ms08`) y ms01 con `MS01_MFA_CANAL=whatsapp`.
- `/interno/envios/prueba` queda habilitado en producción porque inf01 nunca publica `/interno/*`; se prueba con túnel SSH.
- Se corrigió el teléfono del entorno de Postman (+573192065462 → +573192075462).
- Se trasladaron a esta rama el `Makefile`, `calidad.yml`, el umbral de cobertura y la documentación que quedaron sin commit después del merge.

## Pendiente

- Actualizar la cuenta de Twilio (o comprar número) para SMS con texto propio; luego `TWILIO_SMS_FROM` y `MS01_MFA_CANAL=sms`.
- Antes de cada demo, abrir la sesión del sandbox desde el teléfono que recibirá el código.
