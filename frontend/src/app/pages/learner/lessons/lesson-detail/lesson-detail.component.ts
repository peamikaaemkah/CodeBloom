import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChapterTitlePipe } from '../../../../core/pipes/chapter-title.pipe';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../../../core/services/api.service';

@Component({
  selector: 'app-lesson-detail',
  standalone: true,
  imports: [CommonModule, RouterModule, ChapterTitlePipe],
  templateUrl: './lesson-detail.component.html',
  styleUrl: './lesson-detail.component.css',
})
export class LessonDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);

  lesson = signal<any>(null);
  progress = signal<any>(null);
  loading = signal(true);
  error = signal('');
  readSaved = signal(false);

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.getLessonDetail(id).subscribe({
      next: (res) => {
        this.lesson.set(res.lesson);
        this.progress.set(res.progress);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.error || 'ไม่สามารถเข้าถึงบทเรียนได้');
        this.loading.set(false);
      },
    });
  }

  markRead(): void {
    const id = this.lesson()?.id;
    if (!id) return;
    this.api.completeLessonReading(id).subscribe({
      next: (res) => {
        this.progress.set(res.progress);
        this.readSaved.set(true);
      },
    });
  }
}
