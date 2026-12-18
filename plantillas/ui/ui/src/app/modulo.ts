import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ARGOS } from '@argos/ui';

@Component({
  selector: '__ELEMENTO__-raiz',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="contenido">
      <h2>__TITULO__</h2>
      <p>Workspace: {{ workspace() ?? 'ninguno' }}</p>
      <button class="btn primary" type="button" (click)="saludar()">Saludar</button>
    </section>
  `,
  // Los colores, fuentes y botones vienen de Core: usa sus variables y clases.
  styles: `
    .contenido {
      display: grid;
      gap: var(--space-3, 12px);
      padding: var(--space-6, 24px);
      max-width: 520px;
    }
  `,
})
export class Modulo {
  private readonly argos = inject(ARGOS);
  protected readonly workspace = signal(this.argos.workspace.actual()?.nombre ?? null);

  constructor() {
    const quitar = [
      this.argos.workspace.alCambiar((ws) => this.workspace.set(ws?.nombre ?? null)),
      this.argos.comandos.manejar('__ID__.saludar', () => this.saludar()),
    ];
    inject(DestroyRef).onDestroy(() => quitar.forEach((q) => q()));
  }

  protected saludar() {
    const nombre = this.argos.ajustes.leer<string>('nombre') ?? 'mundo';
    this.argos.avisos.info(`Hola, ${nombre}`);
  }
}
