import { leerConfiguracionNotificaciones } from './configuracion.js';
import {
  type CanalAmqp,
  type ConexionAmqp,
  ConsumidorEventos,
  type MensajeAmqp,
  conectarAmqp,
} from './consumidor.js';
import { sobre } from './eventos-prueba.js';
import { EventoInvalidoError } from './eventos.js';
import type { Notificador, ResultadoEvento } from './notificador.js';

class CanalFalso implements CanalAmqp {
  acks: MensajeAmqp[] = [];
  nacks: { m: MensajeAmqp; reencolar: boolean }[] = [];
  alRecibir?: (m: MensajeAmqp | null) => void;
  colaRevisada?: string;
  prefetchPedido?: number;

  prefetch(n: number) {
    this.prefetchPedido = n;
    return Promise.resolve();
  }
  checkQueue(cola: string) {
    this.colaRevisada = cola;
    return Promise.resolve();
  }
  consume(_cola: string, alRecibir: (m: MensajeAmqp | null) => void) {
    this.alRecibir = alRecibir;
    return Promise.resolve();
  }
  ack(m: MensajeAmqp) {
    this.acks.push(m);
  }
  nack(m: MensajeAmqp, _todos: boolean, reencolar: boolean) {
    this.nacks.push({ m, reencolar });
  }
}

class ConexionFalsa implements ConexionAmqp {
  manejadores: Record<string, (e?: Error) => void> = {};
  cerrada = false;
  constructor(readonly canal: CanalFalso) {}
  createChannel() {
    return Promise.resolve(this.canal);
  }
  on(evento: 'close' | 'error', manejador: (e?: Error) => void) {
    this.manejadores[evento] = manejador;
    return this;
  }
  close() {
    this.cerrada = true;
    return Promise.resolve();
  }
}

function mensaje(cuerpo: unknown): MensajeAmqp {
  return {
    content: Buffer.from(
      typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
    ),
    properties: { messageId: 'm-1' },
  };
}

describe('ConsumidorEventos', () => {
  const config = {
    ...leerConfiguracionNotificaciones({
      RABBITMQ_URL_SOPORTE: 'amqp://ms08:x@inf02:5672/%2Fsoporte',
    }),
    esperaReintentoMs: 0,
  };
  let canal: CanalFalso;
  let procesar: ReturnType<
    typeof vi.fn<(e: unknown) => Promise<ResultadoEvento>>
  >;
  let consumidor: ConsumidorEventos;
  let conexion: ConexionFalsa;

  beforeEach(() => {
    canal = new CanalFalso();
    conexion = new ConexionFalsa(canal);
    procesar = vi.fn<(e: unknown) => Promise<ResultadoEvento>>();
    consumidor = new ConsumidorEventos(
      config,
      { procesar } as unknown as Notificador,
      () => Promise.resolve(conexion),
    );
  });

  afterEach(async () => {
    await consumidor.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('se conecta, revisa la cola y confirma lo procesado', async () => {
    procesar.mockResolvedValue({
      tipo: 'notificado',
      avisos: 1,
      duplicados: 0,
    });
    await consumidor.iniciar();
    expect(canal.colaRevisada).toBe('ms08.eventos');
    expect(canal.prefetchPedido).toBe(10);
    const m = mensaje(sobre('OrdenEjecutada'));
    await consumidor.manejar(canal, m);
    expect(canal.acks).toEqual([m]);
  });

  it('confirma también lo que ignora o solo replica', async () => {
    procesar.mockResolvedValueOnce({ tipo: 'ignorado' });
    procesar.mockResolvedValueOnce({ tipo: 'replicado' });
    await consumidor.manejar(canal, mensaje(sobre('OrdenLista')));
    await consumidor.manejar(canal, mensaje(sobre('PreferenciasActualizadas')));
    expect(canal.acks).toHaveLength(2);
  });

  it('un cuerpo que no es evento va a la DLQ sin reintentos', async () => {
    await consumidor.manejar(canal, mensaje('no es json'));
    expect(canal.nacks).toEqual([{ m: expect.anything(), reencolar: false }]);
    expect(procesar).not.toHaveBeenCalled();
  });

  it('un evento con datos inválidos va a la DLQ sin reintentos', async () => {
    procesar.mockRejectedValue(new EventoInvalidoError('falta ticker'));
    await consumidor.manejar(canal, mensaje(sobre('OrdenEjecutada')));
    expect(procesar).toHaveBeenCalledTimes(1);
    expect(canal.nacks).toHaveLength(1);
  });

  it('reintenta las fallas de infraestructura y luego manda a la DLQ', async () => {
    procesar.mockRejectedValue(new Error('db03 no responde'));
    await consumidor.manejar(canal, mensaje(sobre('OrdenEjecutada')));
    expect(procesar).toHaveBeenCalledTimes(3);
    expect(canal.nacks[0].reencolar).toBe(false);

    procesar.mockReset();
    procesar
      .mockRejectedValueOnce(new Error('pasajero'))
      .mockResolvedValueOnce({ tipo: 'replicado' });
    await consumidor.manejar(canal, mensaje(sobre('OrdenEjecutada')));
    expect(canal.acks).toHaveLength(1);
  });

  it('se reconecta si la conexión se cae o el consumidor se cancela', async () => {
    vi.useFakeTimers();
    await consumidor.iniciar();
    const conexiones: ConexionFalsa[] = [];
    const conectar = vi.fn(() => {
      const c = new ConexionFalsa(new CanalFalso());
      conexiones.push(c);
      return Promise.resolve(c);
    });
    consumidor = new ConsumidorEventos(
      config,
      { procesar } as unknown as Notificador,
      conectar,
    );
    await consumidor.iniciar();
    conexiones[0].manejadores.close();
    conexiones[0].manejadores.error(new Error('x'));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(conectar).toHaveBeenCalledTimes(2);

    await consumidor.manejar(conexiones[1].canal, null);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(conectar).toHaveBeenCalledTimes(3);
  });

  it('si no puede conectar, lo intenta de nuevo', async () => {
    vi.useFakeTimers();
    const conectar = vi
      .fn<() => Promise<ConexionAmqp>>()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue(conexion);
    consumidor = new ConsumidorEventos(
      config,
      { procesar } as unknown as Notificador,
      conectar,
    );
    consumidor.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(conectar).toHaveBeenCalledTimes(2);
    await consumidor.onApplicationShutdown();
    expect(conexion.cerrada).toBe(true);
  });

  it('sin URL de inf02 no consume', () => {
    const conectar = vi.fn();
    consumidor = new ConsumidorEventos(
      leerConfiguracionNotificaciones({}),
      { procesar } as unknown as Notificador,
      conectar,
    );
    consumidor.onApplicationBootstrap();
    expect(conectar).not.toHaveBeenCalled();
  });

  it('el conector real es una función', () => {
    expect(typeof conectarAmqp).toBe('function');
  });
});
