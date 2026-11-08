import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ALMACEN_NOTIFICACIONES,
  type AlmacenNotificaciones,
  type Notificacion,
} from './almacen.js';
import {
  FiltroNotificacionesDto,
  NotificacionRespuesta,
  PaginaNotificacionesRespuesta,
  TodasLeidasRespuesta,
} from './dto.js';
import { esUuid } from './eventos.js';

export const ETIQUETA_NOTIFICACIONES = 'Centro de notificaciones';

/**
 * Centro de notificaciones del usuario (UI-INV-20). inf01 valida el JWT con
 * `auth_request` contra ms01 y pasa el usuario en `X-Usuario-Id`; inf01 borra
 * esa cabecera si la manda el cliente. Sin ella, 401.
 */
@ApiTags(ETIQUETA_NOTIFICACIONES)
@ApiBearerAuth('jwt')
@ApiUnauthorizedResponse({ description: 'Sin JWT válido (X-Usuario-Id).' })
@Controller('notificaciones')
export class NotificacionesController {
  constructor(
    @Inject(ALMACEN_NOTIFICACIONES)
    private readonly almacen: AlmacenNotificaciones,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Historial de notificaciones del usuario',
    description:
      'Del más reciente al más antiguo, con el estado de entrega por canal.',
  })
  @ApiOkResponse({ type: PaginaNotificacionesRespuesta })
  async listar(
    @Headers('x-usuario-id') usuario: string | undefined,
    @Query() filtro: FiltroNotificacionesDto,
  ): Promise<{
    items: NotificacionVisible[];
    total: number;
    noLeidas: number;
    pagina: number;
    tamano: number;
  }> {
    const pagina = await this.almacen.listar(usuarioDe(usuario), filtro);
    return {
      ...pagina,
      items: pagina.items.map(sinInternos),
      pagina: filtro.pagina,
      tamano: filtro.tamano,
    };
  }

  @Post('leidas')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marca todas como leídas' })
  @ApiOkResponse({ type: TodasLeidasRespuesta })
  async marcarTodas(
    @Headers('x-usuario-id') usuario: string | undefined,
  ): Promise<{ marcadas: number }> {
    return {
      marcadas: await this.almacen.marcarTodasLeidas(usuarioDe(usuario)),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle y estado de entrega de una notificación' })
  @ApiOkResponse({ type: NotificacionRespuesta })
  @ApiNotFoundResponse({ description: 'No existe o es de otro usuario.' })
  async detalle(
    @Headers('x-usuario-id') usuario: string | undefined,
    @Param('id') id: string,
  ): Promise<NotificacionVisible> {
    const n = await this.almacen.obtener(usuarioDe(usuario), id);
    if (!n) {
      throw new NotFoundException('Notificación no encontrada');
    }
    return sinInternos(n);
  }

  @Post(':id/leida')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marca una notificación como leída' })
  @ApiNoContentResponse({ description: 'Marcada (o ya lo estaba).' })
  @ApiNotFoundResponse({ description: 'No existe o es de otro usuario.' })
  async marcar(
    @Headers('x-usuario-id') usuario: string | undefined,
    @Param('id') id: string,
  ): Promise<void> {
    if (!(await this.almacen.marcarLeida(usuarioDe(usuario), id))) {
      throw new NotFoundException('Notificación no encontrada');
    }
  }
}

function usuarioDe(cabecera: string | undefined): string {
  if (!esUuid(cabecera)) {
    throw new UnauthorizedException();
  }
  return cabecera.toLowerCase();
}

export type NotificacionVisible = Omit<
  Notificacion,
  'eventId' | 'destinatario'
>;

/** El usuario no necesita ver el id del evento ni a quién se dirigió. */
function sinInternos(n: Notificacion): NotificacionVisible {
  return {
    id: n.id,
    codigo: n.codigo,
    titulo: n.titulo,
    texto: n.texto,
    ...(n.enlace === undefined ? {} : { enlace: n.enlace }),
    entregas: n.entregas,
    leida: n.leida,
    creadaEn: n.creadaEn,
  };
}
