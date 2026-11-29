# 2026-11-28 · Aviso de pago de comisiones al comisionista (HU-66)

## Qué se hizo
`ComisionistaLiquidado` (ms06, versión 1) genera el aviso `LIQUIDACION_COMISIONES` para el comisionista (`usuarioId` del evento): total, periodo, número de comisiones, fecha de pago y referencia. Enlaza a `/asesor/liquidaciones` (pantalla «Mis liquidaciones» del frontend). Queda en el catálogo de plantillas de administración con un ejemplo ficticio.

## Decisiones
- **Siempre por correo**, como la restricción: es un aviso sobre su dinero y no hay evento notificable de ms01 que el comisionista pueda apagar. Usa `porCorreo`, que también lo deja en el centro de notificaciones y lo empuja en vivo por db04.
- **Sin notas del pago**: ms06 no las publica; pueden ser internas.
- **Idempotente** por `eventId`, como todos los avisos (una reentrega no envía dos veces).
- Sin cambios en inf05: ms08 ya consume `#` en `/soporte` y el Shovel copia todo `/critico`.

## Verificación
En `node:24-slim` (con el volumen montado con `:Z` por SELinux): `npm ci`, `tsc`, oxlint, ESLint, Prettier, 180 pruebas unitarias (2 nuevas; cobertura de líneas 89,8 %), 33 e2e y `nest build`.
