import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { CatalogService, IMAGEN_PLATO_POR_DEFECTO, limitarStock } from '../../src/app/core/services/catalog.service';
import { PRODUCTOS_MOCK } from '../../src/app/core/data/mock-data';
import { STOCK_MAXIMO, STOCK_REPOSICION } from '../../src/app/core/config/local.config';
import { NuevoProducto } from '../../src/app/core/models';
import { crearEntorno, environment, esperar, instalarNavegador } from '../ayuda';

const nuevo: NuevoProducto = { categoria: 'pastas', nombre: 'Ñoquis', descripcion: 'd', precio: 5000, porciones: '1 kg', stock: 5 };

describe('limitarStock', () => {
  it('acota entre 0 y el máximo y redondea hacia abajo', () => {
    assert.equal(limitarStock(-3), 0);
    assert.equal(limitarStock(7.9), 7);
    assert.equal(limitarStock(STOCK_MAXIMO + 50), STOCK_MAXIMO);
  });
  it('NaN, Infinity y undefined quedan en 0', () => {
    for (const v of [NaN, Infinity, -Infinity, undefined as unknown as number]) assert.equal(limitarStock(v), 0);
  });
});

describe('CatalogService (modo demo)', () => {
  beforeEach(() => { environment.modoDemo = true; instalarNavegador(); });
  const crear = () => { const e = crearEntorno(); return { e, c: e.crear(CatalogService) }; };

  it('arranca con los productos de ejemplo y sin carga pendiente', () => {
    const { c } = crear();
    assert.equal(c.productos().length, PRODUCTOS_MOCK.length);
    assert.equal(c.cargando(), false);
    assert.equal(c.error(), false);
  });

  it('el filtro por categoría y el título cambian juntos', () => {
    const { c } = crear();
    assert.equal(c.visibles().length, PRODUCTOS_MOCK.length);
    c.seleccionarCategoria('dulces');
    assert.ok(c.visibles().length > 0 && c.visibles().every(p => p.categoria === 'dulces'));
    assert.equal(c.tituloActual(), 'Dulces & Tortas Artesanales');
    c.seleccionarCategoria('all');
    assert.equal(c.tituloActual(), 'Carta Completa');
  });

  it('conteos suma por categoría y "all" es el total', () => {
    const { c } = crear();
    const n = c.conteos();
    assert.equal(n.all, PRODUCTOS_MOCK.length);
    assert.equal(n.pastas + n.freezados + n.dulces, n.all);
  });

  it('buscar y nombreCategoria', () => {
    const { c } = crear();
    assert.equal(c.buscar('1')?.nombre, PRODUCTOS_MOCK[0].nombre);
    assert.equal(c.buscar('no-existe'), undefined);
    assert.equal(c.nombreCategoria('pastas'), 'Pastas Frescas');
    assert.equal(c.nombreCategoria('xxx'), '');
  });

  it('alternarStock: agotado ↔ reposición', async () => {
    const { c } = crear();
    assert.equal(await c.alternarStock('6'), true);        // el 6 estaba agotado
    assert.equal(c.buscar('6')?.stock, STOCK_REPOSICION);
    await c.alternarStock('6');
    assert.equal(c.buscar('6')?.stock, 0);
    assert.equal(await c.alternarStock('no-existe'), false);
  });

  it('ajustarStock nunca baja de 0 ni pasa el máximo', async () => {
    const { c } = crear();
    await c.ajustarStock('8', -100);                       // tenía 3
    assert.equal(c.buscar('8')?.stock, 0);
    await c.ajustarStock('8', STOCK_MAXIMO * 2);
    assert.equal(c.buscar('8')?.stock, STOCK_MAXIMO);
    assert.equal(await c.ajustarStock('no-existe', 1), false);
  });

  it('fijarStock sanea valores raros', async () => {
    const { c } = crear();
    await c.fijarStock('1', 12.7);
    assert.equal(c.buscar('1')?.stock, 12);
    await c.fijarStock('1', NaN);
    assert.equal(c.buscar('1')?.stock, 0);
  });

  it('actualizarPrecio rechaza 0, negativos y NaN', async () => {
    const { c } = crear();
    for (const precio of [0, -5, NaN]) assert.equal(await c.actualizarPrecio('1', precio), false);
    assert.equal(c.buscar('1')?.precio, 9200);
    assert.equal(await c.actualizarPrecio('1', 9500), true);
    assert.equal(c.buscar('1')?.precio, 9500);
  });

  it('agregar usa la imagen por defecto, un link o la vista previa', async () => {
    const { c } = crear();
    assert.equal(await c.agregar(nuevo), true);
    assert.equal(c.productos()[0].imagen_url, IMAGEN_PLATO_POR_DEFECTO);
    await c.agregar({ ...nuevo, nombre: 'B' }, { archivo: null, url: 'http://x/y.jpg', vistaPrevia: '' });
    assert.equal(c.productos()[0].imagen_url, 'http://x/y.jpg');
    await c.agregar({ ...nuevo, nombre: 'C' }, { archivo: { name: 'a.jpg' } as File, url: '', vistaPrevia: 'blob:preview' });
    assert.equal(c.productos()[0].imagen_url, 'blob:preview');
    assert.equal(c.productos().length, PRODUCTOS_MOCK.length + 3);
    assert.equal(new Set(c.productos().map(p => p.id)).size, c.productos().length);
  });
});

