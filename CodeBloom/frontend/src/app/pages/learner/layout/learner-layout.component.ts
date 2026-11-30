import { Component, ViewEncapsulation, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-learner-layout',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, RouterModule],
  templateUrl: './learner-layout.component.html',
  styleUrl: './learner-layout.component.css',
})
export class LearnerLayoutComponent {
  auth = inject(AuthService);
  dropdownOpen = false;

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
