# 25-oct-2026 · Envío del código MFA y endpoint de prueba

Rama: `feat/ms08/notificaciones/envio-mfa-y-prueba` · Tarea S3-08 (HU-10 · RF-03 · CU-01).

## Decisiones

1. **Canales como adaptadores.** `CanalEnvio` es el puerto; `TwilioCanal` (SMS y WhatsApp con el mismo API de mensajes) y `SimuladoCanal` son los adaptadores. Se elige uno u otro al arrancar según `NOTIFICACIONES_MODO`. Correo (SendGrid, ext06) queda para cuando se necesite.
2. **Modo simulado.** Sin credenciales de Twilio el servicio arranca en modo simulado: responde igual pero `estado: "simulado"` y `proveedorId: "SIM-…"`. Permite correr Postman y el frontend sin gastar cuota ni tener números verificados.
3. **`POST /interno/envios/prueba`** es un endpoint nuevo (no estaba en `contratos.md`). Solo existe con `ENVIOS_PRUEBA_HABILITADOS=true`; si no, responde 404 para no anunciarse. Se agregó al contrato.
4. **Buzón simulado** (`GET /interno/envios/simulados`), al estilo de Mailhog: guarda en memoria los últimos 50 mensajes del modo simulado para que Postman lea el código MFA en la prueba de integración de ms01. Solo existe con `NOTIFICACIONES_MODO=simulado` y `ENVIOS_PRUEBA_HABILITADOS=true`; en modo Twilio responde 404, así que en producción nunca expone un código real.
5. **202 Accepted** en ambos endpoints: Twilio acepta el mensaje, la entrega se confirma después por webhook.
6. **Minimización de datos:** el código MFA no se escribe en logs ni vuelve en la respuesta; el teléfono se registra y se responde enmascarado (`+57******4567`). Hay una prueba unitaria que lo verifica.
7. **Errores:** remitente sin configurar → 503; Twilio rechaza → 502 con `codigoProveedor` (p. ej. 21608, número no verificado en cuenta Trial).
8. **Validación global** con `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) registrada como `APP_PIPE`, para que las pruebas e2e validen igual que producción.
9. **Segundo linter:** ESLint con `typescript-eslint` (reglas con tipos) junto a oxlint. `npm run lint` corre ambos; `npm run typecheck` es el chequeo de TypeScript.

## Correcciones

- `tsconfig.build.tsbuildinfo` está versionado y cambia en cada `npm run build`; debería ir al `.gitignore` (queda en el backlog, no se tocó en esta rama).
- `test/app.e2e-spec.ts` importaba `supertest/types`, que no resuelve con `moduleResolution: nodenext` (`tsc` fallaba desde el esqueleto). Se cambió a `supertest/types.js`.
- La máquina de desarrollo tiene Node 22 / npm 10; las dependencias se instalaron con `npx -y npm@11 install`, como pide el README.

## Hallazgos de la verificación con Infisical

- Las credenciales de Twilio (`/ms08` en Infisical) son válidas: cuenta **Trial activa**.
- La cuenta **no tiene número propio ni números verificados**. Sin `TWILIO_SMS_FROM` el SMS real responde 503; con número pero destino sin verificar, Twilio responde 21608 (→ 502). Queda en el backlog.

## Actualización (misma fecha)

- Linters y pruebas: `Makefile` (`make calidad`, `make integracion`) y `.github/workflows/calidad.yml` en los PR hacia `main` (runner de GitHub, Node 24).
- La cobertura ahora se mide sobre todo `src/` (antes solo contaba los archivos que cargaban las pruebas unitarias, por eso salía 100 %) con umbral de 80 % de líneas: queda en 82 %. Los módulos de Nest se ejercitan en e2e, que no suma a ese número.
- `make calidad` y `make integracion` pasaron (30 unitarias, 10 e2e, Postman 14/14).

## Verificación

- `npm run typecheck`, `npm run lint` (oxlint + ESLint), `npm run format:check`: sin errores.
- Vitest: 30 pruebas unitarias; cobertura 100 % de líneas y 92 % de ramas.
- e2e (supertest): 10 pruebas.
- Postman (newman) en modo simulado: 9 peticiones, 14 aserciones, 0 fallos.
- Integración con ms01 (colección de ms01): login real → ms08 simulado → código leído del buzón → JWT. 22/22 aserciones.
- Un primer intento de Postman falló porque el `+` del teléfono sin codificar en la query llega como espacio; las colecciones ahora lo codifican con `encodeURIComponent`.
