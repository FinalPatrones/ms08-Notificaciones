import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type Canal,
  type CanalEnvio,
  CANALES_ENVIO,
  CanalNoConfiguradoError,
  ProveedorError,
} from '../envios/canales/canal.js';
import { enmascararDestino } from '../envios/enmascarar.js';
import {
  ALMACEN_NOTIFICACIONES,
  type AlmacenNotificaciones,
  type Contacto,
  EQUIPO_TECNICO,
  type Notificacion,
  type Entrega,
} from './almacen.js';
import {
  CONFIGURACION_NOTIFICACIONES,
  type ConfiguracionNotificaciones,
} from './configuracion.js';
import { CuotaEnvios } from './cuota.js';
import { DIRECTORIO, type Directorio, type RolInterno } from './directorio.js';
import {
  PUBLICADOR_TIEMPO_REAL,
  type PublicadorTiempoReal,
  visible,
} from './tiempo-real.js';
import {
  type CanalPreferencia,
  type Evento,
  type EventoNotificable,
  canalesPara,
  leerPreferencias,
  textoOpcional,
  uuid,
} from './eventos.js';
import {
  type Aviso,
  type ZonaInterna,
  actividadInusual,
  alarmaTecnica,
  anomaliaDetectada,
  casoFraude,
  comisionistaLiquidado,
  avisoGuardado,
  alertaDisparada,
  bienvenida,
  cuentaBrokerRechazada,
  horarioCambiado,
  mercado,
  ordenCancelada,
  ordenEjecutada,
  ordenEstado,
  ordenRechazada,
  restriccion,
  restriccionLevantada,
  saldoActualizado,
  transferenciaRechazada,
} from './plantillas.js';

/** Qué pasó con un evento: sirve al consumidor para el log y a las pruebas. */
export type ResultadoEvento =
  | { tipo: 'ignorado' }
  | { tipo: 'replicado' }
  | { tipo: 'notificado'; avisos: number; duplicados: number };

/** Pantallas de cada rol interno (el enlace del aviso depende de quién lo recibe). */
const ZONA_DE: Record<RolInterno, ZonaInterna> = {
  OFICIAL_CUMPLIMIENTO: 'cumplimiento',
  ADMINISTRADOR: 'admin',
  JUNTA_DIRECTIVA: 'junta',
};

const CANAL_DE: Record<CanalPreferencia, Canal> = {
  EMAIL: 'correo',
  SMS: 'sms',
  WHATSAPP: 'whatsapp',
  TELEGRAM: 'telegram',
};

/** Destino ya resuelto (o la razón por la que no hay). */
const PREFERENCIA_DE: Record<Canal, CanalPreferencia> = {
  correo: 'EMAIL',
  sms: 'SMS',
  whatsapp: 'WHATSAPP',
  telegram: 'TELEGRAM',
};

interface Destino {
  canal: Canal;
  destino?: string;
  faltante?: string;
}

/**
 * Núcleo de los avisos por eventos (S5-02 · S6-03b): decide quién recibe cada
 * evento, por qué canales (preferencias de E02 o las predeterminadas), arma la
 * plantilla, guarda el aviso en el historial y lo envía. Un evento repetido no
 * vuelve a enviar: el aviso se identifica con `{eventId}:{destinatario}`.
 */
@Injectable()
export class Notificador {
  private readonly logger = new Logger(Notificador.name);
  private readonly canales: Map<Canal, CanalEnvio>;

  constructor(
    @Inject(ALMACEN_NOTIFICACIONES)
    private readonly almacen: AlmacenNotificaciones,
    @Inject(DIRECTORIO) private readonly directorio: Directorio,
    @Inject(CANALES_ENVIO) canales: CanalEnvio[],
    @Inject(CONFIGURACION_NOTIFICACIONES)
    private readonly config: ConfiguracionNotificaciones,
    private readonly cuota: CuotaEnvios,
    @Inject(PUBLICADOR_TIEMPO_REAL)
    private readonly tiempoReal: PublicadorTiempoReal,
  ) {
    this.canales = new Map(canales.map((c) => [c.canal, c]));
  }

