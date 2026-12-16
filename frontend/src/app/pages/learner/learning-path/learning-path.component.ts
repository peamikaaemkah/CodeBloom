import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChapterTitlePipe } from '../../../core/pipes/chapter-title.pipe';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';

@Component({
  selector: 'app-learning-path',
  standalone: true,
  imports: [CommonModule, RouterModule, ChapterTitlePipe],
  templateUrl: './learning-path.component.html',
  styleUrl: './learning-path.component.css',
})
export class LearningPathComponent implements OnInit {
  private api = inject(ApiService);
  learningPath = signal<any>(null);
  loading = signal(true);

  ngOnInit(): void {
    this.api.getLearningPath().subscribe({
      next: (res) => {
        this.learningPath.set(res.learningPath);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
