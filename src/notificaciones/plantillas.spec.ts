import { leerEvento } from './eventos.js';
import { USUARIO, sobre } from './eventos-prueba.js';
import {
  alarmaTecnica,
  alertaDisparada,
  bienvenida,
  cuentaBrokerRechazada,
  correoAviso,
  horarioCambiado,
  mercado,
  ordenCancelada,
  ordenEjecutada,
  ordenEstado,
  ordenRechazada,
  restriccion,
  restriccionLevantada,
  comisionistaLiquidado,
  saldoActualizado,
  transferenciaRechazada,
} from './plantillas.js';

const ZONA = 'America/Bogota';
const ORDEN = 'c3a1b2d4-0000-4000-8000-000000000001';

function ev(tipo: string, datos: Record<string, unknown>) {
  return leerEvento(JSON.stringify(sobre(tipo, datos)));
}

const orden = {
  ordenId: ORDEN,
  usuarioId: USUARIO,
  ticker: 'AAPL',
  lado: 'COMPRA',
  moneda: 'USD',
};

describe('plantillas', () => {
  it('orden ejecutada completa con total exacto', () => {
    const a = ordenEjecutada(
      ev('OrdenEjecutada', {
        ...orden,
        cantidadEjecutada: '10',
        precioEjecucion: '228.41',
        cantidadPendiente: '0',
        ejecutadaEn: '2026-11-09T14:31:02Z',
      }),
      ZONA,
    );
    expect(a.codigo).toBe('ORDEN_EJECUTADA');
    expect(a.titulo).toBe('Orden ejecutada: AAPL');
    expect(a.texto).toContain(
      'Su orden de compra de 10 AAPL se ejecutó a US$ 228,41 por acción (US$ 2.284,10)',
    );
    expect(a.texto.startsWith('Acciones UD: ')).toBe(true);
    expect(a.enlace).toBe('/app/acciones/AAPL');
    expect(a.asunto).toBe('Acciones UD: Orden ejecutada: AAPL');
    expect(a.html).toContain('Ver en Acciones UD');
  });

  it('ejecución parcial con lo pendiente', () => {
    const a = ordenEjecutada(
      ev('OrdenEjecucionParcial', {
        ...orden,
        lado: 'VENTA',
        cantidadEjecutada: '4',
        precioEjecucion: '100',
        cantidadPendiente: '6',
      }),
      ZONA,
    );
    expect(a.titulo).toBe('Ejecución parcial de AAPL');
    expect(a.texto).toContain('orden de venta de AAPL se ejecutó en parte');
    expect(a.texto).toContain('Quedan 6 acciones pendientes');
  });

  it('rechazo del bróker y falla de envío', () => {
    const bróker = ordenRechazada(
      ev('OrdenRechazada', {
        ...orden,
        origen: 'BROKER',
        motivo: 'fondos insuficientes en el bróker',
      }),
    );
    expect(bróker.texto).toContain(
      'El bróker rechazó su orden de compra de AAPL: fondos insuficientes en el bróker',
    );
    expect(bróker.texto).toContain('volvió a su saldo disponible');
    const envio = ordenRechazada(
      ev('OrdenRechazada', {
        ...orden,
        lado: 'VENTA',
        origen: 'ENVIO',
        motivo: 'timeout',
      }),
    );
    expect(envio.texto).toContain('No pudimos enviar su orden de venta');
    expect(envio.texto).toContain('Detalle: timeout');
    expect(envio.texto).toContain('siguen disponibles');
  });

  it('cancelación por vencimiento con ejecución parcial', () => {
    const a = ordenCancelada(
      ev('OrdenCancelada', {
        ...orden,
        motivo: 'VENCIMIENTO',
        cantidadEjecutada: '2',
      }),
    );
    expect(a.titulo).toBe('Orden vencida: AAPL');
    expect(a.texto).toContain('venció sin ejecutarse');
    expect(a.texto).toContain('Alcanzaron a ejecutarse 2 acciones');
  });

  it('cancelación con motivo desconocido', () => {
    const a = ordenCancelada(
      ev('OrdenCancelada', { ...orden, lado: 'VENTA', motivo: 'OTRO' }),
    );
    expect(a.titulo).toBe('Orden cancelada: AAPL');
    expect(a.texto).toContain('fue cancelada (OTRO)');
    expect(a.texto).not.toContain('saldo apartado');
  });

  it('estados sin evento propio, el resto se ignora', () => {
    expect(
      ordenEstado(
        ev('OrdenEstadoCambiado', { ...orden, estadoNuevo: 'ENVIADA' }),
      )?.titulo,
    ).toBe('Orden de AAPL: enviada');
    const detenida = ordenEstado(
      ev('OrdenEstadoCambiado', {
        ...orden,
        estadoNuevo: 'DETENIDA',
        motivo: 'patrón inusual',
      }),
    );
    expect(detenida?.texto).toContain('Motivo: patrón inusual');
    expect(
      ordenEstado(
        ev('OrdenEstadoCambiado', { ...orden, estadoNuevo: 'EN_REVISION' }),
      )?.titulo,
    ).toBe('Orden de AAPL: en revisión');
    expect(
      ordenEstado(
        ev('OrdenEstadoCambiado', { ...orden, estadoNuevo: 'EJECUTADA' }),
      ),
    ).toBeNull();
  });

  it('saldo: depósitos y retiros, sin reservas', () => {
    const base = {
      usuarioId: USUARIO,
      disponible: '1650.00',
      moneda: 'USD',
    };
    const dep = saldoActualizado(
      ev('SaldoActualizado', {
        ...base,
        tipoMovimiento: 'DEPOSITO',
        monto: '150.00',
      }),
    );
    expect(dep?.titulo).toBe('Depósito de US$ 150,00');
    expect(dep?.texto).toContain('Saldo disponible: US$ 1.650,00');
    const ret = saldoActualizado(
      ev('SaldoActualizado', {
        ...base,
        tipoMovimiento: 'RETIRO',
        monto: '-20',
      }),
    );
    expect(ret?.texto).toContain('Se procesó un retiro de US$ 20,00');
    expect(
      saldoActualizado(
        ev('SaldoActualizado', {
          ...base,
          tipoMovimiento: 'RESERVA',
          monto: '-5',
        }),
      ),
    ).toBeNull();
  });

  it('apertura y cierre de mercado', () => {
    const abre = mercado(
      ev('MercadoAbierto', {
        mercadoCodigo: 'NASDAQ',
        cierraEn: '2026-11-09T21:00:00Z',
        especial: 'MEDIA_JORNADA',
      }),
      ZONA,
    );
    expect(abre.codigo).toBe('MERCADO_APERTURA');
    expect(abre.texto).toContain('NASDAQ abrió. Cierra el');
    expect(abre.texto).toContain('Sesión especial: MEDIA_JORNADA');
    const cierra = mercado(
      ev('MercadoCerrado', {
        mercadoCodigo: 'NASDAQ',
        proximaApertura: '2026-11-10T14:30:00Z',
      }),
      ZONA,
    );
    expect(cierra.codigo).toBe('MERCADO_CIERRE');
    expect(cierra.texto).toContain('Próxima apertura:');
  });

  it('cambio de horario: media jornada y cierre total', () => {
    const media = horarioCambiado(
      ev('HorarioMercadoCambiado', {
        mercadoCodigo: 'NYSE',
        fecha: '2026-11-27',
        tipoHorario: 'MEDIA_JORNADA',
        abreAnterior: '09:30:00',
        cierraAnterior: '16:00:00',
        abreNuevo: '09:30:00',
        cierraNuevo: '13:00:00',
        motivo: 'Día después de Acción de Gracias',
      }),
    );
    expect(media.titulo).toBe('Cambio de horario en NYSE');
    expect(media.texto).toContain(
      'NYSE cambió su horario del viernes, 27 de noviembre de 2026: operará de 9:30 a 13:00',
    );
    expect(media.texto).toContain('antes: de 9:30 a 16:00');
    expect(media.texto).toContain('Tipo de sesión: MEDIA_JORNADA.');
    expect(media.texto).toContain('Motivo: Día después de Acción de Gracias.');
    const cerrado = horarioCambiado(
      ev('HorarioMercadoCambiado', {
        mercadoCodigo: 'NYSE',
        fecha: '2026-11-26',
        abreAnterior: '09:30',
        cierraAnterior: '16:00',
        abreNuevo: null,
        cierraNuevo: null,
      }),
    );
    expect(cerrado.texto).toContain('permanecerá cerrado todo el día');
    const sinAnterior = horarioCambiado(
      ev('HorarioMercadoCambiado', {
        mercadoCodigo: 'NYSE',
        fecha: '2026-11-26',
      }),
    );
    expect(sinAnterior.texto).not.toContain('antes:');
  });

  it('alerta de precio sobre y bajo', () => {
    const sobreUmbral = alertaDisparada(
      ev('AlertaDisparada', {
        usuarioId: USUARIO,
        ticker: 'TSLA',
        direccion: 'SOBRE',
        umbral: '250',
        precio: '251.3',
        recurrente: false,
      }),
    );
    expect(sobreUmbral.titulo).toBe('Alerta de precio: TSLA ≥ US$ 250,00');
    expect(sobreUmbral.texto).toContain('subió por encima de US$ 250,00');
    expect(sobreUmbral.texto).toContain('quedó desactivada');
    const bajo = alertaDisparada(
      ev('AlertaDisparada', {
        usuarioId: USUARIO,
        ticker: 'TSLA',
        direccion: 'BAJO',
        umbral: '200',
        precio: '199',
        recurrente: true,
      }),
    );
    expect(bajo.texto).toContain('bajó por debajo');
    expect(bajo.texto).not.toContain('desactivada');
  });

  it('restricción con plazo: motivo, vencimiento y enlace a la cuenta restringida', () => {
    const a = restriccion(
      ev('UsuarioRestringido', {
        usuarioId: USUARIO,
        motivo: 'Volumen <anómalo> de órdenes',
        origen: 'MANUAL',
        horas: 6,
        venceEn: '2026-11-09T20:31:02Z',
        actorId: ORDEN,
      }),
      ZONA,
    );
    expect(a.codigo).toBe('RESTRICCION');
    expect(a.titulo).toBe('Sus operaciones fueron restringidas');
    expect(a.texto).toContain(
      'Motivo: Volumen <anómalo> de órdenes. La restricción',
    );
    expect(a.texto).toContain(
      'de 6 horas, hasta el 9 de nov de 2026, 3:31 p. m.',
    );
    expect(a.texto).toContain('no crear órdenes nuevas');
    expect(a.enlace).toBe('/cuenta-restringida');
    expect(a.html).toContain('Volumen &lt;anómalo&gt;');
    expect(a.html).toContain('/cuenta-restringida');
  });

  it('restricción sin plazo ni motivo y levantamiento sin nota interna', () => {
    const sinPlazo = restriccion(
      ev('UsuarioEstadoCambiado', {
        usuarioId: USUARIO,
        estadoNuevo: 'OPERACIONES_RESTRINGIDAS',
      }),
      ZONA,
    );
    expect(sinPlazo.texto).not.toContain('Motivo');
    expect(sinPlazo.texto).toContain('Un administrador revisará su caso');
    const levantada = restriccionLevantada(
      ev('RestriccionLevantada', {
        usuarioId: USUARIO,
        motivo: 'nota interna del oficial',
      }),
      ZONA,
    );
    expect(levantada.codigo).toBe('RESTRICCION_LEVANTADA');
    expect(levantada.titulo).toBe('Ya puede volver a operar');
    expect(levantada.texto).toContain('ya puede crear órdenes');
    expect(levantada.texto).not.toContain('nota interna');
    expect(levantada.enlace).toBeUndefined();
  });

  it('pago de comisiones: periodo, total, referencia y sin notas', () => {
    const datos = {
      usuarioId: USUARIO,
      total: '152.4',
      comisiones: 12,
      periodoDesde: '2026-11-01',
      periodoHasta: '2026-11-30',
      fechaPago: '2026-12-01',
      referencia: 'TRF-<0042>',
    };
    const a = comisionistaLiquidado(ev('ComisionistaLiquidado', datos));
    expect(a.codigo).toBe('LIQUIDACION_COMISIONES');
    expect(a.titulo).toContain('152,40');
    expect(a.texto).toContain(
      'del domingo, 1 de noviembre de 2026 al lunes, 30 de noviembre de 2026',
    );
    expect(a.texto).toContain('por 12 comisiones');
    expect(a.texto).toContain('Referencia: TRF-<0042>.');
    expect(a.html).toContain('TRF-&lt;0042&gt;');
    expect(a.enlace).toBe('/asesor/liquidaciones');
    const unDia = comisionistaLiquidado(
      ev('ComisionistaLiquidado', {
        ...datos,
        periodoDesde: '2026-11-30',
        comisiones: 1,
      }),
    );
    expect(unDia.texto).toContain(
      'sus comisiones del lunes, 30 de noviembre de 2026:',
    );
    expect(unDia.texto).toContain('por 1 comisión');
    const sinConteo = comisionistaLiquidado(
      ev('ComisionistaLiquidado', { ...datos, comisiones: undefined }),
    );
    expect(sinConteo.texto).not.toContain('US$ 152,40 por');
  });

  it('cuenta rechazada: campos a corregir, rechazo interno y otros estados', () => {
    const usuario = cuentaBrokerRechazada(
      ev('CuentaBrokerCreada', {
        usuarioId: USUARIO,
        cuentaExternaId: null,
        estado: 'REJECTED',
        motivo: 'state must contain only alphanumeric',
        campos: ['direccion.departamento', 'numeroDocumento', 'otroCampo', 3],
        interno: false,
      }),
    );
    expect(usuario?.codigo).toBe('CUENTA_BROKER');
    expect(usuario?.titulo).toBe('Corrija sus datos para abrir su cuenta');
    expect(usuario?.texto).toContain(
      'departamento o estado, número de documento, otroCampo',
    );
    expect(usuario?.enlace).toBe('/app/perfil/datos-broker');
    const sinCampos = cuentaBrokerRechazada(
      ev('CuentaBrokerCreada', { usuarioId: USUARIO, estado: 'REJECTED' }),
    );
    expect(sinCampos?.texto).toContain('identificación y dirección');
    const interno = cuentaBrokerRechazada(
      ev('CuentaBrokerCreada', {
        usuarioId: USUARIO,
        estado: 'REJECTED',
        motivo: 'invalid agreement: habeas_datos',
        campos: [],
        interno: true,
      }),
    );
    expect(interno?.titulo).toBe('Su cuenta está en revisión');
    expect(interno?.texto).toContain('nuestro equipo');
    expect(interno?.texto).not.toContain('habeas');
    expect(
      cuentaBrokerRechazada(
        ev('CuentaBrokerCreada', {
          usuarioId: USUARIO,
          cuentaExternaId: 'acc',
          estado: 'ACTIVE',
        }),
      ),
    ).toBeNull();
  });

  it('transferencia rechazada: depósito, retiro y cuenta rechazada', () => {
    const dep = transferenciaRechazada(
      ev('TransferenciaRechazada', {
        usuarioId: USUARIO,
        operacion: 'DEPOSITO',
        monto: '1000000.00',
        codigo: '403',
        motivo: 'maximum total daily transfer allowed is $50000',
      }),
    );
    expect(dep.titulo).toBe('Depósito de US$ 1.000.000,00 rechazado');
    expect(dep.texto).toContain('lo descontamos de su saldo');
    expect(dep.texto).toContain('Supera el monto diario');
    expect(dep.enlace).toBe('/app/fondos');
    const ret = transferenciaRechazada(
      ev('TransferenciaRechazada', {
        usuarioId: USUARIO,
        operacion: 'RETIRO',
        monto: '25',
        motivo: 'maximum number of ACH transfers allowed is 1 per trading day',
      }),
    );
    expect(ret.titulo).toBe('Retiro de US$ 25,00 rechazado');
    expect(ret.texto).toContain('volvió a su saldo disponible');
    expect(ret.texto).toContain('una transferencia por día hábil');
    const cuenta = transferenciaRechazada(
      ev('TransferenciaRechazada', {
        usuarioId: USUARIO,
        operacion: 'DEPOSITO',
        monto: '10',
        codigo: 'CUENTA_RECHAZADA',
        motivo: 'x',
      }),
    );
    expect(cuenta.texto).toContain('no fue aprobada');
    expect(cuenta.texto).toContain('Datos del bróker');
    expect(cuenta.enlace).toBe('/app/perfil/datos-broker');
    const otro = transferenciaRechazada(
      ev('TransferenciaRechazada', {
        usuarioId: USUARIO,
        operacion: 'DEPOSITO',
        monto: '10',
        motivo: 'raro',
      }),
    );
    expect(otro.texto).toContain('Motivo del custodio: raro');
    const sin = transferenciaRechazada(
      ev('TransferenciaRechazada', {
        usuarioId: USUARIO,
        operacion: 'DEPOSITO',
        monto: '10',
      }),
    );
    expect(sin.texto).not.toContain('Motivo');
  });

  it('alarma técnica con y sin conteo', () => {
    const a = alarmaTecnica(
      ev('AlarmaTecnica', {
        componente: 'ms05',
        nivel: 'CRITICA',
        regla: 'errores-5xx',
        mensaje: 'Alpaca responde 503',
        ocurrencias: 12,
        ventanaSegundos: 60,
      }),
      ZONA,
    );
    expect(a.titulo).toBe('Alarma crítica en ms05');
    expect(a.texto).toContain('[CRITICA] ms05: Alpaca responde 503');
    expect(a.texto).toContain('12 ocurrencias en 60 s (regla errores-5xx)');
    const b = alarmaTecnica(
      ev('AlarmaTecnica', { componente: 'db03', mensaje: 'lento', regla: 'x' }),
      ZONA,
    );
    expect(b.titulo).toBe('Alarma técnica en db03');
    expect(b.texto).toContain('Regla: x.');
  });

  it('bienvenida', () => {
    const a = bienvenida(
      ev('UsuarioRegistrado', { usuarioId: USUARIO, nombre: 'Ana' }),
    );
    expect(a.texto).toContain('Hola, Ana. Su cuenta quedó activa.');
    expect(a.enlace).toBe('/app/perfil');
  });

  it('el correo escapa lo que viene del evento', () => {
    const html = correoAviso('<b>x</b>', ['a & "b"']);
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('a &amp; &quot;b&quot;');
    expect(html).not.toContain('Ver en Acciones UD');
  });
});
