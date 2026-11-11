import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { CATEGORIAS, ESTADOS_LOCAL, OPCIONES_CUANDO, OPCIONES_ENTREGA, OPCIONES_PAGO, STOCK_BAJO, STOCK_MAXIMO } from '../../src/app/core/config/local.config';
import { CLIENTES_MOCK, PRODUCTOS_MOCK } from '../../src/app/core/data/mock-data';
import { CustomerService } from '../../src/app/core/services/customer.service';
import { StoreStatusService } from '../../src/app/core/services/store-status.service';
import { crearEntorno, environment, esperar } from '../ayuda';

describe('StoreStatusService', () => {
  it('modo demo: arranca abierto y cambiar actualiza el estado', async () => {
    environment.modoDemo = true;
    const s = crearEntorno().obtener(StoreStatusService);
    assert.equal(s.estado(), 'abierto');
    assert.equal(await s.cambiar('cerrado'), true);
    assert.equal(s.estado(), 'cerrado');
    assert.match(s.etiqueta(), /Cerrado/);
  });

  it('Supabase: lee el estado guardado e ignora valores desconocidos', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    e.supabase.tablas['local_config'] = { data: { estado: 'encargos_fin_de_semana' } };
    const s = e.obtener(StoreStatusService);
    await esperar();
    assert.equal(s.estado(), 'encargos_fin_de_semana');
    e.supabase.tablas['local_config'] = { data: { estado: 'estado-raro' } };
    await s.cargar();
    assert.equal(s.estado(), 'encargos_fin_de_semana');
    assert.notEqual(s.etiqueta(), '');
  });

  it('Supabase: un error al leer deja el estado como estaba', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    e.supabase.tablas['local_config'] = { error: { message: 'x' } };
    const s = e.obtener(StoreStatusService);
    await esperar();
    assert.equal(s.estado(), 'abierto');
  });

  it('cambiar devuelve false si no se actualizó ninguna fila (sin permisos)', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    e.supabase.tablas['local_config'] = ops => (ops.some(o => o.op === 'update') ? { data: [] } : { data: null });
    const s = e.obtener(StoreStatusService);
    await esperar();
    assert.equal(await s.cambiar('cerrado'), false);
    assert.equal(s.estado(), 'abierto');
  });
});

describe('CustomerService', () => {
  beforeEach(() => { environment.modoDemo = true; });

  it('registrar no duplica clientes con el mismo WhatsApp y recuerda los datos', () => {
    const c = crearEntorno().obtener(CustomerService);
    const antes = c.clientes().length;
    const ana = { nombre: 'Ana', whatsapp: '3810001111', email: '' };
    c.registrar(ana);
    c.registrar(ana);
    assert.equal(c.clientes().length, antes + 1);
    assert.deepEqual(c.datosActuales(), ana);
  });

  it('suscribirEmail agrega un suscriptor', () => {
    const c = crearEntorno().obtener(CustomerService);
    c.suscribirEmail('x@y.com');
    assert.equal(c.clientes()[0].email, 'x@y.com');
  });

  it('Supabase: cargar normaliza nulos y el código (objeto o lista)', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    const cod = { codigo: 'ABCDEFGH', creado_at: 'a', expira_at: 'b', usado_at: null };
    e.supabase.tablas['clientes'] = { data: [
      { id: '1', nombre: 'A', whatsapp: null, email: null, dni: null, created_at: 'x', codigos_descuento: [cod] },
      { id: '2', nombre: 'B', whatsapp: '1', email: 'b@b.com', dni: '2', created_at: 'x', codigos_descuento: cod },
      { id: '3', nombre: 'C', whatsapp: '1', email: 'c@c.com', dni: '3', created_at: 'x', codigos_descuento: [] },
    ] };
    const c = e.obtener(CustomerService);
    await c.cargar();
    const [a, b, d] = c.clientes();
    assert.equal(a.whatsapp, '');
    assert.equal(a.email, '');
    assert.equal(a.codigo?.codigo, 'ABCDEFGH');
    assert.equal(b.codigo?.codigo, 'ABCDEFGH');
    assert.equal(d.codigo, null);
  });

  it('Supabase: registrar guarda al cliente y tolera "ya existe" (23505)', async () => {
    environment.modoDemo = false;
    const e = crearEntorno();
    e.supabase.tablas['clientes'] = { error: { code: '23505' } };
    const c = e.obtener(CustomerService);
    c.registrar({ nombre: 'Ana', whatsapp: '381', email: '' });
    await esperar();
    const insert = e.supabase.consultas[0].operaciones.find(o => o.op === 'insert');
    assert.deepEqual(insert?.args[0], { nombre: 'Ana', whatsapp: '381', email: null });
  });
});

describe('configuración y datos de ejemplo', () => {
  it('las categorías incluyen "all" y sus slugs no se repiten', () => {
    assert.ok(CATEGORIAS.some(c => c.slug === 'all'));
    assert.equal(new Set(CATEGORIAS.map(c => c.slug)).size, CATEGORIAS.length);
  });

  it('los productos de ejemplo tienen id único, categoría válida, precio > 0 y stock entero', () => {
    const slugs = new Set(CATEGORIAS.map(c => c.slug));
    assert.equal(new Set(PRODUCTOS_MOCK.map(p => p.id)).size, PRODUCTOS_MOCK.length);
    for (const p of PRODUCTOS_MOCK) {
      assert.ok(slugs.has(p.categoria), p.nombre);
      assert.ok(p.precio > 0, p.nombre);
      assert.ok(Number.isInteger(p.stock) && p.stock >= 0 && p.stock <= STOCK_MAXIMO, p.nombre);
    }
  });

  it('las opciones de entrega/pago/cuándo/estado no están vacías ni repetidas', () => {
    for (const lista of [OPCIONES_ENTREGA, OPCIONES_PAGO, OPCIONES_CUANDO, ESTADOS_LOCAL]) {
      assert.ok(lista.length > 0);
      assert.equal(new Set(lista.map(o => o.valor)).size, lista.length);
    }
  });

  it('hay clientes de ejemplo con WhatsApp y un umbral de "últimas unidades" razonable', () => {
    assert.ok(CLIENTES_MOCK.every(c => c.whatsapp));
    assert.ok(STOCK_BAJO > 0 && STOCK_BAJO < 10);
  });
});
