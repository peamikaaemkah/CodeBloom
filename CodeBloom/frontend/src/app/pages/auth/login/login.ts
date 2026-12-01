import { Component, ViewEncapsulation, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  @Output() close = new EventEmitter<void>();
  @Output() switchToRegister = new EventEmitter<void>();

  private authService = inject(AuthService);
  private router = inject(Router);

  username = '';
  password = '';
  rememberMe = false;
  showPassword = false;
  loading = false;

  // Toast state
  toastVisible = false;
  toastType: 'success' | 'error' | 'info' = 'success';
  toastTitle = '';
  toastMessage = '';
  private toastTimer: any;

  handleLogin(): void {
    if (!this.username.trim() || !this.password.trim()) {
      this.showToast('error', 'Login Failed', 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
      return;
    }

    this.loading = true;

    this.authService.login(this.username.trim(), this.password, this.rememberMe).subscribe({
      next: (res) => {
        this.loading = false;

        this.showToast('success', 'Welcome back! 🎉', 'เข้าสู่ระบบสำเร็จ');
        setTimeout(() => {
          this.close.emit();
          if (res.user?.role === 'ADMIN') {
            this.router.navigate(['/admin']);
          }
        }, 1000);
      },
      error: (err) => {
        this.loading = false;
        const msg = err.error?.message || err.error?.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
        this.showToast('error', 'Login Failed', msg);
      }
    });
  }

  showToast(type: 'success' | 'error' | 'info', title: string, message: string): void {
    this.toastType = type;
    this.toastTitle = title;
    this.toastMessage = message;
    this.toastVisible = true;

    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastVisible = false;
    }, 3500);
  }
}
