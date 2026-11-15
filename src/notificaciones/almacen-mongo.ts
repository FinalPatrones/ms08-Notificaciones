import { type Collection, type Db, MongoServerError } from 'mongodb';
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

/** Clave duplicada de MongoDB. */
const DUPLICADA = 11000;

type DocPreferencias = Omit<Preferencias, 'usuarioId'> & { _id: string };
type DocContacto = Omit<Contacto, 'usuarioId'> & { _id: string };
type DocNotificacion = Omit<Notificacion, 'id'> & { _id: string };

function deDocPreferencias({ _id, ...resto }: DocPreferencias): Preferencias {
  return { usuarioId: _id, ...resto };
}

function deDocNotificacion({ _id, ...resto }: DocNotificacion): Notificacion {
  return { id: _id, ...resto };
}

/**
 * Adaptador de db03 (`mdb_notificaciones`). Colecciones:
 * - `preferencias`: foto de E02 por usuario (`_id` = usuarioId), índice por mercado.
 * - `contactos`: nombre, correo y teléfono (de E01 o de ms01); dato personal.
 * - `notificaciones`: historial (`_id` = `{eventId}:{destinatario}`), índice por
 *   destinatario y fecha para el centro de notificaciones.
 */
export class AlmacenMongo implements AlmacenNotificaciones {
  private readonly prefs: Collection<DocPreferencias>;
  private readonly contactos: Collection<DocContacto>;
  private readonly avisos: Collection<DocNotificacion>;

  constructor(db: Db) {
    this.prefs = db.collection<DocPreferencias>('preferencias');
    this.contactos = db.collection<DocContacto>('contactos');
    this.avisos = db.collection<DocNotificacion>('notificaciones');
  }

  async crearIndices(): Promise<void> {
    await this.prefs.createIndex({ interesesMercado: 1 });
    await this.avisos.createIndex({ destinatario: 1, creadaEn: -1 });
    await this.avisos.createIndex({ destinatario: 1, leida: 1 });
    await this.avisos.createIndex({ 'entregas.estado': 1, creadaEn: -1 });
  }

  async guardarPreferencias(p: Preferencias): Promise<void> {
    const { usuarioId, ...datos } = p;
    try {
      // Solo reemplaza si lo guardado es más viejo (o no existe): un E02 viejo
      // que llegue tarde no pisa uno nuevo.
      await this.prefs.updateOne(
        { _id: usuarioId, actualizadasEn: { $lte: p.actualizadasEn } },
        { $set: datos },
        { upsert: true },
      );
    } catch (error) {
      // El upsert choca con el _id cuando lo guardado es más nuevo: se ignora.
      if (!(error instanceof MongoServerError && error.code === DUPLICADA)) {
        throw error;
      }
    }
  }

  async preferencias(usuarioId: string): Promise<Preferencias | undefined> {
    const doc = await this.prefs.findOne({ _id: usuarioId });
    return doc ? deDocPreferencias(doc) : undefined;
  }

  async interesadosEnMercado(mercado: string): Promise<Preferencias[]> {
    const docs = await this.prefs.find({ interesesMercado: mercado }).toArray();
    return docs.map(deDocPreferencias);
  }

  async guardarContacto(c: Contacto): Promise<void> {
    const { usuarioId, ...datos } = c;
    await this.contactos.updateOne(
      { _id: usuarioId },
      { $set: definidos(datos) },
      { upsert: true },
    );
  }

  async contacto(usuarioId: string): Promise<Contacto | undefined> {
    const doc = await this.contactos.findOne({ _id: usuarioId });
    if (!doc) {
      return undefined;
    }
    const { _id, ...resto } = doc;
    return { usuarioId: _id, ...resto };
  }

  async crear(n: Notificacion): Promise<boolean> {
    const { id, ...datos } = n;
    try {
      await this.avisos.insertOne({ _id: id, ...datos });
      return true;
    } catch (error) {
      if (error instanceof MongoServerError && error.code === DUPLICADA) {
        return false;
      }
      throw error;
    }
  }

  async guardarEntregas(id: string, entregas: Entrega[]): Promise<void> {
    await this.avisos.updateOne({ _id: id }, { $set: { entregas } });
  }

  async listar(
    destinatario: string,
    filtro: FiltroNotificaciones,
  ): Promise<PaginaNotificaciones> {
    const consulta = filtro.soloNoLeidas
      ? { destinatario, leida: false }
      : { destinatario };
    const [docs, total, noLeidas] = await Promise.all([
      this.avisos
        .find(consulta)
        .sort({ creadaEn: -1, _id: -1 })
        .skip((filtro.pagina - 1) * filtro.tamano)
        .limit(filtro.tamano)
        .toArray(),
      this.avisos.countDocuments(consulta),
      this.avisos.countDocuments({ destinatario, leida: false }),
    ]);
    return { items: docs.map(deDocNotificacion), total, noLeidas };
  }

  async obtener(
    destinatario: string,
    id: string,
  ): Promise<Notificacion | undefined> {
    const doc = await this.avisos.findOne({ _id: id, destinatario });
    return doc ? deDocNotificacion(doc) : undefined;
  }

  async marcarLeida(destinatario: string, id: string): Promise<boolean> {
    const r = await this.avisos.updateOne(
      { _id: id, destinatario },
      { $set: { leida: true } },
    );
    return r.matchedCount === 1;
  }

  async marcarTodasLeidas(destinatario: string): Promise<number> {
    const r = await this.avisos.updateMany(
      { destinatario, leida: false },
      { $set: { leida: true } },
    );
    return r.modifiedCount;
  }

  async fallidos(pagina: number, tamano: number): Promise<PaginaFallidos> {
    const consulta = { 'entregas.estado': 'fallido' };
    const [docs, total] = await Promise.all([
      this.avisos
        .find(consulta)
        .sort({ creadaEn: -1, _id: -1 })
        .skip((pagina - 1) * tamano)
        .limit(tamano)
        .toArray(),
      this.avisos.countDocuments(consulta),
    ]);
    return { items: docs.map(deDocNotificacion), total };
  }

  async obtenerPorId(id: string): Promise<Notificacion | undefined> {
    const doc = await this.avisos.findOne({ _id: id });
    return doc ? deDocNotificacion(doc) : undefined;
  }
}