describe('CatalogService (Supabase)', () => {
  beforeEach(() => { environment.modoDemo = false; instalarNavegador(); });
  const fila = (id: string, categoria: string, precio: string | number, stock = 5) =>
    ({ id, categoria, nombre: id, descripcion: '', precio, porciones: '', imagen_url: null, stock });

  it('cargar convierte el precio a número y ordena por categoría', async () => {
    const e = crearEntorno();
    e.supabase.tablas['productos'] = { data: [fila('d', 'dulces', '100.50'), fila('p', 'pastas', '9200'), fila('f', 'freezados', 1)] };
    const c = e.crear(CatalogService);
    await esperar();
    assert.deepEqual(c.productos().map(p => p.id), ['p', 'f', 'd']);
    assert.equal(c.productos()[2].precio, 100.5);
    assert.equal(typeof c.productos()[0].precio, 'number');
    assert.equal(c.cargando(), false);
  });

  it('si la primera carga falla, marca error; un refresco fallido NO borra el catálogo', async () => {
    const e = crearEntorno();
    e.supabase.tablas['productos'] = { error: { message: 'sin red' } };
    const c = e.crear(CatalogService);
    await esperar();
    assert.equal(c.error(), true);
    assert.equal(c.productos().length, 0);

    e.supabase.tablas['productos'] = { data: [fila('p', 'pastas', 1)] };
    await c.cargar();
    assert.equal(c.error(), false);
    assert.equal(c.productos().length, 1);

    e.supabase.tablas['productos'] = { error: { message: 'sin red' } };
    await c.cargar(true);
    assert.equal(c.productos().length, 1);
    assert.equal(c.error(), false);
  });

  it('una respuesta vieja y lenta no pisa a una más nueva', async () => {
    const e = crearEntorno();
    e.supabase.tablas['productos'] = { data: [] };
    const c = e.crear(CatalogService);
    await esperar();
    const salidas = [{ data: [fila('viejo', 'pastas', 1)] }, { data: [fila('nuevo', 'pastas', 1)] }];
    let pedido = 0;
    const resolvers: (() => void)[] = [];
    const tabla = e.supabase.client.from;
    e.supabase.client.from = ((t: string) => {
      const respuesta = salidas[pedido++];
      const cadena = tabla(t) as Record<string, unknown>;
      cadena['then'] = (ok: (v: unknown) => unknown) => new Promise(r => resolvers.push(() => r({ ...respuesta, error: null }))).then(ok);
      return cadena;
    }) as typeof tabla;
    const primera = c.cargar(true);
    const segunda = c.cargar(true);
    await esperar();
    resolvers[1]();                                  // primero responde la más nueva…
    await segunda;
    resolvers[0]();                                  // …y después llega la vieja
    await primera;
    assert.deepEqual(c.productos().map(p => p.id), ['nuevo']);
  });

  it('ajustarStock usa la función atómica de la base y respeta el valor que devuelve', async () => {
    const e = crearEntorno();
    e.supabase.tablas['productos'] = { data: [fila('p', 'pastas', 1, 5)] };
    const c = e.crear(CatalogService);
    await esperar();
    e.supabase.rpcRespuestas['ajustar_stock'] = { data: 9 };   // otro dueño ya había sumado unidades
    assert.equal(await c.ajustarStock('p', 1), true);
    assert.deepEqual(e.supabase.rpcs.at(-1), { nombre: 'ajustar_stock', args: { p_id: 'p', p_delta: 1 } });
    assert.equal(c.buscar('p')?.stock, 9);
  });

  it('si ajustar_stock falla (sin sesión de admin) avisa y no cambia nada', async () => {
    const e = crearEntorno();
    e.supabase.tablas['productos'] = { data: [fila('p', 'pastas', 1, 5)] };
    const c = e.crear(CatalogService);
    await esperar();
    e.supabase.rpcRespuestas['ajustar_stock'] = { error: { message: 'denegado' } };
    assert.equal(await c.ajustarStock('p', 1), false);
    assert.equal(c.buscar('p')?.stock, 5);
    assert.equal(e.avisos.mensajes.length, 1);
  });

  it('guardar detecta cuando RLS no actualizó ninguna fila', async () => {
    const e = crearEntorno();
    e.supabase.tablas['productos'] = ops => (ops.some(o => o.op === 'update') ? { data: [] } : { data: [fila('p', 'pastas', 1, 5)] });
    const c = e.crear(CatalogService);
    await esperar();
    assert.equal(await c.fijarStock('p', 3), false);
    assert.equal(c.buscar('p')?.stock, 5);
    assert.match(e.avisos.mensajes[0], /No se pudo guardar/);
  });

  it('refresca al volver a la pestaña y deja de hacerlo al destruirse el servicio', async () => {
    const nav = instalarNavegador();
    const e = crearEntorno();
    e.supabase.tablas['productos'] = { data: [] };
    e.crear(CatalogService);
    await esperar();
    const antes = e.supabase.consultas.length;
    nav.escuchas.get('visibilitychange')?.forEach(f => f());
    await esperar();
    assert.equal(e.supabase.consultas.length, antes + 1);
    e.inyector.destroy();
    assert.equal(nav.escuchas.get('visibilitychange')?.size, 0);
  });
});
