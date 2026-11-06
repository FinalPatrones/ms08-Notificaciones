import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarDocumentacion } from './docs/openapi.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Detiene la lectura del bot de Telegram al apagar el contenedor.
  app.enableShutdownHooks();
  configurarDocumentacion(app);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
