# 2026-11-05 · Canal de Telegram (ext08)

- **Canal:** `canales/telegram.canal.ts`, API REST con `fetch`, como Resend. `destino` es el `chat_id`.
- **Bot:** `telegram/bot-telegram.ts` lee por long polling y atiende `/start <token>` solo en chats privados. Llama a `POST /interno/telegram/vinculos` de ms01 y responde al usuario. Corre solo con `TELEGRAM_ACTIVO=true`, token y modo real.
- **Token:** va en la URL de la Bot API, así que los errores de red no se propagan: solo se registra el estado HTTP y la descripción de Telegram. Hay prueba de que no aparece en los logs.
- **Corrección:** `main.ts` ahora llama a `enableShutdownHooks()`, para detener la lectura al apagar.
- **Cambio de comportamiento:** el filtro del buzón simulado acepta también un chat; por eso `300` dejó de ser un destino inválido sin canal y las pruebas usan `abc`.
- **SonarCloud (S5332):** marcó la URL `http://` por defecto de ms01 en el código y bajó la calificación de seguridad a B. Es tráfico interno de la red `backend`, pero la dirección es de despliegue: se quitó el valor por defecto y `MS01_URL` la define inf04.
- **Límite:** un solo lector por bot (409 si hay dos). Más réplicas de ms08 exigirían webhook.

Ver `ProyectoFinal/docs/apuntes/2026-11-05-telegram.md`.
