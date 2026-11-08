# Avisos en tiempo real y enlaces a la acción

8-nov-2026 · rama `feat/ms08/notificaciones/tiempo-real-y-enlaces`

## Qué se hizo

- **`src/notificaciones/tiempo-real.ts`**: publicador sobre db04 (`redis` v5). Con cada aviso nuevo de un usuario, ms08 publica en `usuario.{id}` el mismo cuerpo que devuelve `GET /notificaciones` (sin `eventId` ni `destinatario`), dentro de `{ tipo: "notificacion", datos }`, y ms13 lo entrega por `/ws`.
  - Se publica después de los envíos, con las entregas ya hechas.
  - No se publican las alarmas del equipo técnico.
  - Una falla de Redis solo se registra.
- **Enlaces**: los avisos de órdenes llevan al detalle de la acción (`/app/acciones/{ticker}`, con el gráfico y la posición) en lugar de `/app/ordenes/{id}`, y la bienvenida lleva a `/app/perfil`.

## Por qué Redis y no RabbitMQ

El aviso en vivo no es un hecho de negocio: no hace falta outbox ni auditoría, y el historial ya está en db03. El catálogo reserva Redis para lo efímero. inf05 le da `REDIS_CACHE_URL` a ms08 en la rama `feat/inf05/bases-datos/ms08-redis-cache`.

## Cómo se verificó

- tsc, oxlint, ESLint y Prettier sin errores.
- 156 pruebas unitarias más 3 de MongoDB que se saltan sin `MONGO_URL_PRUEBAS`; cobertura de líneas 91 %.
- 28 pruebas e2e y build correcto.
- Pruebas nuevas en `tiempo-real.spec.ts`. En `notificador.spec.ts` se verifica que se publica con las entregas, que no se publica para el equipo y que no se vuelve a publicar un evento repetido.
- Prueba real: el publicador compilado de ms08 publicó en un Redis 7 y el aviso llegó por `/ws` de ms13 a un cliente WebSocket con el token en el subprotocolo (apunte de ms13 `2026-11-08-ws-avisos.md`).
