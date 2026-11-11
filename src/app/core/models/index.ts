export type EstadoLocal = 'abierto' | 'encargos_fin_de_semana' | 'cerrado';
export type CategoriaSlug = 'pastas' | 'freezados' | 'dulces';
export type CategoriaFiltro = CategoriaSlug | 'all';

export interface Categoria {
  slug: CategoriaFiltro;
  nombre: string;
  titulo: string; // encabezado de la sección de catálogo
  icono: string;  // nombre de Material Icon
}

export interface Producto {
  id: string;
  categoria: CategoriaSlug;
  nombre: string;
  descripcion: string;
  precio: number;
  porciones: string; // ej: "Caja x 12 u. • Rinde 2 platos abundantes"
  imagen_url: string | null;
  stock: number; // unidades disponibles hoy (0 = agotado)
}

export type NuevoProducto = Omit<Producto, 'id' | 'imagen_url'>;

/** Imagen elegida en el admin: archivo subido o link, con vista previa. */
export interface ImagenNueva {
  archivo: File | null;
  url: string;
  vistaPrevia: string;
}

export interface DatosCliente {
  nombre: string;
  whatsapp: string;
  email: string;
}

/** Datos para pedir el 10% OFF: el DNI es lo que evita pedir el beneficio más de una vez. */
export interface DatosDescuento {
  nombre: string;
  dni: string;
  email: string;
}

export interface Cliente extends DatosCliente {
  id?: string;
  dni?: string | null;
  created_at?: string;
  codigo?: CodigoDescuento | null;
}

/** Código de 10% OFF de primera compra (uno por cliente, un solo uso, vence a los 7 días). */
export interface CodigoDescuento {
  codigo: string; // 8 caracteres sin guion
  creado_at: string;
  expira_at: string;
  usado_at: string | null;
}

export type EstadoCodigo = 'vigente' | 'usado' | 'vencido';

export type ResultadoSolicitud =
  | 'nuevo' | 'renovado' | 'reenviado' | 'espera'
  | 'usado' | 'email_invalido' | 'dni_invalido' | 'dni_registrado' | 'email_en_uso' | 'demasiados_intentos' | 'error';

export interface ResultadoValidacion {
  valido: boolean;
  motivo?: 'inexistente' | 'usado' | 'vencido' | 'demasiados_intentos' | 'error';
}

/** `error` = no se pudo consultar (red / servidor): el código NO se consumió y se puede reintentar. */
export type ResultadoCanje = 'ok' | 'invalido' | 'error';

export interface LineaCarrito {
  productoId: string;
  cantidad: number;
}

export interface ItemCarrito {
  producto: Producto;
  cantidad: number;
}

export type MetodoEntrega = 'retiro' | 'uber_flash';
export type MetodoPago = 'transferencia' | 'efectivo';

export interface DatosPedido extends DatosCliente {
  cuando: string;
  entrega: MetodoEntrega;
  pago: MetodoPago;
  efectivoCon: string;
  notas: string;
}

export interface Novedad {
  id?: string;
  titulo: string;
  mensaje: string;
  enviada_at?: string | null;
}

/** Foto fija del pedido al momento de confirmarlo (lo que se envía por WhatsApp). */
export interface ResumenPedido {
  numero: string;
  fecha: Date;
  items: ItemCarrito[];
  subtotal: number;
  descuento: number;
  total: number;
  descuentoAplicado: boolean;
  codigoDescuento: string | null;
  /** El pedido se envió con el local cerrado (queda como encargo). */
  localCerrado: boolean;
}

export type EstadoPedido = 'nuevo' | 'confirmado' | 'entregado' | 'cancelado';

/** Pedido guardado en el historial del local. */
export interface PedidoRegistrado {
  id?: string;
  numero: string;
  nombre: string;
  whatsapp: string;
  email: string | null;
  items: { nombre: string; cantidad: number; precio: number }[];
  subtotal: number;
  descuento: number;
  total: number;
  codigo_descuento: string | null;
  cuando: string | null;
  entrega: string;
  pago: string;
  notas: string | null;
  estado: EstadoPedido;
  created_at: string;
}
