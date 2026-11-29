import {
  type Canal,
  type CanalEnvio,
  CanalNoConfiguradoError,
  ProveedorError,
} from '../envios/canales/canal.js';
import { EQUIPO_TECNICO } from './almacen.js';
import { AlmacenMemoria } from './almacen-memoria.js';
import {
  type ConfiguracionNotificaciones,
  leerConfiguracionNotificaciones,
} from './configuracion.js';
import { CuotaEnvios } from './cuota.js';
import {
  type Directorio,
  DirectorioNoDisponibleError,
  type RolInterno,
} from './directorio.js';
import { USUARIO, sobre } from './eventos-prueba.js';
import { leerEvento } from './eventos.js';
import { Notificador, cambioDeEstado, esperar } from './notificador.js';
import type { NotificacionVisible } from './tiempo-real.js';

const OTRO = '9a9a9a9a-1111-4222-8333-444444444444';
const ORDEN = 'c3a1b2d4-0000-4000-8000-000000000001';

interface Enviado {
  canal: Canal;
  destino: string;
  texto: string;
  asunto?: string;
}

class CanalFalso implements CanalEnvio {
  readonly enviados: Enviado[] = [];
  fallas = 0;
  error: Error = new ProveedorError('sms', 21608, 'rechazado');

  constructor(readonly canal: Canal) {}

  enviar(destino: string, texto: string, asunto?: string) {
    if (this.fallas > 0) {
      this.fallas--;
      return Promise.reject(this.error);
    }
    this.enviados.push({ canal: this.canal, destino, texto, asunto });
    return Promise.resolve({
      proveedorId: `${this.canal}-${this.enviados.length}`,
      simulado: false,
    });
  }
}

class DirectorioFalso implements Directorio {
  contactos = new Map<string, { correo?: string; telefono?: string }>();
  chats = new Map<string, string>();
  caido = false;
  consultas = 0;

  contacto(usuarioId: string) {
    this.consultas++;
    if (this.caido) {
      return Promise.reject(new DirectorioNoDisponibleError('ms01 caído'));
    }
    const c = this.contactos.get(usuarioId);
    return Promise.resolve(c && { usuarioId, ...c });
  }

  chatTelegram(usuarioId: string) {
    return Promise.resolve(this.chats.get(usuarioId));
  }

  personal_: Partial<
    Record<RolInterno, { usuarioId: string; correo?: string }[]>
  > = {};

  personal(rol: RolInterno) {
    return Promise.resolve(this.personal_[rol] ?? []);
  }
}

const OFICIAL = '33333333-3333-4333-8333-333333333333';
const ADMIN = '44444444-4444-4444-8444-444444444444';
const JUNTA = '55555555-5555-4555-8555-555555555555';
const CASO = '66666666-6666-4666-8666-666666666666';

function ev(tipo: string, datos: Record<string, unknown>) {
  return leerEvento(JSON.stringify(sobre(tipo, datos)));
}

const ejecutada = (datos: Record<string, unknown> = {}) =>
  ev('OrdenEjecutada', {
    ordenId: ORDEN,
    usuarioId: USUARIO,
    ticker: 'AAPL',
    lado: 'COMPRA',
    cantidadEjecutada: '10',
    precioEjecucion: '228.41',
    cantidadPendiente: '0',
    ...datos,
  });

const preferencias = (
  usuarioId: string,
  notificaciones: { evento: string; canales: string[] }[],
  interesesMercado: string[] = [],
  ocurridoEn = '2026-11-09T10:00:00Z',
) =>
  ev('PreferenciasActualizadas', {
    usuarioId,
    notificaciones,
    interesesMercado,
    ocurridoEn,
  });

