import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('salud')
  salud(): { servicio: string; estado: string } {
    return { servicio: 'ms08', estado: 'ok' };
  }
}
