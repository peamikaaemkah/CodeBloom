import { Component, ViewEncapsulation, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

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

  private http = inject(HttpClient);

  username = '';
  fullName = '';
  password = '';
  showPassword = false;
  agreeTerms = false;

  // Password strength
  passwordScore = 0;
  strengthColor = '#94a3b8';
  strengthLabel = '';

  // Toast state
  toastVisible = false;
  toastType: 'success' | 'error' | 'info' = 'success';
  toastTitle = '';
  toastMessage = '';

  checkPasswordStrength(password: string): void {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    const colors = ['#ef4444', '#f97316', '#2563eb', '#22c55e'];
    const labels = ['Weak', 'Fair', 'Good', 'Strong'];

    this.passwordScore = score;

    if (password.length === 0) {
      this.strengthLabel = '';
      this.strengthColor = '#94a3b8';
    } else {
      this.strengthLabel = labels[score - 1] || 'Too short';
      this.strengthColor = colors[score - 1] || '#94a3b8';
    }
  }

  handleRegister(): void {
    if (!this.agreeTerms) {
      this.showToast('error', 'Terms required', 'Please agree to the Terms of Service.');
      return;
    }

    if (!this.username || !this.fullName || !this.password) {
      this.showToast('error', 'Registration Failed', 'Please fill in all fields.');
      return;
    }

    this.http.post<any>('http://localhost:3000/api/auth/register', {
      username: this.username,
      fullName: this.fullName,
      password: this.password
    }).subscribe({
      next: (response) => {
        this.showToast('success', 'Account created! ✨', 'Redirecting to login...');
        setTimeout(() => {
          this.switchToLogin.emit();
        }, 1500);
      },
      error: (err) => {
        console.error('Registration error:', err);
        const errorMessage = err.error?.message || err.error?.error || 'Could not connect to server.';
        this.showToast('error', 'Registration Failed', errorMessage);
      }
    });
  }

  showToast(type: 'success' | 'error' | 'info', title: string, message: string): void {
    this.toastType = type;
    this.toastTitle = title;
    this.toastMessage = message;
    this.toastVisible = true;

    setTimeout(() => {
      this.toastVisible = false;
    }, 4000);
  }
}
