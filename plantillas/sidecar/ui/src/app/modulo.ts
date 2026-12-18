import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ARGOS, ErrorArgos } from '@argos/ui';

@Component({
  selector: '__ELEMENTO__-raiz',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="contenido">
      <h2>__TITULO__</h2>
      <p>Workspace: {{ workspace() ?? 'ninguno' }}</p>
      <button class="btn primary" type="button" (click)="saludar()" [disabled]="ocupado()">
        Saludar
      </button>
      @if (respuesta()) {
        <p>{{ respuesta() }}</p>
      }
      @if (evento()) {
        <p class="evento">Último evento: {{ evento() }}</p>
      }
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
    .evento {
      color: var(--muted, gray);
    }
  `,
})
export class Modulo {
  private readonly argos = inject(ARGOS);
  protected readonly workspace = signal(this.argos.workspace.actual()?.nombre ?? null);
  protected readonly respuesta = signal('');
  protected readonly evento = signal('');
  protected readonly ocupado = signal(false);

  constructor() {
    const quitar = [
      this.argos.workspace.alCambiar((ws) => this.workspace.set(ws?.nombre ?? null)),
      this.argos.escuchar('saludo', (d) => this.evento.set((d as { texto: string }).texto)),
      this.argos.comandos.manejar('__ID__.saludar', () => this.saludar()),
    ];
    inject(DestroyRef).onDestroy(() => quitar.forEach((q) => q()));
  }

  protected async saludar() {
    this.ocupado.set(true);
    try {
      const nombre = this.argos.ajustes.leer<string>('nombre') ?? 'mundo';
      const r = await this.argos.invocar<{ texto: string }>('saludar', { nombre });
      this.respuesta.set(r.texto);
    } catch (e) {
      this.argos.avisos.error((e as ErrorArgos).mensaje ?? String(e));
    } finally {
      this.ocupado.set(false);
    }
  }
}
