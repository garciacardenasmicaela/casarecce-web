/** Sin 0/O/1/I para que se pueda dictar por teléfono sin confusiones. */
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Número de pedido de 6 caracteres (~10^9 combinaciones). Antes se usaban los últimos 5 dígitos de Date.now()
 * en base 36, que se repetían cada ~16 horas. `azar` se inyecta para poder testearlo.
 */
export function generarNumeroPedido(azar: () => number = Math.random): string {
  return Array.from({ length: 6 }, () => ALFABETO[Math.floor(azar() * ALFABETO.length) % ALFABETO.length]).join('');
}
