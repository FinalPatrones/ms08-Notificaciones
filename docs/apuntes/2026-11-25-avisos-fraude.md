# 2026-11-25 · Avisos de anomalías y casos de fraude (S7-08, AUD-312)

## Qué se hizo

- **`AnomaliaDetectada`** (ms09): dos avisos.
  - Al **usuario**, `ACTIVIDAD_INUSUAL`: "detectamos actividad inusual", sin la regla ni las cifras (son información de cumplimiento). Va por correo; si la anomalía lo restringió, queda solo en el centro de notificaciones, porque el correo de `UsuarioRestringido` ya le explica la restricción.
  - Al **oficial de cumplimiento y al administrador**, `ANOMALIA_DETECTADA`: regla, explicación y si quedó restringido, con enlace a su pantalla.
- **`CasoFraudeActualizado`** (ms09): `CASO_FRAUDE` al oficial y al administrador en la apertura y en cada cambio de estado; a la **junta directiva** solo cuando el caso se confirma (usuario fraudulento). Quien hizo el cambio no se avisa a sí mismo. Del usuario solo se muestra la cédula (S7-06).
- **`UsuarioRestringido` con `origen: FRAUDE`**: el texto explica que la restricción no vence.
- `Directorio.personal(rol)` → `GET /interno/usuarios/contactos?rol=` de ms01. El contacto se guarda como réplica (como los demás).
- Catálogo de plantillas de la administración: tres plantillas nuevas, destinatarios `PERSONAL`.

## Decisiones

- **Correo siempre para el personal**, sin preferencias: los roles internos no configuran avisos y estos no se pueden apagar.
- **Un aviso por persona** aunque tenga dos roles: se recorre oficial → administrador → junta y se usa el enlace del primer rol.
- Sin personal con el rol, el evento se confirma igual (con una advertencia en el log): no tiene sentido mandarlo a la DLQ.

## Verificación

- `make calidad`: `tsc`, oxlint, ESLint, Prettier, 178 pruebas unitarias (nuevas: reparto por rol, sin repetir, exclusión del actor, junta solo al confirmar, restricción por fraude, cliente de ms01) y 32 e2e, build. Cobertura global 89,6 %, `notificador.ts` 98,6 %, `plantillas.ts` 100 % de líneas.
