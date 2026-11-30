import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';

@Component({
  selector: 'app-knowledge-page',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './knowledge-page.component.html',
  styleUrl: './knowledge-page.component.css',
})
export class KnowledgePageComponent implements OnInit {
  private api = inject(ApiService);
  knowledge = signal<any[]>([]);
  recommendations = signal<any[]>([]);
  loading = signal(true);

  ngOnInit(): void {
    this.api.getKnowledge().subscribe({
      next: (res) => {
        this.knowledge.set(res.knowledge || []);
        this.recommendations.set(res.recommendations || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
