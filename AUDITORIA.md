# Auditoría del código · Casarecce-web

Alcance: Angular (servicios, componentes, formularios), Supabase (SQL, RLS, funciones, Edge Function), estilos y HTML.
Estado: los puntos marcados ✅ ya están corregidos en el código; los ⚠️ necesitan una decisión tuya.

## Crítico / alto
| # | Hallazgo | Estado |
|---|---|---|
| 1 | `es_admin()` solo comparaba el email del token: un cliente que entre con Facebook/Apple con un email sin verificar igual al de un dueño podía ser admin. | ✅ migración `0008` (exige email confirmado + ingreso por email) |
| 2 | Límite de intentos por IP usaba la primera IP de `X-Forwarded-For`, que el cliente puede inventar (se saltaba el límite). | ✅ `0008` (usa `cf-connecting-ip` / `x-real-ip`) |
| 3 | Error de red al canjear el 10% OFF se tomaba como "código inválido": se le quitaba el descuento al cliente sin haber consumido el código. | ✅ `canjear` devuelve `ok / invalido / error`; con error se conserva y se puede reintentar |
| 4 | Ajustar stock leía y escribía (dos dueños a la vez se pisaban). | ✅ función SQL atómica `ajustar_stock` |
| 5 | Número de pedido = últimos 5 caracteres de `Date.now()` en base 36: se repetía cada ~16 h. | ✅ 6 caracteres al azar sin letras confusas |
| 6 | Doble toque en "Enviar pedido" podía canjear el código dos veces. | ✅ `enviando` bloquea el reingreso |
| 7 | `registrar_pedido` aceptaba importes incoherentes (subtotal − descuento ≠ total) y `items` de cualquier tamaño. | ✅ `0008` valida |

## Medio
| # | Hallazgo | Estado |
|---|---|---|
| 8 | WhatsApp del cliente: no sacaba el "15" (`381 15 555-1234` → número inválido en wa.me) ni agregaba el 9 a `54 381…`. | ✅ `normalizarTelefonoAR` |
| 9 | `cambiarEstado` del pedido comparaba por referencia y decía "ok" aunque RLS no actualizara nada. | ✅ por `id` y verificando filas |
| 10 | Panel de pedidos traía 300 de golpe, sin paginar. | ✅ páginas de 50 + "Ver pedidos anteriores" |
| 11 | Catálogo: un `setInterval` y un listener que nunca se limpiaban, y una respuesta lenta vieja podía pisar a una nueva. | ✅ `DestroyRef` + contador de cargas |
| 12 | `find(...)!` sin respaldo (`ESTADOS_LOCAL`, entrega/pago del mensaje, copiar código, stock) podía lanzar excepciones. | ✅ valores por defecto |
| 13 | Si fallaba `registrar` del pedido, la promesa quedaba sin capturar. | ✅ `.catch` y WhatsApp se abre antes |
| 14 | Estado del local con valor desconocido en la base se aceptaba sin validar. | ✅ se valida |
| 15 | Modo demo devolvía `renovado` en vez de `nuevo` (distinto a la función SQL). | ✅ |
| 16 | Faltaban índices (`pedidos(estado, created_at)`, `pedidos(cliente_id)`, `productos(categoria)`) y tope de stock en la base. | ✅ `0008` |

## Pendiente / decisiones tuyas
- ⚠️ **Reserva de stock**: hoy el stock no baja al pedir; lo descuenta el local a mano. Opciones A/B/C que te pasé (recomiendo C: reserva de 15 min + confirmación del local).
- ⚠️ **Número de WhatsApp**: el enlace usa `5493812102630` pero en el sitio se muestra `+54 9 381 526-7382`. Confirmá cuál es el correcto (`environment.ts` y `local.config.ts`).
- ⚠️ `registrar_pedido` confía en los precios que manda el navegador (solo valida coherencia). Para evitar precios alterados habría que calcular el total en la base a partir de `productos` (requiere mandar `id` de producto en vez de nombre).
- ⚠️ Novedades por email: la pantalla guarda pero no envía (falta proveedor de correo).
- Imágenes: el catálogo carga fotos de Unsplash por defecto; conviene subir fotos propias al bucket `productos`.

## Cómo aplicar
1. Ejecutar `supabase/migrations/0008_endurecimiento_auditoria.sql` en el SQL Editor (se puede correr más de una vez).
2. Tests: `npm run test:unit` (usa el runner de Node, no necesita instalar nada nuevo).
