import { Directive, ElementRef, afterNextRender, inject, input, numberAttribute, signal } from '@angular/core';

/**
 * Aparición suave al entrar en pantalla. Uso: `<div appReveal>` o `<div [appReveal]="80">` (retraso en ms).
 * Los estilos (.reveal / .visto) están en styles.scss; con "reducir movimiento" se muestra sin animar.
 */
@Directive({
  selector: '[appReveal]',
  host: { class: 'reveal', '[class.visto]': 'visto()', '[style.--d]': 'retraso() + "ms"' },
})
export class Reveal {
  retraso = input(0, { alias: 'appReveal', transform: (v: unknown) => numberAttribute(v, 0) });
  protected readonly visto = signal(false);

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      if (!('IntersectionObserver' in window)) return this.visto.set(true);
      const io = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        this.visto.set(true);
        io.disconnect();
      }, { threshold: 0.12 });
      io.observe(el);
    });
  }
}
