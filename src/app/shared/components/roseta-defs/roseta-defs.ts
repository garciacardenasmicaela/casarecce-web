import { Component } from '@angular/core';
import { ROSETA_PATH } from '../brand-mark/brand-mark';

/**
 * Define una sola vez el recorte `#clip-roseta` (roseta de 8 lóbulos, en proporciones 0–1).
 * Cualquier elemento lo usa con el mixin `m.roseta` de los estilos.
 */
@Component({
  selector: 'app-roseta-defs',
  template: `
    <svg width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute">
      <defs>
        <clipPath id="clip-roseta" clipPathUnits="objectBoundingBox">
          <path [attr.d]="path" transform="scale(0.01)" />
        </clipPath>
      </defs>
    </svg>`,
})
export class RosetaDefs {
  protected readonly path = ROSETA_PATH;
}
