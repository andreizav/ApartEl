import { ChangeDetectionStrategy, Component, ElementRef, Input, afterNextRender, booleanAttribute, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Notes, copyText } from '../core/actions';
import { Prefs } from '../core/prefs';
import { ICONS, IconName } from './icons';

@Component({
  selector: 'ui-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: { '[innerHTML]': 'svg()', class: 'inline-flex shrink-0', 'aria-hidden': 'true' },
})
export class Icon {
  private readonly safe = inject(DomSanitizer);
  readonly name = input.required<IconName>();
  readonly size = input(18);
  readonly svg = computed(() => this.safe.bypassSecurityTrustHtml(
    `<svg width="${this.size()}" height="${this.size()}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"${this.name() === 'loader-circle' ? ' class="spin"' : ''}>${ICONS[this.name()]}</svg>`));
}

/** Window on a computer, sheet from the bottom on a phone. Escape and a click outside close it. */
@Component({
  selector: 'ui-dialog',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #box tabindex="-1" class="sheet outline-none fixed inset-x-0 bottom-0 top-auto m-0 flex max-h-[94dvh] w-full flex-col rounded-t-2xl border border-line bg-surface p-0 text-ink shadow-pop
      sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[88dvh] sm:rounded-2xl" [class]="width()" (cancel)="$event.preventDefault(); closed.emit()" (mousedown)="outside($event)">
      <header class="flex items-center gap-3 border-b border-line py-2.5 pl-5 pr-2.5">
        <h2 class="min-w-0 flex-1 truncate text-lg font-semibold">{{ title() }}</h2>
        <ng-content select="[head]" />
        <button type="button" class="btn btn-quiet btn-icon" (click)="closed.emit()" [attr.aria-label]="t('Закрыть', 'Close')"><ui-icon name="x" /></button>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"><ng-content /></div>
      <footer class="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] empty:hidden"><ng-content select="[foot]" /></footer>
    </dialog>`,
})
export class Dialog {
  readonly t = inject(Prefs).t;
  readonly title = input('');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly closed = output<void>();
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  readonly width = computed(() => ({ sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl', xl: 'sm:max-w-6xl' })[this.size()]);
  constructor() {
    afterNextRender(() => {
      const el = this.box().nativeElement;
      el.showModal();
      // Browsers would put the focus on the close button.
      el.focus();
    });
  }
  outside(e: MouseEvent) {
    const el = this.box().nativeElement;
    if (e.target !== el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.closed.emit();
  }
}

@Component({
  selector: 'ui-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
      <div class="min-w-0 flex-1 basis-48">
        <h1 class="text-2xl font-semibold tracking-tight">{{ title() }}</h1>
        @if (note()) { <p class="mt-0.5 max-w-[68ch] text-sm text-soft">{{ note() }}</p> }
      </div>
      <div class="flex flex-wrap items-center gap-2 empty:hidden"><ng-content select="[tools]" /></div>
    </div>
    <ng-content />`,
  host: { class: 'mx-auto block w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-7' },
})
export class Page {
  readonly title = input.required<string>();
  readonly note = input('');
}

@Component({
  selector: 'ui-empty',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-icon [name]="icon()" [size]="28" class="text-faint" />
    <p class="mt-3 text-base font-semibold">{{ title() }}</p>
    @if (text()) { <p class="mt-1 max-w-[52ch] text-sm text-soft">{{ text() }}</p> }
    <div class="mt-4 flex flex-wrap justify-center gap-2 empty:hidden"><ng-content /></div>`,
  host: { class: 'flex flex-col items-center px-6 py-12 text-center' },
})
export class Empty {
  readonly icon = input<IconName>('info');
  readonly title = input.required<string>();
  readonly text = input('');
}

/** Shown while a screen has no data yet, or when loading failed. */
@Component({
  selector: 'ui-wait',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) {
      <ui-icon name="triangle-alert" [size]="24" class="text-bad" />
      <p class="mt-2 text-sm text-soft">{{ error() }}</p>
      <button type="button" class="btn mt-3" (click)="retry.emit()"><ui-icon name="refresh-cw" [size]="16" />{{ t('Повторить', 'Try again') }}</button>
    } @else {
      <ui-icon name="loader-circle" [size]="24" class="text-faint" /><span class="sr-only">{{ t('Загрузка', 'Loading') }}</span>
    }`,
  host: { class: 'flex flex-col items-center justify-center px-6 py-14 text-center', role: 'status' },
})
export class Wait {
  readonly t = inject(Prefs).t;
  readonly error = input<string | null>(null);
  readonly retry = output<void>();
}

