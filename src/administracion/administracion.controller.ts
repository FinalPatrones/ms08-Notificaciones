import {
  Controller,
  ForbiddenException,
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
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPropertyOptional,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ALMACEN_NOTIFICACIONES,
  type AlmacenNotificaciones,
  type Notificacion,
} from '../notificaciones/almacen.js';
import { Notificador } from '../notificaciones/notificador.js';
import { type Plantilla, catalogo, plantilla } from './catalogo.js';
import {
  type ConsultaProveedores,
  type EstadoProveedores,
} from './proveedores.js';

export const ETIQUETA_ADMINISTRACION = 'Administración';
export const CONSULTA_PROVEEDORES = Symbol('CONSULTA_PROVEEDORES');

export class FiltroFallidosDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  tamano = 20;
}

/**
 * Administración de notificaciones (UI-ADM-06 y UI-ADM-08). inf01 valida el JWT y
 * pasa `X-Usuario-Id` y `X-Usuario-Roles`. El ADMINISTRADOR usa todo; el
 * OFICIAL_CUMPLIMIENTO solo consulta plantillas y envíos fallidos (UI-OFC-06, HU-43):
 * no reintenta ni ve el estado de los proveedores.
 * Las plantillas están en el código: aquí se consultan, no se editan.
 */
@ApiTags(ETIQUETA_ADMINISTRACION)
@ApiBearerAuth('jwt')
@ApiUnauthorizedResponse({ description: 'Sin JWT válido (X-Usuario-Id).' })
@ApiForbiddenResponse({
  description:
    'No es administrador (las consultas de plantillas y fallidos también admiten OFICIAL_CUMPLIMIENTO).',
})
@Controller('admin')
export class AdministracionController {
  constructor(
    @Inject(ALMACEN_NOTIFICACIONES)
    private readonly almacen: AlmacenNotificaciones,
    private readonly notificador: Notificador,
    @Inject(CONSULTA_PROVEEDORES)
    private readonly proveedores: ConsultaProveedores,
  ) {}

  @Get('plantillas')
  @ApiOperation({
    summary: 'Plantillas de los avisos',
    description:
      'Cada aviso con su descripción, los eventos que lo generan, a quién llega y un ejemplo (texto, asunto y correo HTML) con datos ficticios.',
  })
  @ApiOkResponse({ description: 'Lista de plantillas.' })
  listarPlantillas(
    @Headers('x-usuario-id') usuario?: string,
    @Headers('x-usuario-roles') roles?: string,
  ): Plantilla[] {
    exigirLectura(usuario, roles);
    return catalogo();
  }

  @Get('plantillas/:codigo')
  @ApiOperation({ summary: 'Una plantilla con su ejemplo' })
  @ApiOkResponse({ description: 'Plantilla.' })
  @ApiNotFoundResponse({ description: 'No existe esa plantilla.' })
  obtenerPlantilla(
    @Param('codigo') codigo: string,
    @Headers('x-usuario-id') usuario?: string,
    @Headers('x-usuario-roles') roles?: string,
  ): Plantilla {
    exigirLectura(usuario, roles);
    const p = plantilla(codigo);
    if (!p) {
      throw new NotFoundException('La plantilla no existe');
    }
    return p;
  }

  @Get('envios/fallidos')
  @ApiOperation({
    summary: 'Avisos con algún envío fallido',
    description:
      'Del más reciente al más antiguo, con el estado de cada canal. El destinatario es el id del usuario o `equipo-tecnico`.',
  })
  @ApiOkResponse({ description: 'Página de avisos.' })
  async fallidos(
    @Query() filtro: FiltroFallidosDto,
    @Headers('x-usuario-id') usuario?: string,
    @Headers('x-usuario-roles') roles?: string,
  ): Promise<{
    items: Notificacion[];
    total: number;
    pagina: number;
    tamano: number;
  }> {
    exigirLectura(usuario, roles);
    const pagina = await this.almacen.fallidos(filtro.pagina, filtro.tamano);
    return { ...pagina, pagina: filtro.pagina, tamano: filtro.tamano };
  }

  @Post('envios/:id/reintentar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reintentar los canales fallidos de un aviso',
    description:
      'Vuelve a enviar solo los canales en `fallido`, con el contacto actual. Devuelve el aviso con las entregas nuevas.',
  })
  @ApiOkResponse({ description: 'Aviso con sus entregas.' })
  @ApiNotFoundResponse({ description: 'El aviso no existe.' })
  async reintentar(
    @Param('id') id: string,
    @Headers('x-usuario-id') usuario?: string,
    @Headers('x-usuario-roles') roles?: string,
  ): Promise<Notificacion> {
    exigirAdministrador(usuario, roles);
    const n = await this.notificador.reintentar(id);
    if (!n) {
      throw new NotFoundException('El aviso no existe');
    }
    return n;
  }

  @Get('envios/proveedores')
  @ApiOperation({
    summary: 'Estado de Resend, Twilio y Telegram',
    description:
      'Consultas de solo lectura (no envían mensajes), guardadas 60 s. Nunca devuelve credenciales.',
  })
  @ApiOkResponse({ description: 'Estado por proveedor.' })
  proveedoresEstado(
    @Headers('x-usuario-id') usuario?: string,
    @Headers('x-usuario-roles') roles?: string,
  ): Promise<EstadoProveedores> {
    exigirAdministrador(usuario, roles);
    return this.proveedores.estado();
  }
}

/** 401 sin usuario (inf01 no validó el JWT); 403 si no tiene alguno de los roles. */
function exigirRol(
  usuario: string | undefined,
  roles: string | undefined,
  permitidos: readonly string[],
  mensaje: string,
): void {
  if (!usuario?.trim()) {
    throw new UnauthorizedException('Falta el usuario autenticado');
  }
  const lista = (roles ?? '').split(',').map((r) => r.trim());
  if (!permitidos.some((rol) => lista.includes(rol))) {
    throw new ForbiddenException(mensaje);
  }
}

/** Reintentos y proveedores: solo ADMINISTRADOR. */
export function exigirAdministrador(
  usuario: string | undefined,
  roles: string | undefined,
): void {
  exigirRol(usuario, roles, ['ADMINISTRADOR'], 'Solo el administrador');
}

/** Consultas (plantillas y fallidos): ADMINISTRADOR u OFICIAL_CUMPLIMIENTO (UI-OFC-06). */
export function exigirLectura(
  usuario: string | undefined,
  roles: string | undefined,
): void {
  exigirRol(
    usuario,
    roles,
    ['ADMINISTRADOR', 'OFICIAL_CUMPLIMIENTO'],
    'Solo el administrador o el oficial de cumplimiento',
  );
}