  async procesar(evento: Evento): Promise<ResultadoEvento> {
    const zona = this.config.zona;
    switch (evento.tipo) {
      case 'PreferenciasActualizadas':
        await this.almacen.guardarPreferencias(leerPreferencias(evento));
        return { tipo: 'replicado' };
      case 'UsuarioRegistrado':
        return this.registrado(evento);
      case 'OrdenEjecutada':
      case 'OrdenEjecucionParcial':
        return this.alUsuario(
          evento,
          ordenEjecutada(evento, zona),
          'ORDEN_EJECUTADA',
        );
      case 'OrdenRechazada':
        return this.alUsuario(
          evento,
          ordenRechazada(evento),
          'ORDEN_RECHAZADA',
        );
      case 'OrdenCancelada':
        return this.alUsuario(
          evento,
          ordenCancelada(evento),
          'ORDEN_CANCELADA',
        );
      case 'OrdenEstadoCambiado':
        // Sin evento notificable propio: solo el centro de notificaciones.
        return this.alUsuario(evento, ordenEstado(evento), null);
      case 'SaldoActualizado':
        return this.alUsuario(
          evento,
          saldoActualizado(evento),
          'SALDO_ACTUALIZADO',
        );
      case 'TransferenciaRechazada':
        return this.alUsuario(
          evento,
          transferenciaRechazada(evento),
          'SALDO_ACTUALIZADO',
        );
      case 'CuentaBrokerCreada':
        return this.cuentaBroker(evento);
      case 'AlertaDisparada':
        return this.alUsuario(evento, alertaDisparada(evento), 'ALERTA_PRECIO');
      case 'UsuarioRestringido':
        return this.porCorreo(evento, restriccion(evento, zona));
      case 'RestriccionLevantada':
        return this.porCorreo(evento, restriccionLevantada(evento, zona));
      case 'UsuarioEstadoCambiado':
        return this.porCorreo(evento, cambioDeEstado(evento, zona));
      case 'MercadoAbierto':
        return this.aInteresados(evento, mercado(evento, zona), [
          'MERCADO_APERTURA',
        ]);
      case 'MercadoCerrado':
        return this.aInteresados(evento, mercado(evento, zona), [
          'MERCADO_CIERRE',
        ]);
      case 'HorarioMercadoCambiado':
        // No hay evento notificable de horario: va a quien sigue la apertura o el cierre.
        return this.aInteresados(evento, horarioCambiado(evento), [
          'MERCADO_APERTURA',
          'MERCADO_CIERRE',
        ]);
      case 'AlarmaTecnica':
        return this.alEquipo(evento, alarmaTecnica(evento, zona));
      case 'AnomaliaDetectada':
        return this.anomalia(evento);
      case 'CasoFraudeActualizado':
        return this.casoFraude(evento);
      case 'ComisionistaLiquidado':
        // El pago de sus comisiones: siempre por correo, sin preferencia que lo apague.
        return this.porCorreo(evento, comisionistaLiquidado(evento));
      default:
        return { tipo: 'ignorado' };
    }
  }

  private async registrado(evento: Evento): Promise<ResultadoEvento> {
    const usuarioId = uuid(evento, 'usuarioId');
    await this.almacen.guardarContacto({
      usuarioId,
      nombre: textoOpcional(evento, 'nombre'),
      correo: textoOpcional(evento, 'correo'),
      telefono: textoOpcional(evento, 'telefono'),
    });
    // La bienvenida va siempre por correo, sin mirar preferencias.
    const creado = await this.notificar(
      evento.eventId,
      usuarioId,
      bienvenida(evento),
      ['EMAIL'],
    );
    return resultado(creado ? 1 : 0, creado ? 0 : 1);
  }

