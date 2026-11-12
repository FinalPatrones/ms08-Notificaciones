# Aviso de cuenta rechazada por Alpaca — 12 nov 2026

## Contexto

En producción había 3 usuarios con la cuenta rechazada en Alpaca que no lo sabían; solo se enteraban de forma indirecta, cuando se les revertía un depósito. Desde el 12-nov, ms05 publica `CuentaBrokerCreada` con `estado: REJECTED`, `motivo`, `campos` e `interno`, y ms01 permite corregir los datos en `PUT /usuarios/me/datos-broker`.

## Decisión

- **Canales:** sin cuenta el usuario no puede operar, así que el aviso va **siempre por correo** (como la bienvenida), más los canales que tenga para `SALDO_ACTUALIZADO`. No hay evento notificable propio en ms01; agregarlo implicaría cambiar el catálogo de E02.
- **Contenido según el tipo de rechazo:**
  - con `interno: false`, el aviso nombra los campos en palabras del usuario y enlaza a `/app/perfil/datos-broker`;
  - con `interno: true`, dice que el equipo lo revisa y no muestra el mensaje técnico de Alpaca.
- **Depósito rechazado por `CUENTA_RECHAZADA`:** ya no dice "escriba a soporte"; enlaza a la corrección.

## Verificación

`make calidad`: typecheck, oxlint, ESLint, Prettier, 159 pruebas unitarias y 28 e2e, y build. Cobertura de líneas del 91,3 %.
