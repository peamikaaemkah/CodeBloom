import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChapterTitlePipe } from '../../../../core/pipes/chapter-title.pipe';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../../core/services/api.service';

@Component({
  selector: 'app-lesson-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ChapterTitlePipe],
  templateUrl: './lesson-list.component.html',
  styleUrl: './lesson-list.component.css',
})
export class LessonListComponent implements OnInit {
  private api = inject(ApiService);
  lessons = signal<any[]>([]);
  loading = signal(true);

  searchQuery = signal('');
  selectedChapter = signal<number | 'ALL'>('ALL');

  filteredLessons = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const ch = this.selectedChapter();

    return this.lessons()
      .filter((l) => ch === 'ALL' || l.order_index === ch)
      .map((l) => {
        const subs = (l.sub_lessons || []).filter(
          (s: any) =>
            !q ||
            s.title.toLowerCase().includes(q) ||
            (s.summary || '').toLowerCase().includes(q) ||
            l.title.toLowerCase().includes(q)
        );
        return { ...l, filteredSubs: subs };
      })
      .filter((l) => l.filteredSubs.length > 0 || !q);
  });

  ngOnInit(): void {
    this.api.getLessons().subscribe({
      next: (res) => {
        this.lessons.set(res.lessons || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