  /**
   * Avisos que el usuario no puede apagar (restricción y su levantamiento): van
   * siempre por correo y quedan en el centro de notificaciones.
   */
  private async porCorreo(
    evento: Evento,
    aviso: Aviso | null,
  ): Promise<ResultadoEvento> {
    if (!aviso) {
      return { tipo: 'ignorado' };
    }
    const creado = await this.notificar(
      evento.eventId,
      uuid(evento, 'usuarioId'),
      aviso,
      ['EMAIL'],
    );
    return resultado(creado ? 1 : 0, creado ? 0 : 1);
  }

  /**
   * E15 rechazado: sin cuenta el usuario no puede depositar ni operar, así que
   * va siempre por correo, además de sus canales de `SALDO_ACTUALIZADO`.
   */
  private async cuentaBroker(evento: Evento): Promise<ResultadoEvento> {
    const aviso = cuentaBrokerRechazada(evento);
    if (!aviso) {
      return { tipo: 'ignorado' };
    }
    const usuarioId = uuid(evento, 'usuarioId');
    const canales = [
      ...new Set<CanalPreferencia>([
        'EMAIL',
        ...canalesPara(
          await this.almacen.preferencias(usuarioId),
          'SALDO_ACTUALIZADO',
        ),
      ]),
    ];
    const creado = await this.notificar(
      evento.eventId,
      usuarioId,
      aviso,
      canales,
    );
    return resultado(creado ? 1 : 0, creado ? 0 : 1);
  }

  /**
   * Evento de un solo usuario. Con `notificable = null` el aviso solo queda en
   * el centro de notificaciones. Los eventos de su dinero y sus órdenes siempre
   * quedan en el historial, aunque haya apagado todos los canales.
   */
  private async alUsuario(
    evento: Evento,
    aviso: Aviso | null,
    notificable: EventoNotificable | null,
  ): Promise<ResultadoEvento> {
    if (!aviso) {
      return { tipo: 'ignorado' };
    }
    const usuarioId = uuid(evento, 'usuarioId');
    const canales = notificable
      ? canalesPara(await this.almacen.preferencias(usuarioId), notificable)
      : [];
    const creado = await this.notificar(
      evento.eventId,
      usuarioId,
      aviso,
      canales,
    );
    return resultado(creado ? 1 : 0, creado ? 0 : 1);
  }

  /**
   * Eventos de mercado: a los usuarios con el mercado en sus intereses que
   * tengan al menos un canal para alguno de los eventos notificables dados.
   * La cuota por canal protege los planes gratuitos si son muchos.
   */
  private async aInteresados(
    evento: Evento,
    aviso: Aviso,
    notificables: EventoNotificable[],
  ): Promise<ResultadoEvento> {
    const mercadoCodigo = textoOpcional(evento, 'mercadoCodigo');
    if (!mercadoCodigo) {
      return { tipo: 'ignorado' };
    }
    let avisos = 0;
    let duplicados = 0;
    for (const p of await this.almacen.interesadosEnMercado(mercadoCodigo)) {
      const canales = [
        ...new Set(notificables.flatMap((n) => canalesPara(p, n))),
      ];
      if (canales.length === 0) {
        continue;
      }
      if (await this.notificar(evento.eventId, p.usuarioId, aviso, canales)) {
        avisos++;
      } else {
        duplicados++;
      }
    }
    return resultado(avisos, duplicados);
  }

  private async alEquipo(
    evento: Evento,
    aviso: Aviso,
  ): Promise<ResultadoEvento> {
    const destinos = this.config.destinosAlarmas;
    if (destinos.length === 0) {
      this.logger.warn(
        `Alarma técnica ${evento.eventId} sin destinos: configure ALARMAS_TECNICAS_DESTINOS`,
      );
    }
    const creado = await this.entregar(
      evento.eventId,
      EQUIPO_TECNICO,
      aviso,
      destinos,
    );
    return resultado(creado ? 1 : 0, creado ? 0 : 1);
  }

