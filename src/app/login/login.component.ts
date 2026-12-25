import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../shared/api.service';
import { I18nService } from '../shared/i18n.service';
import { ThemeService } from '../shared/theme.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
})
export class LoginComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly apiService = inject(ApiService);
  readonly i18n = inject(I18nService);
  readonly theme = inject(ThemeService);

  readonly authMode = signal<'login' | 'register'>('login');
  readonly showPassword = signal(false);
  readonly isLoading = signal(false);
  readonly errorMessage = signal('');
  readonly dbStatus = signal<'checking' | 'ok' | 'offline'>('checking');

  readonly loginForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8)],
    }),
    rememberMe: new FormControl(false, { nonNullable: true }),
  });

  readonly registerForm = new FormGroup({
    orgName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8)],
    }),
  });

  ngOnInit(): void {
    const remembered =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem('apartel_remembered_email')
        : null;
    if (remembered) {
      this.loginForm.patchValue({ email: remembered, rememberMe: true });
    }
    this.apiService.checkHealth().subscribe((res) => {
      this.dbStatus.set(res.ok ? 'ok' : 'offline');
    });
  }

  setMode(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.errorMessage.set('');
  }

  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  onLogin(): void {
    this.errorMessage.set('');
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }
    const { email, password, rememberMe } = this.loginForm.getRawValue();
    this.isLoading.set(true);
    this.apiService.login(email, password).subscribe((result) => {
      this.isLoading.set(false);
      if (result.success) {
        if (typeof localStorage !== 'undefined') {
          if (rememberMe) localStorage.setItem('apartel_remembered_email', email.trim());
          else localStorage.removeItem('apartel_remembered_email');
        }
        this.router.navigate(['/dashboard']);
      } else {
        this.errorMessage.set(result.error || 'Login failed');
      }
    });
  }

  onRegister(): void {
    this.errorMessage.set('');
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    const { orgName, email, password } = this.registerForm.getRawValue();
    this.isLoading.set(true);
    this.apiService.register(orgName, email, password).subscribe((result) => {
      this.isLoading.set(false);
      if (result.success) {
        this.router.navigate(['/dashboard']);
      } else {
        this.errorMessage.set(result.error || 'Registration failed');
      }
    });
  }
}