describe('Notificador', () => {
  let almacen: AlmacenMemoria;
  let directorio: DirectorioFalso;
  let canales: Record<Canal, CanalFalso>;
  let config: ConfiguracionNotificaciones;
  let notificador: Notificador;
  let publicados: { usuario: string; n: NotificacionVisible }[];
  const publicador = {
    publicar: (usuario: string, n: NotificacionVisible) => {
      publicados.push({ usuario, n });
      return Promise.resolve();
    },
  };

  function crear(cambios: Partial<ConfiguracionNotificaciones> = {}) {
    config = {
      ...leerConfiguracionNotificaciones({}),
      esperaReintentoMs: 0,
      ...cambios,
    };
    notificador = new Notificador(
      almacen,
      directorio,
      Object.values(canales),
      config,
      new CuotaEnvios(config.cuotas),
      publicador,
    );
  }

  beforeEach(() => {
    publicados = [];
    almacen = new AlmacenMemoria();
    directorio = new DirectorioFalso();
    directorio.contactos.set(USUARIO, {
      correo: 'ana@correo.com',
      telefono: '+573001234567',
    });
    canales = {
      sms: new CanalFalso('sms'),
      whatsapp: new CanalFalso('whatsapp'),
      correo: new CanalFalso('correo'),
      telegram: new CanalFalso('telegram'),
    };
    crear();
  });

  async function avisos(destinatario = USUARIO) {
    return (
      await almacen.listar(destinatario, {
        pagina: 1,
        tamano: 50,
        soloNoLeidas: false,
      })
    ).items;
  }

  it('sin preferencias envía por correo y guarda el aviso', async () => {
    const r = await notificador.procesar(ejecutada());
    expect(r).toEqual({ tipo: 'notificado', avisos: 1, duplicados: 0 });
    expect(canales.correo.enviados).toHaveLength(1);
    expect(canales.correo.enviados[0].destino).toBe('ana@correo.com');
    expect(canales.correo.enviados[0].asunto).toBe(
      'Acciones UD: Orden ejecutada: AAPL',
    );
    const [a] = await avisos();
    expect(a.codigo).toBe('ORDEN_EJECUTADA');
    expect(a.entregas).toEqual([
      expect.objectContaining({
        canal: 'correo',
        estado: 'enviado',
        proveedorId: 'correo-1',
        intentos: 1,
      }),
    ]);
    // Se publica para el toast con las entregas ya hechas y sin datos internos.
    expect(publicados).toHaveLength(1);
    expect(publicados[0].usuario).toBe(USUARIO);
    expect(publicados[0].n).toMatchObject({
      codigo: 'ORDEN_EJECUTADA',
      enlace: '/app/acciones/AAPL',
      entregas: [{ canal: 'correo', estado: 'enviado' }],
    });
    expect(publicados[0].n).not.toHaveProperty('eventId');
    // El contacto que trajo ms01 queda en la réplica: no se vuelve a pedir.
    await notificador.procesar(ejecutada());
    expect(directorio.consultas).toBe(1);
  });

  it('un evento repetido no envía dos veces', async () => {
    const evento = ejecutada();
    await notificador.procesar(evento);
    const r = await notificador.procesar(evento);
    expect(r).toEqual({ tipo: 'notificado', avisos: 0, duplicados: 1 });
    expect(canales.correo.enviados).toHaveLength(1);
    expect(publicados).toHaveLength(1);
    expect(await avisos()).toHaveLength(1);
  });

  it('respeta las preferencias de E02 (canales y eventos apagados)', async () => {
    directorio.chats.set(USUARIO, '777');
    await notificador.procesar(
      preferencias(USUARIO, [
        { evento: 'ORDEN_EJECUTADA', canales: ['WHATSAPP', 'TELEGRAM'] },
        { evento: 'ORDEN_CANCELADA', canales: [] },
      ]),
    );
    await notificador.procesar(ejecutada());
    expect(canales.whatsapp.enviados[0].destino).toBe('+573001234567');
    expect(canales.telegram.enviados[0].destino).toBe('777');
    expect(canales.correo.enviados).toHaveLength(0);

    // Evento apagado: no sale por ningún canal, pero queda en el historial.
    await notificador.procesar(
      ev('OrdenCancelada', {
        ordenId: ORDEN,
        usuarioId: USUARIO,
        ticker: 'AAPL',
        lado: 'COMPRA',
        motivo: 'USUARIO',
        cantidadEjecutada: '0',
      }),
    );
    const lista = await avisos();
    expect(lista).toHaveLength(2);
    expect(lista.find((n) => n.codigo === 'ORDEN_CANCELADA')?.entregas).toEqual(
      [],
    );
  });

  it('un E02 viejo que llega tarde no pisa uno nuevo', async () => {
    await notificador.procesar(
      preferencias(
        USUARIO,
        [{ evento: 'ORDEN_EJECUTADA', canales: ['SMS'] }],
        [],
        '2026-11-09T12:00:00Z',
      ),
    );
    await notificador.procesar(
      preferencias(
        USUARIO,
        [{ evento: 'ORDEN_EJECUTADA', canales: ['EMAIL'] }],
        [],
        '2026-11-09T11:00:00Z',
      ),
    );
    await notificador.procesar(ejecutada());
    expect(canales.sms.enviados).toHaveLength(1);
    expect(canales.correo.enviados).toHaveLength(0);
  });

  it('sin contacto ni vínculo, las entregas quedan omitidas', async () => {
    directorio.contactos.clear();
    await notificador.procesar(
      preferencias(USUARIO, [
        { evento: 'ORDEN_EJECUTADA', canales: ['EMAIL', 'SMS', 'TELEGRAM'] },
      ]),
    );
    await notificador.procesar(ejecutada());
    const [a] = await avisos();
    expect(a.entregas.map((e) => [e.canal, e.estado, e.detalle])).toEqual([
      ['correo', 'omitido', 'sin_correo'],
      ['sms', 'omitido', 'sin_telefono'],
      ['telegram', 'omitido', 'sin_vinculo'],
    ]);
  });

  it('si ms01 no responde, falla antes de crear el aviso (se reintenta)', async () => {
    directorio.caido = true;
    const evento = ejecutada();
    await expect(notificador.procesar(evento)).rejects.toThrow(
      DirectorioNoDisponibleError,
    );
    expect(await avisos()).toHaveLength(0);
    directorio.caido = false;
    await notificador.procesar(evento);
    expect(canales.correo.enviados).toHaveLength(1);
  });

  it('reintenta el proveedor y registra la falla definitiva', async () => {
    canales.correo.fallas = 1;
    await notificador.procesar(ejecutada());
    expect((await avisos())[0].entregas[0]).toMatchObject({
      estado: 'enviado',
      intentos: 2,
    });

    canales.correo.fallas = 5;
    await notificador.procesar(ejecutada());
    const fallida = (await avisos()).find(
      (n) => n.entregas[0].estado === 'fallido',
    );
    expect(fallida?.entregas[0]).toMatchObject({
      detalle: 'proveedor:21608',
      intentos: 3,
    });
  });

  it('el administrador reintenta solo los canales fallidos', async () => {
    canales.correo.fallas = 5;
    await notificador.procesar(ejecutada());
    const [fallida] = await almacen.fallidos(1, 10).then((p) => p.items);
    expect(fallida.entregas[0].estado).toBe('fallido');

    canales.correo.fallas = 0;
    const r = await notificador.reintentar(fallida.id);
    expect(r?.entregas[0]).toMatchObject({ estado: 'enviado', intentos: 4 });
    expect(canales.correo.enviados.at(-1)?.asunto).toBe(
      `Acciones UD: ${fallida.titulo}`,
    );
    expect((await almacen.fallidos(1, 10)).total).toBe(0);

    // Sin fallidos no envía nada; un id que no existe da undefined.
    const enviados = canales.correo.enviados.length;
    await notificador.reintentar(fallida.id);
    expect(canales.correo.enviados).toHaveLength(enviados);
    expect(await notificador.reintentar('no-existe')).toBeUndefined();
  });

  it('reintenta una alarma técnica con los destinos del equipo', async () => {
    crear({
      destinosAlarmas: [{ canal: 'correo', destino: 'ops@accionesud.online' }],
    });
    canales.correo.fallas = 5;
    await notificador.procesar(
      ev('AlarmaTecnica', { componente: 'ms05', mensaje: 'Alpaca 503' }),
    );
    const [alarma] = (await almacen.fallidos(1, 10)).items;
    canales.correo.fallas = 0;
    const r = await notificador.reintentar(alarma.id);
    expect(r?.entregas[0].estado).toBe('enviado');
    expect(canales.correo.enviados.at(-1)?.destino).toBe(
      'ops@accionesud.online',
    );
  });

  it('canal sin configuración o sin adaptador → fallido sin reintentos', async () => {
    canales.correo.fallas = 1;
    canales.correo.error = new CanalNoConfiguradoError('correo', 'sin clave');
    await notificador.procesar(ejecutada());
    expect((await avisos())[0].entregas[0]).toMatchObject({
      estado: 'fallido',
      detalle: 'canal_no_configurado',
      intentos: 1,
    });

    notificador = new Notificador(
      almacen,
      directorio,
      [],
      config,
      new CuotaEnvios(config.cuotas),
      publicador,
    );
    await notificador.procesar(ejecutada());
    expect(
      (await avisos()).some(
        (n) => n.entregas[0]?.detalle === 'canal_no_disponible',
      ),
    ).toBe(true);
  });

  it('la cuota del canal omite lo que sobra', async () => {
    crear({ cuotas: { sms: 0, whatsapp: 0, correo: 1, telegram: 0 } });
    await notificador.procesar(ejecutada());
    await notificador.procesar(ejecutada());
    expect(canales.correo.enviados).toHaveLength(1);
    const estados = (await avisos()).map((n) => n.entregas[0].detalle);
    expect(estados).toContain('cuota');
  });

  it('estados sin evento propio solo van al centro de notificaciones', async () => {
    const r = await notificador.procesar(
      ev('OrdenEstadoCambiado', {
        ordenId: ORDEN,
        usuarioId: USUARIO,
        ticker: 'AAPL',
        lado: 'COMPRA',
        estadoNuevo: 'ENVIADA',
      }),
    );
    expect(r).toMatchObject({ avisos: 1 });
    expect(canales.correo.enviados).toHaveLength(0);
    expect(
      await notificador.procesar(
        ev('OrdenEstadoCambiado', {
          ordenId: ORDEN,
          usuarioId: USUARIO,
          ticker: 'AAPL',
          lado: 'COMPRA',
          estadoNuevo: 'EN_EJECUCION',
        }),
      ),
    ).toEqual({ tipo: 'ignorado' });
  });

  it('la restricción y su levantamiento van siempre por correo, aunque haya apagado los avisos', async () => {
    await notificador.procesar(
      preferencias(USUARIO, [{ evento: 'ORDEN_RECHAZADA', canales: [] }]),
    );
    const restringido = ev('UsuarioRestringido', {
      usuarioId: USUARIO,
      motivo: 'Volumen anómalo',
      horas: 2,
      venceEn: '2026-11-09T16:31:02Z',
    });
    expect(await notificador.procesar(restringido)).toMatchObject({
      avisos: 1,
    });
    // Repetido (reentrega de RabbitMQ): no vuelve a enviar.
    expect(await notificador.procesar(restringido)).toMatchObject({
      avisos: 0,
      duplicados: 1,
    });
    expect(
      await notificador.procesar(
        ev('RestriccionLevantada', { usuarioId: USUARIO }),
      ),
    ).toMatchObject({ avisos: 1 });
    expect(canales.correo.enviados).toHaveLength(2);
    expect(canales.correo.enviados[0].asunto).toBe(
      'Acciones UD: Sus operaciones fueron restringidas',
    );
    expect(canales.sms.enviados).toHaveLength(0);
    expect((await avisos()).map((a) => a.codigo).sort()).toEqual([
      'RESTRICCION',
      'RESTRICCION_LEVANTADA',
    ]);
  });

  it('el pago de comisiones va al comisionista por correo y al centro', async () => {
    await notificador.procesar(
      preferencias(USUARIO, [{ evento: 'SALDO_ACTUALIZADO', canales: [] }]),
    );
    const pago = ev('ComisionistaLiquidado', {
      liquidacionId: ORDEN,
      usuarioId: USUARIO,
      comisionistaId: USUARIO,
      total: '16.00',
      moneda: 'USD',
      comisiones: 2,
      periodoDesde: '2026-11-10',
      periodoHasta: '2026-11-27',
      fechaPago: '2026-11-28',
      referencia: 'TRF-0042',
    });
    expect(await notificador.procesar(pago)).toMatchObject({ avisos: 1 });
    expect(await notificador.procesar(pago)).toMatchObject({
      avisos: 0,
      duplicados: 1,
    });
    expect(canales.correo.enviados).toHaveLength(1);
    expect(canales.correo.enviados[0].asunto).toBe(
      'Acciones UD: Pago de comisiones por US$ 16,00',
    );
    expect(canales.sms.enviados).toHaveLength(0);
    const [aviso] = await avisos();
    expect(aviso.codigo).toBe('LIQUIDACION_COMISIONES');
    expect(aviso.enlace).toBe('/asesor/liquidaciones');
  });

  it('del cambio de estado de ms01 solo avisa el que hizo un administrador', async () => {
    const actor = { actorId: OTRO, motivo: 'Revisión manual' };
    expect(
      await notificador.procesar(
        ev('UsuarioEstadoCambiado', {
          usuarioId: USUARIO,
          estadoAnterior: 'ACTIVO',
          estadoNuevo: 'OPERACIONES_RESTRINGIDAS',
          actorId: null,
        }),
      ),
    ).toEqual({ tipo: 'ignorado' });
    expect(
      await notificador.procesar(
        ev('UsuarioEstadoCambiado', {
          usuarioId: USUARIO,
          estadoAnterior: 'ACTIVO',
          estadoNuevo: 'OPERACIONES_RESTRINGIDAS',
          ...actor,
        }),
      ),
    ).toMatchObject({ avisos: 1 });
    expect(canales.correo.enviados[0].texto).toContain('Revisión manual');
    const cambio = (anterior: string, nuevo: string) =>
      cambioDeEstado(
        ev('UsuarioEstadoCambiado', {
          usuarioId: USUARIO,
          estadoAnterior: anterior,
          estadoNuevo: nuevo,
          ...actor,
        }),
        'America/Bogota',
      )?.codigo;
    expect(cambio('OPERACIONES_RESTRINGIDAS', 'ACTIVO')).toBe(
      'RESTRICCION_LEVANTADA',
    );
    expect(cambio('ACTIVO', 'INACTIVO')).toBeUndefined();
    expect(cambio('OPERACIONES_RESTRINGIDAS', 'INACTIVO')).toBeUndefined();
    expect(
      cambio('OPERACIONES_RESTRINGIDAS', 'OPERACIONES_RESTRINGIDAS'),
    ).toBeUndefined();
  });

  it('la cuenta rechazada va siempre por correo y por los canales de saldo', async () => {
    await notificador.procesar(
      preferencias(USUARIO, [
        { evento: 'SALDO_ACTUALIZADO', canales: ['SMS'] },
      ]),
    );
    const r = await notificador.procesar(
      ev('CuentaBrokerCreada', {
        usuarioId: USUARIO,
        cuentaExternaId: null,
        estado: 'REJECTED',
        motivo: 'state must contain only alphanumeric',
        campos: ['direccion.departamento'],
        interno: false,
      }),
    );
    expect(r).toMatchObject({ avisos: 1 });
    expect(canales.correo.enviados).toHaveLength(1);
    expect(canales.sms.enviados).toHaveLength(1);
    expect((await avisos())[0].codigo).toBe('CUENTA_BROKER');
    expect(
      await notificador.procesar(
        ev('CuentaBrokerCreada', {
          usuarioId: USUARIO,
          cuentaExternaId: 'acc',
          estado: 'ACTIVE',
        }),
      ),
    ).toEqual({ tipo: 'ignorado' });
  });

  it('rechazo, saldo y alerta van al usuario según su evento', async () => {
    await notificador.procesar(
      ev('OrdenRechazada', {
        ordenId: ORDEN,
        usuarioId: USUARIO,
        ticker: 'AAPL',
        lado: 'COMPRA',
        origen: 'BROKER',
        motivo: 'x',
      }),
    );
    await notificador.procesar(
      ev('SaldoActualizado', {
        usuarioId: USUARIO,
        tipoMovimiento: 'DEPOSITO',
        monto: '10',
        disponible: '10',
      }),
    );
    expect(
      await notificador.procesar(
        ev('SaldoActualizado', {
          usuarioId: USUARIO,
          tipoMovimiento: 'RESERVA',
          monto: '-10',
          disponible: '0',
        }),
      ),
    ).toEqual({ tipo: 'ignorado' });
    await notificador.procesar(
      ev('AlertaDisparada', {
        usuarioId: USUARIO,
        reglaId: crypto.randomUUID(),
        ticker: 'AAPL',
        direccion: 'SOBRE',
        umbral: '1',
        precio: '2',
      }),
    );
    await notificador.procesar(
      ev('TransferenciaRechazada', {
        usuarioId: USUARIO,
        movimientoId: crypto.randomUUID(),
        operacion: 'DEPOSITO',
        monto: '10000',
        motivo: 'maximum number of ACH transfers allowed is 1 per trading day',
      }),
    );
    expect((await avisos()).map((n) => n.codigo).sort()).toEqual([
      'ALERTA_PRECIO',
      'ORDEN_RECHAZADA',
      'SALDO_ACTUALIZADO',
      'SALDO_ACTUALIZADO',
    ]);
    expect(canales.correo.enviados).toHaveLength(4);
  });

  it('mercado y cambio de horario: solo a interesados con canal', async () => {
    directorio.contactos.set(OTRO, { correo: 'otro@correo.com' });
    await notificador.procesar(
      preferencias(
        USUARIO,
        [
          { evento: 'MERCADO_APERTURA', canales: ['SMS'] },
          { evento: 'MERCADO_CIERRE', canales: ['EMAIL', 'SMS'] },
        ],
        ['NYSE'],
      ),
    );
    await notificador.procesar(
      preferencias(
        OTRO,
        [{ evento: 'MERCADO_APERTURA', canales: [] }],
        ['NYSE'],
      ),
    );
    const abierto = await notificador.procesar(
      ev('MercadoAbierto', { mercadoCodigo: 'NYSE' }),
    );
    expect(abierto).toMatchObject({ avisos: 1 });
    expect(canales.sms.enviados).toHaveLength(1);

    const horario = await notificador.procesar(
      ev('HorarioMercadoCambiado', {
        mercadoCodigo: 'NYSE',
        fecha: '2026-11-26',
        abreAnterior: '09:30',
        cierraAnterior: '16:00',
      }),
    );
    expect(horario).toMatchObject({ avisos: 1 });
    // Unión de canales de apertura y cierre, sin repetir SMS.
    expect(canales.sms.enviados).toHaveLength(2);
    expect(canales.correo.enviados).toHaveLength(1);

    expect(
      await notificador.procesar(
        ev('MercadoCerrado', { mercadoCodigo: 'LSE' }),
      ),
    ).toEqual({ tipo: 'notificado', avisos: 0, duplicados: 0 });
    await expect(
      notificador.procesar(ev('MercadoCerrado', {})),
    ).rejects.toThrow('falta mercadoCodigo');
  });

  it('alarmas técnicas al equipo configurado', async () => {
    crear({
      destinosAlarmas: [
        { canal: 'correo', destino: 'ops@accionesud.online' },
        { canal: 'telegram', destino: '-100123' },
      ],
    });
    await notificador.procesar(
      ev('AlarmaTecnica', {
        componente: 'ms05',
        nivel: 'CRITICA',
        mensaje: 'Alpaca 503',
      }),
    );
    expect(canales.correo.enviados[0].destino).toBe('ops@accionesud.online');
    expect(canales.telegram.enviados[0].destino).toBe('-100123');
    expect(await avisos(EQUIPO_TECNICO)).toHaveLength(1);
    expect(publicados).toHaveLength(0);

    crear();
    const r = await notificador.procesar(
      ev('AlarmaTecnica', { componente: 'ms05', mensaje: 'otra' }),
    );
    expect(r).toMatchObject({ avisos: 1 });
  });

  it('UsuarioRegistrado guarda el contacto y da la bienvenida por correo', async () => {
    directorio.contactos.clear();
    await notificador.procesar(
      ev('UsuarioRegistrado', {
        usuarioId: OTRO,
        correo: 'nuevo@correo.com',
        nombre: 'Luis',
        telefono: '+573009998877',
      }),
    );
    expect(canales.correo.enviados[0]).toMatchObject({
      destino: 'nuevo@correo.com',
      asunto: 'Acciones UD: Bienvenido a Acciones UD',
    });
    expect(await almacen.contacto(OTRO)).toMatchObject({
      telefono: '+573009998877',
    });
    expect(directorio.consultas).toBe(0);
  });

  it('ignora los eventos que no notifica', async () => {
    expect(await notificador.procesar(ev('OrdenLista', {}))).toEqual({
      tipo: 'ignorado',
    });
  });

  it('esperar no bloquea con 0 ms', async () => {
    await expect(esperar(0)).resolves.toBeUndefined();
    await expect(esperar(1)).resolves.toBeUndefined();
  });

  describe('fraude y anomalías (S7-08)', () => {
    beforeEach(() => {
      directorio.personal_ = {
        OFICIAL_CUMPLIMIENTO: [{ usuarioId: OFICIAL, correo: 'oficial@ud.co' }],
        // El oficial también es administrador: recibe un solo aviso.
        ADMINISTRADOR: [
          { usuarioId: ADMIN, correo: 'admin@ud.co' },
          { usuarioId: OFICIAL, correo: 'oficial@ud.co' },
        ],
        JUNTA_DIRECTIVA: [{ usuarioId: JUNTA }],
      };
    });

    const anomalia = (restringido: boolean) =>
      ev('AnomaliaDetectada', {
        usuarioId: USUARIO,
        anomaliaId: CASO,
        regla: 'ORDEN_MONTO_ELEVADO',
        nombreRegla: 'Orden de monto elevado',
        explicacion:
          'Creó una orden por 30,000.00 USD; el umbral es 25,000.00 USD.',
        restringido,
      });

    it('la anomalía avisa al usuario y al personal con su enlace', async () => {
      const evento = anomalia(false);
      expect(await notificador.procesar(evento)).toMatchObject({
        avisos: 3,
        duplicados: 0,
      });
      const [usuario] = await avisos();
      expect(usuario.codigo).toBe('ACTIVIDAD_INUSUAL');
      expect(usuario.texto).toContain('puede seguir operando');
      expect(usuario.texto).not.toContain('30,000');
      const [oficial] = await avisos(OFICIAL);
      expect(oficial).toMatchObject({
        codigo: 'ANOMALIA_DETECTADA',
        titulo: 'Anomalía: Orden de monto elevado',
        enlace: '/cumplimiento/alertas',
      });
      expect(oficial.texto).toContain('30,000.00 USD');
      expect((await avisos(ADMIN))[0].enlace).toBe('/admin/casos-fraude');
      expect(await avisos(JUNTA)).toHaveLength(0);
      expect(canales.correo.enviados.map((e) => e.destino).sort()).toEqual([
        'admin@ud.co',
        'ana@correo.com',
        'oficial@ud.co',
      ]);
      // Repetido: nada nuevo.
      expect(await notificador.procesar(evento)).toMatchObject({
        avisos: 0,
        duplicados: 3,
      });
    });

    it('si la anomalía restringió, al usuario solo le deja el aviso en el centro', async () => {
      await notificador.procesar(anomalia(true));
      const [usuario] = await avisos();
      expect(usuario.texto).toContain('quedaron restringidas');
      expect(usuario.entregas).toEqual([]);
      expect(canales.correo.enviados.map((e) => e.destino)).not.toContain(
        'ana@correo.com',
      );
    });

    const caso = (datos: Record<string, unknown>) =>
      ev('CasoFraudeActualizado', {
        casoId: CASO,
        numero: 7,
        usuarioId: USUARIO,
        numeroDocumento: '1012345678',
        origen: 'AUTOMATICO',
        resumen: 'Apertura automática (2 anomalías en 7 días).',
        accion: 'APERTURA',
        estado: 'ABIERTO',
        fraudulento: false,
        ...datos,
      });

    it('la apertura de un caso avisa al oficial y al administrador, no a la junta', async () => {
      expect(await notificador.procesar(caso({}))).toMatchObject({
        avisos: 2,
      });
      const [oficial] = await avisos(OFICIAL);
      expect(oficial).toMatchObject({
        codigo: 'CASO_FRAUDE',
        titulo: 'Caso de fraude 7 abierto',
        enlace: `/cumplimiento/casos-fraude/${CASO}`,
      });
      expect(oficial.texto).toContain('automáticamente');
      expect(oficial.texto).toContain('cédula 1012345678');
      expect((await avisos(ADMIN))[0].enlace).toBe(
        `/admin/casos-fraude/${CASO}`,
      );
      expect(await avisos(JUNTA)).toHaveLength(0);
    });

    it('confirmar el fraude avisa también a la junta, salvo a quien lo hizo', async () => {
      const r = await notificador.procesar(
        caso({
          accion: 'CAMBIO_ESTADO',
          estado: 'CONFIRMADO',
          estadoAnterior: 'EN_INVESTIGACION',
          fraudulento: true,
          actorId: OFICIAL,
          numeroDocumento: undefined,
        }),
      );
      expect(r).toMatchObject({ avisos: 2 });
      expect(await avisos(OFICIAL)).toHaveLength(0);
      const [junta] = await avisos(JUNTA);
      expect(junta.titulo).toBe('Caso de fraude 7: confirmado como fraude');
      expect(junta.enlace).toBe(`/junta/casos-fraude/${CASO}`);
      expect(junta.texto).toContain(`el usuario ${USUARIO}`);
      expect(junta.texto).toContain('marcado como fraudulento');
      // La junta no tiene correo: queda en su centro con la entrega omitida.
      expect(junta.entregas[0]).toMatchObject({
        estado: 'omitido',
        detalle: 'sin_correo',
      });
    });

    it('las notas y las anomalías vinculadas no generan aviso', async () => {
      expect(await notificador.procesar(caso({ accion: 'NOTA' }))).toEqual({
        tipo: 'ignorado',
      });
      expect(
        await notificador.procesar(caso({ accion: 'ANOMALIA_VINCULADA' })),
      ).toEqual({ tipo: 'ignorado' });
    });

    it('sin personal con el rol no falla', async () => {
      directorio.personal_ = {};
      expect(await notificador.procesar(caso({}))).toMatchObject({
        avisos: 0,
      });
    });

    it('la restricción por fraude explica que no vence', async () => {
      await notificador.procesar(
        ev('UsuarioRestringido', {
          usuarioId: USUARIO,
          motivo: 'Fraude confirmado (caso 7): lavado',
          origen: 'FRAUDE',
        }),
      );
      const [r] = await avisos();
      expect(r.texto).toContain('no tiene fecha de vencimiento');
    });
  });
});
