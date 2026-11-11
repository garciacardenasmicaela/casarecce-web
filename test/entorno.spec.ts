import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { effect, runInInjectionContext, signal } from '@angular/core';
import { crearEntorno } from './ayuda';

describe('entorno de pruebas', () => {
  it('los signals y effect() funcionan fuera del navegador', () => {
    const e = crearEntorno();
    const s = signal(1);
    const visto: number[] = [];
    runInInjectionContext(e.inyector, () => effect(() => void visto.push(s())));
    e.vaciarEfectos();
    s.set(2);
    e.vaciarEfectos();
    assert.deepEqual(visto, [1, 2]);
  });
});
