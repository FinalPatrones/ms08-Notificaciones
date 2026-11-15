import { describe, expect, it } from 'vitest';
import { catalogo, plantilla } from './catalogo.js';

describe('catálogo de plantillas', () => {
  it('genera un ejemplo para cada aviso con texto, asunto y correo', () => {
    const lista = catalogo();
    expect(lista.length).toBeGreaterThanOrEqual(14);
    expect(new Set(lista.map((p) => p.codigo)).size).toBe(lista.length);
    for (const p of lista) {
      expect(p.ejemplo.codigo).toBe(p.codigo);
      expect(p.ejemplo.texto).toMatch(/^Acciones UD: /);
      expect(p.ejemplo.asunto).toContain(p.ejemplo.titulo);
      expect(p.ejemplo.html).toContain('<!doctype html>');
      expect(p.eventos.length).toBeGreaterThan(0);
    }
  });

  it('busca por código', () => {
    expect(plantilla('ORDEN_EJECUTADA')?.ejemplo.texto).toContain('AAPL');
    expect(plantilla('NO_EXISTE')).toBeUndefined();
  });
});