  /**
   * E30 de ms09 (S7-08): al usuario un aviso de seguridad (por correo, salvo que la
   * anomalía lo haya restringido: ese aviso ya le llega por E28) y al oficial de
   * cumplimiento y al administrador el detalle de la regla.
   */
  private async anomalia(evento: Evento): Promise<ResultadoEvento> {
    const usuarioId = uuid(evento, 'usuarioId');
    const canales: CanalPreferencia[] =
      evento['restringido'] === true ? [] : ['EMAIL'];
    const alUsuario = await this.notificar(
      evento.eventId,
      usuarioId,
      actividadInusual(evento, this.config.zona),
      canales,
    );
    const personal = await this.alPersonal(
      evento,
      ['OFICIAL_CUMPLIMIENTO', 'ADMINISTRADOR'],
      (z) => anomaliaDetectada(evento, z),
      usuarioId,
    );
    const avisos = personal.avisos + (alUsuario ? 1 : 0);
    return resultado(avisos, personal.duplicados + (alUsuario ? 0 : 1));
  }

  /**
   * `CasoFraudeActualizado` (S7-08): apertura y cambios de estado al oficial y al
   * administrador; a la junta directiva solo cuando se confirma un usuario
   * fraudulento. Quien hizo el cambio no se avisa a sí mismo.
   */
  private async casoFraude(evento: Evento): Promise<ResultadoEvento> {
    if (!casoFraude(evento, 'cumplimiento')) {
      return { tipo: 'ignorado' };
    }
    const roles: RolInterno[] = ['OFICIAL_CUMPLIMIENTO', 'ADMINISTRADOR'];
    if (evento['fraudulento'] === true) {
      roles.push('JUNTA_DIRECTIVA');
    }
    const { avisos, duplicados } = await this.alPersonal(
      evento,
      roles,
      (z) => casoFraude(evento, z),
      textoOpcional(evento, 'actorId'),
    );
    return resultado(avisos, duplicados);
  }

  /**
   * Avisa por correo (y en su centro de notificaciones) al personal con los roles,
   * en ese orden: quien tiene dos roles recibe un solo aviso, con el enlace de su
   * primer rol. Los contactos vienen de ms01 y se guardan como réplica.
   */
  private async alPersonal(
    evento: Evento,
    roles: RolInterno[],
    plantilla: (zona: ZonaInterna) => Aviso | null,
    excluir?: string,
  ): Promise<{ avisos: number; duplicados: number }> {
    const vistos = new Set<string>(excluir ? [excluir] : []);
    let avisos = 0;
    let duplicados = 0;
    for (const rol of roles) {
      const aviso = plantilla(ZONA_DE[rol]);
      if (!aviso) {
        continue;
      }
      for (const persona of await this.directorio.personal(rol)) {
        if (vistos.has(persona.usuarioId)) {
          continue;
        }
        vistos.add(persona.usuarioId);
        await this.almacen.guardarContacto(persona);
        const destinos: Destino[] = [
          persona.correo
            ? { canal: 'correo', destino: persona.correo }
            : { canal: 'correo', faltante: 'sin_correo' },
        ];
        if (
          await this.entregar(
            evento.eventId,
            persona.usuarioId,
            aviso,
            destinos,
          )
        ) {
          avisos++;
        } else {
          duplicados++;
        }
      }
    }
    if (vistos.size === (excluir ? 1 : 0)) {
      this.logger.warn(
        `${evento.tipo} ${evento.eventId}: no hay personal con los roles ${roles.join(', ')}`,
      );
    }
    return { avisos, duplicados };
  }

  /** Resuelve los destinos del usuario y entrega. `false` si el aviso ya existía. */
  private async notificar(
    eventId: string,
    usuarioId: string,
    aviso: Aviso,
    canales: CanalPreferencia[],
  ): Promise<boolean> {
    // Se resuelve antes de crear el aviso: si ms01 no responde, el evento se
    // reintenta completo y no queda un aviso a medias.
    const destinos = await this.destinos(usuarioId, canales);
    return this.entregar(eventId, usuarioId, aviso, destinos);
  }

