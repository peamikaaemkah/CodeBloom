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
      this.showToast('error', 'เข้าสู่ระบบไม่สำเร็จ', 'กรุณากรอกชื่อผู้ใช้หรืออีเมล และรหัสผ่าน');
      return;
    }

    this.loading = true;

    this.authService.login(this.username.trim(), this.password, this.rememberMe).subscribe({
      next: (res) => {
        this.loading = false;

        this.showToast('success', 'เข้าสู่ระบบสำเร็จ', `ยินดีต้อนรับ ${res.user?.fullName || res.user?.name || res.user?.username || ''}`.trim());
        setTimeout(() => {
          this.close.emit();
          // Admins go to the admin area, learners to their dashboard
          this.router.navigate([res.user?.role === 'ADMIN' ? '/admin' : '/app/dashboard']);
        }, 800);
      },
      error: (err) => {
        this.loading = false;
        // status 0 = the request never reached the backend (not running / wrong port)
        const msg = err.status === 0
          ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบว่า backend (npm run dev) ทำงานอยู่ที่พอร์ต 3000'
          : err.error?.error || err.error?.message || 'ชื่อผู้ใช้/อีเมลหรือรหัสผ่านไม่ถูกต้อง';
        this.showToast('error', 'เข้าสู่ระบบไม่สำเร็จ', msg);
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
