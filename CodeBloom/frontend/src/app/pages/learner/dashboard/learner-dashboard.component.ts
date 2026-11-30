import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-learner-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './learner-dashboard.component.html',
  styleUrl: './learner-dashboard.component.css',
})
export class LearnerDashboardComponent implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);

  data = signal<any>(null);
  lessons = signal<any[]>([]);
  loading = signal(true);
  error = signal('');

  ngOnInit(): void {
    this.api.getDashboard().subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.error || 'ไม่สามารถโหลดข้อมูลได้');
        this.loading.set(false);
      },
    });

    this.api.getLessons().subscribe({
      next: (res) => this.lessons.set(res.lessons || []),
      error: () => {},
    });
  }

  getDisplayName(): string {
    const u = this.auth.currentUser();
    return u?.fullName || u?.name || u?.username || 'ผู้เรียน';
  }
}
