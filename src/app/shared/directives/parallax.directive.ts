import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/**
 * Mueve el elemento con el mouse (efecto de profundidad), en sentido contrario al cursor.
 * Uso: `<div [appParallax]="zona">`, donde `zona` es el contenedor que escucha el mouse.
 * Solo en dispositivos con mouse y sin "reducir movimiento".
 */
@Directive({
  selector: '[appParallax]',
  host: { style: 'will-change: transform; transition: transform 0.2s ease-out' },
})
export class Parallax {
  zona = input.required<HTMLElement>({ alias: 'appParallax' });
  /** Desplazamiento máximo en px (horizontal, vertical). */
  alcance = input<[number, number]>([18, 14]);

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (!matchMedia('(hover: hover)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const zona = this.zona();
      const mover = (e: MouseEvent) => {
        const r = zona.getBoundingClientRect();
        const [ax, ay] = this.alcance();
        el.style.transform = `translate(${((e.clientX - r.left) / r.width - 0.5) * -ax}px, ${((e.clientY - r.top) / r.height - 0.5) * -ay}px)`;
      };
      const volver = () => (el.style.transform = '');
      zona.addEventListener('mousemove', mover);
      zona.addEventListener('mouseleave', volver);
      destroy.onDestroy(() => { zona.removeEventListener('mousemove', mover); zona.removeEventListener('mouseleave', volver); });
    });
  }
}
