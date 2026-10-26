import { Module, ValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { EnviosModule } from './envios/envios.module.js';

@Module({
  imports: [EnviosModule],
  controllers: [AppController],
  providers: [
    AppService,
    {
      // Global para que las pruebas e2e validen igual que en producción.
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
