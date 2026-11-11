import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DIAS_VIGENCIA, estadoDeCodigo, formatearCodigo, generarCodigoDemo, normalizarCodigo } from '../../src/app/core/descuento/codigo.utils';
import { generarNumeroPedido } from '../../src/app/shared/utils/numero-pedido';
import { PrecioPipe } from '../../src/app/shared/pipes/precio.pipe';
import { crearEntorno } from '../ayuda';

describe('codigo.utils', () => {
  it('normalizarCodigo quita guiones, espacios y pasa a mayúsculas', () => {
    assert.equal(normalizarCodigo('abcd-ef gh'), 'ABCDEFGH');
    assert.equal(normalizarCodigo(' a.b/c '), 'ABC');
    assert.equal(normalizarCodigo(''), '');
  });

  it('formatearCodigo agrega el guion solo si hay 8 caracteres', () => {
    assert.equal(formatearCodigo('abcdefgh'), 'ABCD-EFGH');
    assert.equal(formatearCodigo('ABCD-EFGH'), 'ABCD-EFGH');
    assert.equal(formatearCodigo('abc'), 'ABC');
  });

  it('estadoDeCodigo: usado, vencido y vigente', () => {
    const ahora = Date.parse('2026-01-10T12:00:00Z');
    const base = { codigo: 'ABCDEFGH', creado_at: '2026-01-05T12:00:00Z' };
    assert.equal(estadoDeCodigo({ ...base, expira_at: '2026-01-12T12:00:00Z', usado_at: null }, ahora), 'vigente');
    assert.equal(estadoDeCodigo({ ...base, expira_at: '2026-01-09T12:00:00Z', usado_at: null }, ahora), 'vencido');
    assert.equal(estadoDeCodigo({ ...base, expira_at: '2026-01-10T12:00:00Z', usado_at: null }, ahora), 'vencido'); // justo en el límite
    assert.equal(estadoDeCodigo({ ...base, expira_at: '2026-01-12T12:00:00Z', usado_at: '2026-01-06T00:00:00Z' }, ahora), 'usado');
    // "usado" gana aunque además esté vencido
    assert.equal(estadoDeCodigo({ ...base, expira_at: '2026-01-01T12:00:00Z', usado_at: '2026-01-02T00:00:00Z' }, ahora), 'usado');
  });

  it('generarCodigoDemo: 8 caracteres sin letras confusas', () => {
    for (let i = 0; i < 200; i++) assert.match(generarCodigoDemo(), /^[A-HJKMNP-Z2-9]{8}$/);
  });

  it('los códigos duran 7 días', () => assert.equal(DIAS_VIGENCIA, 7));
});

describe('generarNumeroPedido', () => {
  it('tiene 6 caracteres sin 0/O/1/I', () => {
    for (let i = 0; i < 300; i++) assert.match(generarNumeroPedido(), /^[2-9A-HJ-NP-Z]{6}$/);
  });

  it('no se repite en la práctica (antes se repetía cada ~16 horas)', () => {
    const vistos = new Set(Array.from({ length: 5000 }, () => generarNumeroPedido()));
    assert.equal(vistos.size, 5000);
  });

  it('con azar en los extremos (0 y casi 1) no se sale del alfabeto', () => {
    assert.match(generarNumeroPedido(() => 0.9999999999), /^[2-9A-HJ-NP-Z]{6}$/);
    assert.match(generarNumeroPedido(() => 0), /^[2-9A-HJ-NP-Z]{6}$/);
  });
});

describe('PrecioPipe', () => {
  const pipe = () => crearEntorno().crear(PrecioPipe);

  it('formatea en pesos argentinos sin decimales', () => {
    assert.match(pipe().transform(9200), /^\$\s?9\.200$/);
  });

  it('null, undefined y 0 se muestran como $0', () => {
    for (const v of [null, undefined, 0]) assert.match(pipe().transform(v), /^\$\s?0$/);
  });

  it('redondea los centavos', () => assert.match(pipe().transform(1234.56), /^\$\s?1\.235$/));
});
