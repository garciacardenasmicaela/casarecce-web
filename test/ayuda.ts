import { registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import {
  ApplicationRef, EnvironmentInjector, LOCALE_ID, Provider, Type, createEnvironmentInjector, platformCore,
  provideZonelessChangeDetection, runInInjectionContext, ɵINJECTOR_SCOPE,
} from '@angular/core';
import { environment } from '../src/environments/environment';
import { NotificationService } from '../src/app/core/services/notification.service';
import { SupabaseService } from '../src/app/core/services/supabase.service';

registerLocaleData(localeEsAr);

// Los setInterval del código (refresco del catálogo) no deben mantener vivo el proceso de pruebas
const setIntervalOriginal = globalThis.setInterval;
globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
  const t = setIntervalOriginal(...args) as unknown as { unref?: () => void };
  t.unref?.();
  return t;
}) as unknown as typeof setInterval;

export { environment };

/** Respuesta programada de Supabase: { data, error } o una función que la calcula. */
export type Resultado = { data?: unknown; error?: unknown };
export interface Operacion { op: string; args: unknown[] }
export type Respuesta = Resultado | ((operaciones: Operacion[]) => Resultado);

/** Doble de prueba del cliente de Supabase: registra cada llamada y devuelve lo que el test programó. */
export class SupabaseFalso {
  readonly rpcs: { nombre: string; args: unknown }[] = [];
  readonly consultas: { tabla: string; operaciones: Operacion[] }[] = [];
  rpcRespuestas: Record<string, Resultado> = {};
  tablas: Record<string, Respuesta> = {};

  readonly client = {
    rpc: async (nombre: string, args: unknown): Promise<Resultado> => {
      this.rpcs.push({ nombre, args });
      return { data: null, error: null, ...(this.rpcRespuestas[nombre] ?? {}) };
    },
    from: (tabla: string): unknown => {
      const operaciones: Operacion[] = [];
      this.consultas.push({ tabla, operaciones });
      const cadena: Record<string, unknown> = {};
      for (const op of ['select', 'order', 'range', 'limit', 'eq', 'update', 'insert', 'maybeSingle', 'single']) {
        cadena[op] = (...args: unknown[]) => {
          operaciones.push({ op, args });
          return cadena;
        };
      }
      cadena['then'] = (ok: (v: unknown) => unknown, fallo?: (e: unknown) => unknown) => {
        const r = this.tablas[tabla] ?? { data: [], error: null };
        const valor = typeof r === 'function' ? r(operaciones) : r;
        return Promise.resolve({ data: null, error: null, ...valor }).then(ok, fallo);
      };
      return cadena;
    },
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { /* nada */ } } } }) },
  };
}

export class NotificacionFalsa {
  readonly mensajes: string[] = [];
  mostrar(mensaje: string) { this.mensajes.push(mensaje); }
}

export interface Entorno {
  inyector: EnvironmentInjector;
  supabase: SupabaseFalso;
  avisos: NotificacionFalsa;
  crear<T>(clase: Type<T>): T;
  obtener<T>(clase: Type<T>): T;
  /** Ejecuta los effect() pendientes (por ejemplo el guardado del carrito). */
  vaciarEfectos(): void;
}

/** Inyector "raíz" nuevo por test, con Supabase y avisos falsos (se pueden pisar con `extra`). */
export function crearEntorno(extra: Provider[] = []): Entorno {
  const supabase = new SupabaseFalso();
  const avisos = new NotificacionFalsa();
  const inyector = createEnvironmentInjector(
    [
      provideZonelessChangeDetection(),
      { provide: ɵINJECTOR_SCOPE, useValue: 'root' },
      { provide: LOCALE_ID, useValue: 'es-AR' },
      { provide: SupabaseService, useValue: supabase },
      { provide: NotificationService, useValue: avisos },
      ...extra,
    ],
    platformCore().injector as EnvironmentInjector,
  );
  return {
    inyector, supabase, avisos,
    crear: clase => runInInjectionContext(inyector, () => new clase()),
    obtener: clase => inyector.get(clase),
    vaciarEfectos: () => inyector.get(ApplicationRef).tick(),
  };
}

/** localStorage en memoria (Node no lo trae). */
export function instalarAlmacenamiento(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  const almacen = {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, String(v)),
    removeItem: (k: string) => void datos.delete(k),
    clear: () => datos.clear(),
  };
  (globalThis as Record<string, unknown>)['localStorage'] = almacen;
  return { datos, almacen };
}

/** `document` y `window` mínimos para servicios que escuchan visibilidad o abren WhatsApp. */
export function instalarNavegador() {
  const abiertos: string[] = [];
  const escuchas = new Map<string, Set<() => void>>();
  const navegador = { abiertos, bloquearPopups: false, href: '' };
  const ventana = {
    open: (url: string) => {
      abiertos.push(url);
      return navegador.bloquearPopups ? null : { opener: 'x' };
    },
    location: {
      get href() { return navegador.href; },
      set href(v: string) { navegador.href = v; },
      hash: '',
      origin: 'http://localhost',
    },
  };
  const doc = {
    visibilityState: 'visible',
    addEventListener: (n: string, f: () => void) => { (escuchas.get(n) ?? escuchas.set(n, new Set()).get(n)!).add(f); },
    removeEventListener: (n: string, f: () => void) => { escuchas.get(n)?.delete(f); },
  };
  Object.assign(globalThis, { window: ventana, document: doc });
  return { navegador, doc, escuchas };
}

/** Espera a que se resuelvan las promesas pendientes. */
export const esperar = () => new Promise<void>(r => setTimeout(r, 0));
