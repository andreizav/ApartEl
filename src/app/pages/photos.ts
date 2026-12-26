import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Notes, busy } from '../core/actions';
import { Api } from '../core/api';
import { Prefs } from '../core/prefs';
import { Photo } from '../core/types';
import { Files, Icon } from '../ui/kit';

/** Photos of a property or a task: add several at once, open, remove. */
@Component({
  selector: 'app-photos',
  imports: [Files, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center gap-2">
      @for (p of photos(); track p.ref; let i = $index) {
        <div class="relative">
          <a [href]="p.url" target="_blank" rel="noopener"><img [src]="p.url" [alt]="t('Фото', 'Photo') + ' ' + (i + 1)" loading="lazy" class="h-24 w-24 rounded-lg bg-sunken object-cover sm:h-28 sm:w-28" /></a>
          <button type="button" class="absolute right-1 top-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md bg-surface/90 text-ink shadow-card hover:text-bad" (click)="changed.emit(without(p))" [attr.aria-label]="t('Убрать фото', 'Remove photo') + ' ' + (i + 1)"><ui-icon name="x" [size]="15" /></button>
        </div>
      }
      <ui-files accept="image/*" multiple [disabled]="work.on()" (picked)="add($event)"><ui-icon [name]="work.on() ? 'loader-circle' : 'camera'" />{{ t('Добавить фото', 'Add photos') }}</ui-files>
    </div>`,
})
export class Photos {
  readonly t = inject(Prefs).t;
  private readonly api = inject(Api);
  private readonly notes = inject(Notes);
  readonly work = busy();
  readonly photos = input.required<Photo[]>();
  readonly changed = output<Photo[]>();
  without(p: Photo) { return this.photos().filter((x) => x !== p); }
  async add(files: File[]) {
    await this.work.run(async () => {
      const results = await Promise.allSettled(files.map((f) => this.api.upload<Photo>('/files/photo', [f])));
      const saved = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      if (saved.length) this.changed.emit([...this.photos(), ...saved]);
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) this.notes.show((failed.reason as Error).message, 'bad');
    });
  }
}