  private async destinos(
    usuarioId: string,
    canales: CanalPreferencia[],
  ): Promise<Destino[]> {
    const necesitaContacto = canales.some((c) => c !== 'TELEGRAM');
    const contacto = necesitaContacto
      ? await this.contacto(usuarioId)
      : undefined;
    const destinos: Destino[] = [];
    for (const preferencia of canales) {
      const canal = CANAL_DE[preferencia];
      if (preferencia === 'TELEGRAM') {
        const chat = await this.directorio.chatTelegram(usuarioId);
        destinos.push(
          chat ? { canal, destino: chat } : { canal, faltante: 'sin_vinculo' },
        );
      } else if (preferencia === 'EMAIL') {
        destinos.push(
          contacto?.correo
            ? { canal, destino: contacto.correo }
            : { canal, faltante: 'sin_correo' },
        );
      } else {
        destinos.push(
          contacto?.telefono
            ? { canal, destino: contacto.telefono }
            : { canal, faltante: 'sin_telefono' },
        );
      }
    }
    return destinos;
  }

  /** Réplica local (E01) o, si no está, ms01; lo que trae ms01 se guarda. */
  private async contacto(usuarioId: string): Promise<Contacto | undefined> {
    const local = await this.almacen.contacto(usuarioId);
    if (local?.correo || local?.telefono) {
      return local;
    }
    const remoto = await this.directorio.contacto(usuarioId);
    if (remoto) {
      await this.almacen.guardarContacto(remoto);
    }
    return remoto;
  }

  private async entregar(
    eventId: string,
    destinatario: string,
    aviso: Aviso,
    destinos: Destino[],
  ): Promise<boolean> {
    const id = `${eventId}:${destinatario}`;
    const notificacion = {
      id,
      eventId,
      destinatario,
      codigo: aviso.codigo,
      titulo: aviso.titulo,
      texto: aviso.texto,
      ...(aviso.enlace === undefined ? {} : { enlace: aviso.enlace }),
      entregas: [],
      leida: false,
      creadaEn: new Date().toISOString(),
    };
    const creado = await this.almacen.crear(notificacion);
    if (!creado) {
      this.logger.log(`Aviso ${id} repetido: no se reenvía`);
      return false;
    }
    const entregas: Entrega[] = [];
    for (const d of destinos) {
      entregas.push(await this.enviarA(d, aviso));
    }
    await this.almacen.guardarEntregas(id, entregas);
    if (destinatario !== EQUIPO_TECNICO) {
      // Toast en el navegador (ms13 /ws); el historial ya quedó guardado.
      await this.tiempoReal.publicar(
        destinatario,
        visible({ ...notificacion, entregas }),
      );
    }
    this.logger.log(
      `Aviso ${aviso.codigo} ${id}: ${entregas.map((e) => `${e.canal}=${e.estado}`).join(', ') || 'solo centro de notificaciones'}`,
    );
    return true;
  }

  /**
   * Administración (`POST /admin/envios/{id}/reintentar`): vuelve a enviar solo los
   * canales que quedaron `fallido`, con el contacto actual del destinatario. Las
   * demás entregas no se tocan. `undefined` si el aviso no existe.
   */
  async reintentar(id: string): Promise<Notificacion | undefined> {
    const n = await this.almacen.obtenerPorId(id);
    if (!n) {
      return undefined;
    }
    const fallidos = n.entregas.filter((e) => e.estado === 'fallido');
    if (fallidos.length === 0) {
      return n;
    }
    const canales = fallidos.map((e) => e.canal);
    const destinos =
      n.destinatario === EQUIPO_TECNICO
        ? canales.map(
            (canal): Destino =>
              this.config.destinosAlarmas.find((d) => d.canal === canal) ?? {
                canal,
                faltante: 'sin_destino',
              },
          )
        : await this.destinos(
            n.destinatario,
            canales.map((c) => PREFERENCIA_DE[c]),
          );
    const aviso = avisoGuardado(n);
    const nuevas = new Map<Canal, Entrega>();
    for (const d of destinos) {
      const previa = fallidos.find((e) => e.canal === d.canal);
      const entrega = await this.enviarA(d, aviso);
      nuevas.set(d.canal, {
        ...entrega,
        intentos: (previa?.intentos ?? 0) + entrega.intentos,
      });
    }
    const entregas = n.entregas.map((e) =>
      e.estado === 'fallido' ? (nuevas.get(e.canal) ?? e) : e,
    );
    await this.almacen.guardarEntregas(id, entregas);
    this.logger.log(
      `Reintento de ${id}: ${[...nuevas.values()].map((e) => `${e.canal}=${e.estado}`).join(', ')}`,
    );
    return { ...n, entregas };
  }

