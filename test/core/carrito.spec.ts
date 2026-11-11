import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { DESCUENTO_BIENVENIDA } from '../../src/app/core/config/local.config';
import { CartService } from '../../src/app/core/services/cart.service';
import { CatalogService } from '../../src/app/core/services/catalog.service';
import { DescuentoService } from '../../src/app/core/descuento/descuento.service';
import { crearEntorno, environment, instalarAlmacenamiento } from '../ayuda';

// Productos del modo demo: id 1 = $9200 (stock 14), id 5 = $10500 (stock 4), id 6 = agotado
const montar = () => {
  const e = crearEntorno();
  const catalogo = e.obtener(CatalogService);
  const carrito = e.obtener(CartService);
  return { e, catalogo, carrito, descuentos: e.obtener(DescuentoService) };
};

describe('CartService', () => {
  beforeEach(() => { environment.modoDemo = true; instalarAlmacenamiento(); });

  it('arranca vacío', () => {
    const { carrito } = montar();
    assert.equal(carrito.vacio(), true);
    assert.equal(carrito.total(), 0);
    assert.equal(carrito.cantidad(), 0);
  });

  it('agregar suma de a una unidad y calcula subtotal', () => {
    const { carrito, catalogo } = montar();
    assert.equal(carrito.agregar(catalogo.buscar('1')!), true);
    assert.equal(carrito.agregar(catalogo.buscar('1')!), true);
    assert.equal(carrito.agregar(catalogo.buscar('5')!), true);
    assert.equal(carrito.cantidad(), 3);
    assert.equal(carrito.subtotal(), 9200 * 2 + 10500);
  });

  it('no deja agregar un producto agotado', () => {
    const { carrito, catalogo, e } = montar();
    assert.equal(carrito.agregar(catalogo.buscar('6')!), false);
    assert.equal(carrito.vacio(), true);
    assert.equal(e.avisos.mensajes.length, 0);
  });

  it('no deja pasar el stock y avisa cuántas quedan', () => {
    const { carrito, catalogo, e } = montar();
    const p = catalogo.buscar('5')!;                       // stock 4
    for (let i = 0; i < 4; i++) assert.equal(carrito.agregar(p), true);
    assert.equal(carrito.agregar(p), false);
    assert.equal(carrito.cantidad(), 4);
    assert.match(e.avisos.mensajes[0], /Solo quedan 4/);
  });

  it('cambiarCantidad respeta el máximo, y al llegar a 0 quita la línea', () => {
    const { carrito, catalogo, e } = montar();
    const p = catalogo.buscar('5')!;
    carrito.agregar(p);
    carrito.cambiarCantidad('5', -1);
    assert.equal(carrito.vacio(), true);
    carrito.cambiarCantidad('5', -1);                      // no pasa a negativo
    assert.equal(carrito.cantidad(), 0);
    for (let i = 0; i < 6; i++) carrito.cambiarCantidad('5', 1);
    assert.equal(carrito.cantidad(), 4);
    assert.ok(e.avisos.mensajes.some(m => /Máximo disponible/.test(m)));
    carrito.cambiarCantidad('no-existe', 1);               // producto desconocido: se ignora
    assert.equal(carrito.cantidad(), 4);
  });

  it('si baja el stock en el catálogo, el pedido se ajusta solo (y sin stock desaparece)', async () => {
    const { carrito, catalogo } = montar();
    for (let i = 0; i < 3; i++) carrito.agregar(catalogo.buscar('5')!);
    await catalogo.fijarStock('5', 2);
    assert.equal(carrito.items()[0].cantidad, 2);
    await catalogo.fijarStock('5', 0);
    assert.equal(carrito.vacio(), true);
  });

  it('si cambia el precio, el subtotal lo refleja', async () => {
    const { carrito, catalogo } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    await catalogo.actualizarPrecio('1', 10000);
    assert.equal(carrito.subtotal(), 10000);
  });

  it('el 10% OFF se aplica con código y se redondea', () => {
    const { carrito, catalogo, descuentos } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    carrito.agregar(catalogo.buscar('2')!);                // 9200 + 8400 = 17600
    assert.equal(carrito.descuento(), 0);
    descuentos.codigoAplicado.set('ABCDEFGH');
    assert.equal(carrito.descuento(), Math.round(17600 * DESCUENTO_BIENVENIDA));
    assert.equal(carrito.total(), 17600 - 1760);
    descuentos.quitar();
    assert.equal(carrito.total(), 17600);
  });

  it('vaciar deja todo en cero', () => {
    const { carrito, catalogo } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    carrito.vaciar();
    assert.equal(carrito.vacio(), true);
  });
});

describe('CartService · persistencia', () => {
  beforeEach(() => { environment.modoDemo = true; });
  const CLAVE = 'casarecce.carrito';

  it('guarda el pedido en localStorage y lo borra al vaciar', () => {
    const { datos } = instalarAlmacenamiento();
    const { e, carrito, catalogo } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    e.vaciarEfectos();
    const guardado = JSON.parse(datos.get(CLAVE)!);
    assert.deepEqual(guardado.lineas, [{ productoId: '1', cantidad: 1 }]);
    carrito.vaciar();
    e.vaciarEfectos();
    assert.equal(datos.has(CLAVE), false);
  });

  it('recupera el pedido guardado si tiene menos de un día', () => {
    instalarAlmacenamiento({ [CLAVE]: JSON.stringify({ guardado: Date.now() - 3600_000, lineas: [{ productoId: '1', cantidad: 2 }] }) });
    assert.equal(montar().carrito.cantidad(), 2);
  });

  it('descarta el pedido guardado con más de un día (los precios pueden haber cambiado)', () => {
    instalarAlmacenamiento({ [CLAVE]: JSON.stringify({ guardado: Date.now() - 25 * 3600_000, lineas: [{ productoId: '1', cantidad: 2 }] }) });
    assert.equal(montar().carrito.vacio(), true);
  });

  it('ignora datos corruptos o con cantidades inválidas sin romper', () => {
    for (const crudo of ['{no es json', 'null', JSON.stringify({ guardado: Date.now(), lineas: 'x' })]) {
      instalarAlmacenamiento({ [CLAVE]: crudo });
      assert.equal(montar().carrito.vacio(), true, crudo);
    }
    instalarAlmacenamiento({
      [CLAVE]: JSON.stringify({ guardado: Date.now(), lineas: [
        { productoId: '1', cantidad: -2 }, { productoId: '1', cantidad: 1.5 }, { productoId: 7, cantidad: 1 }, { productoId: '2', cantidad: 1 },
      ] }),
    });
    assert.deepEqual(montar().carrito.items().map(i => i.producto.id), ['2']);
  });

  it('sin localStorage (modo privado) el carrito sigue funcionando en memoria', () => {
    const roto = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); } };
    (globalThis as Record<string, unknown>)['localStorage'] = roto;
    const { e, carrito, catalogo } = montar();
    carrito.agregar(catalogo.buscar('1')!);
    e.vaciarEfectos();
    assert.equal(carrito.cantidad(), 1);
  });
});
