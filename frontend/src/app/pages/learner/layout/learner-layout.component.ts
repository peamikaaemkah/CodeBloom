import { Component, ViewEncapsulation, inject, signal, OnInit, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-learner-layout',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, RouterModule],
  templateUrl: './learner-layout.component.html',
  styleUrl: './learner-layout.component.css',
})
export class LearnerLayoutComponent implements OnInit {
  auth = inject(AuthService);
  private api = inject(ApiService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  dropdownOpen = false;

  /** The Pre-test can be taken once: its menu items disappear after it (results stay saved) */
  pretestDone = signal(false);

  ngOnInit(): void {
    this.checkPretest();
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.checkPretest());
  }

  private checkPretest(): void {
    if (this.pretestDone()) return;
    this.api.getDashboard().subscribe({
      next: (d) => this.pretestDone.set(!!(d?.scores?.pretest || d?.hasPretest)),
      error: () => {},
    });
  }

  getInitial(): string {
    const u = this.auth.currentUser();
    const name = u?.fullName || u?.name || u?.username || '?';
    return name.trim().charAt(0).toUpperCase();
  }

  getDisplayName(): string {
    const u = this.auth.currentUser();
    return u?.fullName || u?.name || u?.username || 'ผู้เรียน';
  }
}