  private async enviarA(d: Destino, aviso: Aviso): Promise<Entrega> {
    const en = (): string => new Date().toISOString();
    if (!d.destino) {
      return {
        canal: d.canal,
        estado: 'omitido',
        detalle: d.faltante,
        intentos: 0,
        en: en(),
      };
    }
    const adaptador = this.canales.get(d.canal);
    if (!adaptador) {
      return {
        canal: d.canal,
        estado: 'fallido',
        detalle: 'canal_no_disponible',
        intentos: 0,
        en: en(),
      };
    }
    if (!this.cuota.tomar(d.canal)) {
      this.logger.warn(
        `Cuota de ${d.canal} agotada: aviso a ${enmascararDestino(d.destino)} omitido`,
      );
      return {
        canal: d.canal,
        estado: 'omitido',
        detalle: 'cuota',
        intentos: 0,
        en: en(),
      };
    }
    let intentos = 0;
    let detalle = 'proveedor';
    while (intentos < this.config.intentosProveedor) {
      intentos++;
      try {
        const r = await adaptador.enviar(
          d.destino,
          aviso.texto,
          aviso.asunto,
          aviso.html,
        );
        return {
          canal: d.canal,
          estado: r.simulado ? 'simulado' : 'enviado',
          proveedorId: r.proveedorId,
          intentos,
          en: en(),
        };
      } catch (error) {
        if (error instanceof CanalNoConfiguradoError) {
          return {
            canal: d.canal,
            estado: 'fallido',
            detalle: 'canal_no_configurado',
            intentos,
            en: en(),
          };
        }
        detalle =
          error instanceof ProveedorError && error.codigoProveedor !== undefined
            ? `proveedor:${error.codigoProveedor}`
            : 'proveedor';
        this.logger.warn(
          `Envío por ${d.canal} a ${enmascararDestino(d.destino)} falló (intento ${intentos}): ${error instanceof Error ? error.message : 'error'}`,
        );
        if (intentos < this.config.intentosProveedor) {
          await esperar(this.config.esperaReintentoMs * 2 ** (intentos - 1));
        }
      }
    }
    return { canal: d.canal, estado: 'fallido', detalle, intentos, en: en() };
  }
}

function resultado(avisos: number, duplicados: number): ResultadoEvento {
  return { tipo: 'notificado', avisos, duplicados };
}

export function esperar(ms: number): Promise<void> {
  return ms <= 0
    ? Promise.resolve()
    : new Promise((resolver) => setTimeout(resolver, ms));
}

/**
 * E03 de ms01. Solo se avisa el cambio que hizo un administrador directamente en
 * ms01 (`actorId` presente) hacia o desde `OPERACIONES_RESTRINGIDAS`: el que
 * llega sin actor es la consecuencia de un E28/E29 de ms09, que ya se avisó.
 */
export function cambioDeEstado(evento: Evento, zona: string): Aviso | null {
  if (!textoOpcional(evento, 'actorId')) {
    return null;
  }
  const anterior = textoOpcional(evento, 'estadoAnterior');
  const nuevo = textoOpcional(evento, 'estadoNuevo');
  if (nuevo === 'OPERACIONES_RESTRINGIDAS' && anterior !== nuevo) {
    return restriccion(evento, zona);
  }
  if (anterior === 'OPERACIONES_RESTRINGIDAS' && nuevo === 'ACTIVO') {
    return restriccionLevantada(evento, zona);
  }
  return null;
}
