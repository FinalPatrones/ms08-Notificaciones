# 2026-11-06 · Correo del código de verificación con la identidad de Acciones UD

El código (MFA del login, verificación del contacto y OTP de depósitos y retiros: todos pasan por
`POST /interno/envios/mfa`) llegaba como texto plano informal. Ahora, por correo:

- `src/envios/plantillas/correo-codigo.ts`: HTML de correo con tablas y estilos en línea (Gmail y
  Outlook ignoran `<style>` y flexbox), máx. 560 px, sin scripts ni formularios. Franja con el verde
  oscuro de la marca (`#081512`) y el logo (`https://accionesud.online/logo.png`, con texto
  alternativo si el cliente bloquea imágenes), cuerpo claro, el código en monoespaciado dentro de
  un recuadro con el verde de la marca (`#00d49a`), vigencia, aviso de seguridad y pie formal.
- Trato de "usted", como el resto de la aplicación tras el cambio a lenguaje formal.
- Versión en texto plano (`text`) para los clientes que no muestran HTML; SMS y WhatsApp usan el
  mismo texto formal corto.
- `CanalEnvio.enviar` acepta `html` opcional; Resend lo manda junto con `text`; el canal simulado
  lo guarda en el buzón. El texto sigue llevando el código, así que las pruebas que lo leen del
  buzón simulado no cambian.

Verificado: `make calidad` (62 pruebas, 24 e2e, cobertura 96 %, build) y capturas del HTML real
en 720 px y 380 px con Chromium.
