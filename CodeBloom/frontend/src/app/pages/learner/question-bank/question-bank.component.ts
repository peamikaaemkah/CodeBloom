import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';

@Component({
  selector: 'app-question-bank',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './question-bank.component.html',
  styleUrl: './question-bank.component.css',
})
export class QuestionBankComponent implements OnInit {
  private api = inject(ApiService);

  allQuestions = signal<any[]>([]);
  lessons = signal<any[]>([]);
  loading = signal(true);

  search = signal('');
  selectedLessonId = signal<number | 'ALL'>('ALL');
  difficulty = signal<string>('ALL');
  showCompleted = signal(true);
  activeSolveId = signal<number | null>(null);

  filteredQuestions = computed(() => {
    const q = this.search().trim().toLowerCase();
    const lid = this.selectedLessonId();
    const diff = this.difficulty();
    const showDone = this.showCompleted();

    return this.allQuestions().filter((item) => {
      if (q && !item.question_text.toLowerCase().includes(q)) return false;
      if (lid !== 'ALL' && item.lesson_id !== lid) return false;
      if (diff !== 'ALL' && item.difficulty !== diff) return false;
      if (!showDone && item.solved) return false;
      return true;
    });
  });

  solvedCount = computed(() => this.allQuestions().filter((q) => q.solved).length);

  ngOnInit(): void {
    this.api.getLessons().subscribe({
      next: (res) => this.lessons.set(res.lessons || []),
    });
    this.loadQuestions();
  }

  loadQuestions(): void {
    this.loading.set(true);
    this.api.getQuestionBank({}).subscribe({
      next: (res) => {
        this.allQuestions.set(res.questions || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  toggleSolve(qid: number): void {
    this.activeSolveId.set(this.activeSolveId() === qid ? null : qid);
  }

  submitAnswer(q: any): void {
    if (!q.selected) return;
    q.submitting = true;
    this.api.submitQuestionBankAnswer(q.id, q.selected).subscribe({
      next: (res) => {
        q.feedback = res;
        if (res.is_correct) {
          q.solved = true;
          this.allQuestions.update((list) => [...list]);
        }
        q.submitting = false;
      },
      error: () => (q.submitting = false),
    });
  }

  getHint(q: any): void {
    q.hintLoading = true;
    this.api.requestAiHint(q.id, 'CONCEPT_EXPLAIN').subscribe({
      next: (res) => {
        q.hint = res.recommendation || res.hint;
        q.hintLoading = false;
      },
      error: () => (q.hintLoading = false),
    });
  }
}
