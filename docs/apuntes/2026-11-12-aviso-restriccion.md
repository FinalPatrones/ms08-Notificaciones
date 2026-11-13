# Aviso de restricción de operaciones — 12 nov 2026

## Contexto

AUD-226 (S5-16) dejó a ms09 publicando `UsuarioRestringido` (E28) y `RestriccionLevantada` (E29) en `/critico`; ms01 cambia el estado del usuario y ms04 frena las órdenes. Faltaba, según el comentario de la tarea, que el usuario restringido (inversionista o comisionista) **reciba un correo**. El Shovel `critico-a-soporte` ya copia los dos eventos a `/soporte` y la cola `ms08.eventos` enlaza `#`: no hubo que tocar inf05.

## Decisión

- **Qué evento se avisa.** E28 y E29 de ms09, porque traen `motivo`, `horas` y `venceEn`. El E03 `UsuarioEstadoCambiado` que ms01 publica después **no** se avisa cuando llega sin `actorId` (es la consecuencia de E28/E29: sería un correo doble). Sí se avisa el E03 **con** `actorId`, que es el cambio hecho por un administrador directo en ms01 (`PATCH /admin/usuarios/{id}/estado`) hacia `OPERACIONES_RESTRINGIDAS` o de ahí a `ACTIVO`.
- **Canal.** Siempre por correo, como la bienvenida y la cuenta rechazada: no existe un evento notificable para esto en las preferencias de E02 y el usuario no debe poder apagarlo. Queda además en el centro de notificaciones y sale por el socket (toast).
- **Contenido.**
  - `RESTRICCION`: desde cuándo, el motivo, la duración y el vencimiento (si los hay) y que al vencer la levanta un administrador (acta de la reunión 3); enlace a `/cuenta-restringida`.
  - `RESTRICCION_LEVANTADA`: que ya puede operar. El motivo del levantamiento es una nota interna y no se muestra.
  - Ambos avisan que una sesión abierta toma el estado nuevo al renovarse el token.
- **Duplicados.** La deduplicación existente por `{eventId}:{usuarioId}` cubre la reentrega de RabbitMQ.

## Limitación conocida

ms09 publica `RestriccionLevantada` aunque no tenga una restricción vigente; en ese caso el usuario recibe el correo de "ya puede volver a operar" sin haber estado restringido. El frontend solo ofrece levantar a usuarios en `OPERACIONES_RESTRINGIDAS`.

## Verificación

`make calidad`: typecheck, oxlint, ESLint, Prettier, 163 pruebas unitarias y 28 e2e, y build. Cobertura de líneas del 91,6 %.
