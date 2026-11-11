import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crearFormCliente, crearFormDescuento } from '../../src/app/shared/forms/cliente-form';

describe('crearFormCliente', () => {
  it('nombre y WhatsApp son obligatorios; el email es opcional', () => {
    const f = crearFormCliente(false);
    assert.equal(f.valid, false);
    f.setValue({ nombre: 'Ana', whatsapp: '381 555-1234', email: '' });
    assert.equal(f.valid, true);
  });

  it('rechaza WhatsApp con menos de 8 dígitos', () => {
    const f = crearFormCliente(false);
    f.setValue({ nombre: 'Ana', whatsapp: '12-34', email: '' });
    assert.ok(f.controls.whatsapp.errors?.['whatsapp']);
  });

  it('acepta formatos con +, espacios y guiones', () => {
    const f = crearFormCliente(false);
    for (const w of ['+54 9 381 555-1234', '(381) 5551234', '38155512345']) {
      f.controls.whatsapp.setValue(w);
      assert.equal(f.controls.whatsapp.valid, true, w);
    }
  });

  it('valida el formato del email cuando se escribe', () => {
    const f = crearFormCliente(false);
    f.controls.email.setValue('no-es-un-mail');
    assert.equal(f.controls.email.valid, false);
    f.controls.email.setValue('ana@correo.com');
    assert.equal(f.controls.email.valid, true);
  });

  it('con emailObligatorio, el email vacío es inválido', () => {
    const f = crearFormCliente(true);
    f.setValue({ nombre: 'Ana', whatsapp: '3815551234', email: '' });
    assert.equal(f.valid, false);
  });
});

describe('crearFormDescuento', () => {
  const valido = { nombre: 'Ana', dni: '30.123.456', email: 'ana@correo.com' };

  it('acepta un DNI con puntos de 8 dígitos', () => {
    const f = crearFormDescuento();
    f.setValue(valido);
    assert.equal(f.valid, true);
  });

  it('acepta DNI de 7 dígitos y rechaza 6, 9 o letras', () => {
    const f = crearFormDescuento();
    for (const [dni, ok] of [['1234567', true], ['123456', false], ['123456789', false], ['abcdefgh', false]] as const) {
      f.setValue({ ...valido, dni });
      assert.equal(f.controls.dni.valid, ok, dni);
    }
  });

  it('todos los campos son obligatorios', () => {
    const f = crearFormDescuento();
    assert.equal(f.valid, false);
    assert.equal(Object.values(f.controls).every(c => c.invalid), true);
  });
});
