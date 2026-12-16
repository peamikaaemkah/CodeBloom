import { Component, ViewEncapsulation, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

// Same rules as backend/src/routes/auth.routes.js
const USERNAME_REGEX = /^[a-z0-9._-]{3,100}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-register',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule],
  templateUrl: './register.html',
  styleUrl: './register.css'
})
export class Register {
  @Output() close = new EventEmitter<void>();
  @Output() switchToLogin = new EventEmitter<void>();

  private authService = inject(AuthService);
  private router = inject(Router);

  fullName = '';
  username = '';
  email = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  loading = false;

  // Password strength
  passwordScore = 0;
  strengthColor = '#94a3b8';
  strengthLabel = '';

  // Toast state
  toastVisible = false;
  toastType: 'success' | 'error' | 'info' = 'success';
  toastTitle = '';
  toastMessage = '';
  private toastTimer: any;

  usernameOk(): boolean {
    return USERNAME_REGEX.test(this.username.trim());
  }

  emailOk(): boolean {
    const e = this.email.trim();
    return !e || (EMAIL_REGEX.test(e) && e.length <= 100);
  }

  checkPasswordStrength(password: string): void {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    const colors = ['#ef4444', '#f97316', '#2563eb', '#22c55e'];
    const labels = ['ความปลอดภัยต่ำ', 'พอใช้', 'ดี', 'ปลอดภัยมาก'];

    this.passwordScore = password.length >= 8 ? score : 0;
    if (!password) {
      this.strengthLabel = '';
      this.strengthColor = '#94a3b8';
    } else if (password.length < 8) {
      this.strengthLabel = `ยังสั้นไป (${password.length}/8 ตัวอักษร)`;
      this.strengthColor = '#ef4444';
    } else {
      this.strengthLabel = labels[score - 1];
      this.strengthColor = colors[score - 1];
    }
  }

  /** Checks the form with the backend's rules; returns the first problem or '' */
  private validate(): string {
    if (!this.fullName.trim() || !this.username.trim() || !this.password || !this.confirmPassword) {
      return 'กรุณากรอกข้อมูลให้ครบทุกช่อง';
    }
    if (this.fullName.trim().length > 100) return 'ชื่อต้องยาวไม่เกิน 100 ตัวอักษร';
    if (!this.usernameOk()) return 'ชื่อผู้ใช้ใช้ได้เฉพาะภาษาอังกฤษตัวเล็ก ตัวเลข และ . _ - อย่างน้อย 3 ตัวอักษร';
    if (!this.emailOk()) return 'รูปแบบอีเมลไม่ถูกต้อง';
    if (this.password.length < 8) return 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร';
    if (this.password !== this.confirmPassword) return 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน';
    return '';
  }

  handleRegister(): void {
    const problem = this.validate();
    if (problem) {
      this.showToast('error', 'สมัครสมาชิกไม่สำเร็จ', problem);
      return;
    }

    this.loading = true;
    const username = this.username.trim().toLowerCase();
    this.authService
      .register({
        username,
        fullName: this.fullName.trim(),
        password: this.password,
        confirmPassword: this.confirmPassword,
        ...(this.email.trim() ? { email: this.email.trim().toLowerCase() } : {}),
      })
      .subscribe({
        next: () => {
          // Account created: sign in right away and go to the dashboard (it starts with the Pre-test)
          this.authService.login(username, this.password, false).subscribe({
            next: () => {
              this.loading = false;
              this.showToast('success', 'สมัครสมาชิกสำเร็จ', 'กำลังพาไปที่แดชบอร์ด...');
              setTimeout(() => {
                this.close.emit();
                this.router.navigate(['/app/dashboard']);
              }, 900);
            },
            error: () => {
              this.loading = false;
              this.showToast('success', 'สมัครสมาชิกสำเร็จ', 'กรุณาเข้าสู่ระบบด้วยบัญชีใหม่');
              setTimeout(() => this.switchToLogin.emit(), 1200);
            },
          });
        },
        error: (err) => {
          this.loading = false;
          const msg = err.status === 0
            ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบว่า backend ทำงานอยู่'
            : err.error?.error || err.error?.message || 'สมัครสมาชิกไม่สำเร็จ กรุณาลองใหม่';
          this.showToast('error', 'สมัครสมาชิกไม่สำเร็จ', msg);
        },
      });
  }

  showToast(type: 'success' | 'error' | 'info', title: string, message: string): void {
    this.toastType = type;
    this.toastTitle = title;
    this.toastMessage = message;
    this.toastVisible = true;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastVisible = false), 4000);
  }
}
