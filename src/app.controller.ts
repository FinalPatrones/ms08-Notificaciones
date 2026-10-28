import { Controller, Get } from '@nestjs/common';
import {
  ApiExcludeEndpoint,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ETIQUETA_SALUD } from './docs/openapi.js';
import { AppService } from './app.service.js';

@ApiTags(ETIQUETA_SALUD)
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @ApiExcludeEndpoint()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('salud')
  @ApiOperation({ summary: 'Estado del servicio' })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        servicio: { type: 'string', example: 'ms08' },
        estado: { type: 'string', example: 'ok' },
      },
    },
  })
  salud(): { servicio: string; estado: string } {
    return { servicio: 'ms08', estado: 'ok' };
  }
}
