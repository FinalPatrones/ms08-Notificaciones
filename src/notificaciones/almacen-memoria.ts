import {
  type AlmacenNotificaciones,
  type Contacto,
  type Entrega,
  type FiltroNotificaciones,
  type Notificacion,
  type PaginaFallidos,
  type PaginaNotificaciones,
  definidos,
} from './almacen.js';
import type { Preferencias } from './eventos.js';

/** Copia profunda: quien lee no puede alterar lo guardado. */
function copia<T>(valor: T): T {
  return structuredClone(valor);
}

/** Almacén en memoria para desarrollo local y pruebas; se pierde al reiniciar. */
export class AlmacenMemoria implements AlmacenNotificaciones {
  private readonly prefs = new Map<string, Preferencias>();
  private readonly contactos = new Map<string, Contacto>();
  private readonly avisos = new Map<string, Notificacion>();

  guardarPreferencias(p: Preferencias): Promise<void> {
    const actual = this.prefs.get(p.usuarioId);
    if (
      !actual ||
      Date.parse(actual.actualizadasEn) <= Date.parse(p.actualizadasEn)
    ) {
      this.prefs.set(p.usuarioId, copia(p));
    }
    return Promise.resolve();
  }

  preferencias(usuarioId: string): Promise<Preferencias | undefined> {
    const p = this.prefs.get(usuarioId);
    return Promise.resolve(p && copia(p));
  }

  interesadosEnMercado(mercado: string): Promise<Preferencias[]> {
    return Promise.resolve(
      [...this.prefs.values()]
        .filter((p) => p.interesesMercado.includes(mercado))
        .map(copia),
    );
  }

  guardarContacto(c: Contacto): Promise<void> {
    this.contactos.set(c.usuarioId, {
      ...this.contactos.get(c.usuarioId),
      ...definidos(c),
      usuarioId: c.usuarioId,
    });
    return Promise.resolve();
  }

  contacto(usuarioId: string): Promise<Contacto | undefined> {
    const c = this.contactos.get(usuarioId);
    return Promise.resolve(c && copia(c));
  }

  crear(n: Notificacion): Promise<boolean> {
    if (this.avisos.has(n.id)) {
      return Promise.resolve(false);
    }
    this.avisos.set(n.id, copia(n));
    return Promise.resolve(true);
  }

  guardarEntregas(id: string, entregas: Entrega[]): Promise<void> {
    const n = this.avisos.get(id);
    if (n) {
      n.entregas = copia(entregas);
    }
    return Promise.resolve();
  }

  listar(
    destinatario: string,
    filtro: FiltroNotificaciones,
  ): Promise<PaginaNotificaciones> {
    const propias = [...this.avisos.values()]
      .filter((n) => n.destinatario === destinatario)
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
    const filtradas = filtro.soloNoLeidas
      ? propias.filter((n) => !n.leida)
      : propias;
    const inicio = (filtro.pagina - 1) * filtro.tamano;
    return Promise.resolve({
      items: filtradas.slice(inicio, inicio + filtro.tamano).map(copia),
      total: filtradas.length,
      noLeidas: propias.filter((n) => !n.leida).length,
    });
  }

  obtener(destinatario: string, id: string): Promise<Notificacion | undefined> {
    const n = this.avisos.get(id);
    return Promise.resolve(
      n && n.destinatario === destinatario ? copia(n) : undefined,
    );
  }

  marcarLeida(destinatario: string, id: string): Promise<boolean> {
    const n = this.avisos.get(id);
    if (!n || n.destinatario !== destinatario) {
      return Promise.resolve(false);
    }
    n.leida = true;
    return Promise.resolve(true);
  }

  marcarTodasLeidas(destinatario: string): Promise<number> {
    let cambiadas = 0;
    for (const n of this.avisos.values()) {
      if (n.destinatario === destinatario && !n.leida) {
        n.leida = true;
        cambiadas++;
      }
    }
    return Promise.resolve(cambiadas);
  }

  fallidos(pagina: number, tamano: number): Promise<PaginaFallidos> {
    const todos = [...this.avisos.values()]
      .filter((n) => n.entregas.some((e) => e.estado === 'fallido'))
      .sort(
        (a, b) =>
          b.creadaEn.localeCompare(a.creadaEn) || b.id.localeCompare(a.id),
      );
    return Promise.resolve({
      items: todos.slice((pagina - 1) * tamano, pagina * tamano).map(copia),
      total: todos.length,
    });
  }

  obtenerPorId(id: string): Promise<Notificacion | undefined> {
    const n = this.avisos.get(id);
    return Promise.resolve(n && copia(n));
  }
}
