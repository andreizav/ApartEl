import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Api } from './core/api';
import { Store } from './core/store';
import { NotesHost } from './ui/kit';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, NotesHost],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet /><ui-notes />`,
})
export class App {
  constructor() {
    const router = inject(Router);
    const store = inject(Store);
    inject(Api).onExpired = () => {
      store.signOut();
      void router.navigateByUrl('/login');
    };
  }
}
