import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_BASE_URL } from '../api-config';

export interface AuthUser {
  id: number;
  email?: string;
  name?: string;
  fullName?: string;
  username: string;
  role: 'STUDENT' | 'ADMIN';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private readonly API_URL = `${API_BASE_URL}/auth`;

  currentUser = signal<AuthUser | null>(this.loadStoredUser());

  private loadStoredUser(): AuthUser | null {
    const raw = localStorage.getItem('user') || sessionStorage.getItem('user');
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  syncSessionFromStorage(): void {
    this.currentUser.set(this.loadStoredUser());
  }

  getToken(): string | null {
    return localStorage.getItem('token') || sessionStorage.getItem('token');
  }

  getAuthHeaders(): HttpHeaders {
    const token = this.getToken();
    return new HttpHeaders({
      Authorization: token ? `Bearer ${token}` : '',
    });
  }

  // A token is usable only if it has our payload shape ({ userId, role })
  // and has not passed its exp time. Old or expired tokens count as logged out.
  private isTokenUsable(token: string): boolean {
    try {
      const part = token.split('.')[1];
      if (!part) return false;
      const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
      const payload = JSON.parse(json);
      if (!Number.isInteger(payload?.userId)) return false;
      if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) return false;
      return true;
    } catch {
      return false;
    }
  }

  isLoggedIn(): boolean {
    const token = this.getToken();
    if (!token) {
      if (this.currentUser()) this.currentUser.set(null);
      return false;
    }
    if (!this.isTokenUsable(token)) {
      this.clearSession();
      return false;
    }
    if (!this.currentUser()) {
      this.syncSessionFromStorage();
    }
    return !!this.currentUser();
  }

  // `username` may be a username or an email: the backend matches either
  login(username: string, password: string, rememberMe: boolean): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/login`, { username, password }).pipe(
      tap((res) => {
        if (res.token && res.user) {
          this.saveSession(res.token, res.user, rememberMe);
        }
      })
    );
  }

  register(payload: {
    username: string;
    fullName: string;
    password: string;
    confirmPassword?: string;
    email?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.API_URL}/register`, payload);
  }

  private saveSession(token: string, user: AuthUser, rememberMe: boolean): void {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');

    const storage = rememberMe ? localStorage : sessionStorage;
    storage.setItem('token', token);
    storage.setItem('user', JSON.stringify(user));
    this.currentUser.set(user);
  }

  clearSession(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    this.currentUser.set(null);
  }

  logout(): void {
    this.clearSession();
    this.router.navigate(['/home']);
  }
}
