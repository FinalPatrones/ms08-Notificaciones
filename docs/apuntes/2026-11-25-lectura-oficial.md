# 25-nov · El oficial de cumplimiento consulta las notificaciones (UI-OFC-06)

**Contexto.** El inventario de pantallas define UI-OFC-06 como la misma vista que UI-ADM-06, pero de
solo lectura (HU-43: "como administrador u oficial, quiero ver las de todos"). En el frontend era un
marcador que remitía a `docs/frontend/inventario-pantallas.md`.

**Decisión.** Se separa la regla de rol del controlador `admin`:

- `exigirLectura`: ADMINISTRADOR u OFICIAL_CUMPLIMIENTO. Aplica a `GET /admin/plantillas`,
  `GET /admin/plantillas/{codigo}` y `GET /admin/envios/fallidos`.
- `exigirAdministrador`: solo ADMINISTRADOR. Aplica a `POST /admin/envios/{id}/reintentar`, que
  reenvía mensajes, y a `GET /admin/envios/proveedores`, que es la salud de las integraciones y
  le corresponde a UI-ADM-08.

inf01 ya enruta `/api/admin/plantillas` y `/api/admin/envios` a ms08 con `auth_request`, así que no
hay cambios en inf04.

**Hallazgo.** El `package-lock.json` de `main` está desfasado: `npm ci` falla por
"Missing: typescript@5.9.3 from lock file". Para probar se instaló con `npm install` y después se
restauró el lock. Queda en el backlog.

**Verificación.**
- `make calidad`: typecheck, oxlint y ESLint, Prettier, 170 pruebas unitarias y 33 e2e (incluye
  "el oficial de cumplimiento solo consulta"), cobertura 88,7 % y build.
- `make integracion`: 31 peticiones y 41 aserciones, 0 fallos. Incluye 4 peticiones nuevas con el
  rol OFICIAL_CUMPLIMIENTO: 200, 200, 403 y 403.