@Component({
  selector: 'ui-copy',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button" class="btn" [class.btn-sm]="small()" (click)="copy()"><ui-icon [name]="done() ? 'check' : 'copy'" [size]="16" />{{ done() ? t('Скопировано', 'Copied') : label() || t('Копировать', 'Copy') }}</button>`,
})
export class Copy {
  readonly t = inject(Prefs).t;
  private readonly notes = inject(Notes);
  readonly text = input.required<string>();
  readonly label = input('');
  readonly small = input(false, { transform: booleanAttribute });
  readonly done = signal(false);
  async copy() {
    if (await copyText(this.text())) {
      this.done.set(true);
      setTimeout(() => this.done.set(false), 1800);
    } else this.notes.show(this.t('Не удалось скопировать. Выделите текст вручную.', 'Copying failed. Select the text by hand.'), 'bad');
  }
}

/** Button that opens the file picker. */
@Component({
  selector: 'ui-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<label class="btn focus-within:outline focus-within:outline-2 focus-within:outline-accent" [class]="look" [class.opacity-50]="disabled()">
      <ng-content /><input type="file" class="sr-only" [accept]="accept()" [multiple]="multiple()" [disabled]="disabled()" (change)="pick($event)" /></label>`,
})
export class Files {
  @Input() look = '';
  readonly accept = input('');
  readonly multiple = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  readonly picked = output<File[]>();
  pick(e: Event) {
    const el = e.target as HTMLInputElement;
    const files = [...(el.files ?? [])];
    // The same file may be chosen again.
    el.value = '';
    if (files.length) this.picked.emit(files);
  }
}

@Component({
  selector: 'ui-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '{{ letters() }}',
  host: { class: 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sunken text-[13px] font-semibold text-soft', 'aria-hidden': 'true' },
})
export class Avatar {
  readonly name = input('');
  readonly letters = computed(() => this.name().replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?');
}

/** Small list of extra actions behind one button. */
@Component({
  selector: 'ui-menu',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="btn btn-quiet btn-icon" [class.btn-sm]="small()" (click)="open.set(!open())" [attr.aria-expanded]="open()" [attr.aria-label]="label() || t('Действия', 'Actions')"><ui-icon [name]="icon()" /></button>
    @if (open()) { <div class="absolute right-0 top-full z-30 mt-1 flex min-w-52 flex-col rounded-xl border border-line bg-surface p-1 shadow-pop" (click)="open.set(false)"><ng-content /></div> }`,
  host: { class: 'relative inline-flex', '(document:pointerdown)': 'away($event)', '(keydown.escape)': 'open.set(false)' },
})
export class Menu {
  readonly t = inject(Prefs).t;
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly icon = input<IconName>('ellipsis');
  readonly label = input('');
  readonly small = input(false, { transform: booleanAttribute });
  readonly open = signal(false);
  away(e: Event) { if (this.open() && !this.el.nativeElement.contains(e.target as Node)) this.open.set(false); }
}

/** Messages at the edge of the screen and the "are you sure" window. */
@Component({
  selector: 'ui-notes',
  imports: [Dialog, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #layer popover="manual" class="pointer-events-none inset-x-3 bottom-20 top-auto m-0 w-auto flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 text-ink [&:popover-open]:flex sm:bottom-6" role="status" aria-live="polite">
      @for (n of notes.toasts(); track n.id) {
        <div class="pointer-events-auto flex max-w-lg items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-pop">
          <ui-icon [name]="n.kind === 'ok' ? 'circle-check' : 'circle-alert'" [class]="n.kind === 'ok' ? 'text-good' : 'text-bad'" />
          <span class="min-w-0 break-words">{{ n.text }}</span>
          <button type="button" class="-mr-1 cursor-pointer text-faint hover:text-ink" (click)="notes.drop(n.id)" [attr.aria-label]="t('Закрыть', 'Close')"><ui-icon name="x" [size]="16" /></button>
        </div>
      }
    </div>
    @if (notes.question(); as q) {
      <ui-dialog size="sm" [title]="q.title" (closed)="q.done(false)">
        <p class="whitespace-pre-line text-sm text-soft">{{ q.text }}</p>
        <ng-container foot>
          <button type="button" class="btn" (click)="q.done(false)">{{ t('Отмена', 'Cancel') }}</button>
          <button type="button" class="btn" [class]="q.danger ? 'btn-danger' : 'btn-primary'" (click)="q.done(true)">{{ q.action }}</button>
        </ng-container>
      </ui-dialog>
    }`,
})
export class NotesHost {
  readonly t = inject(Prefs).t;
  readonly notes = inject(Notes);
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  constructor() {
    // Shown again for every message, which puts it above a dialog opened in the meantime.
    effect(() => {
      const el = this.layer().nativeElement;
      const any = this.notes.toasts().length > 0;
      if (el.matches(':popover-open')) el.hidePopover();
      if (any) el.showPopover();
    });
  }
}
