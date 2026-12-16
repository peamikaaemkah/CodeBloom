import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';

@Component({
  selector: 'app-admin-questions',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-questions.component.html',
  styleUrl: './admin-questions.component.css',
})
export class AdminQuestionsComponent implements OnInit {
  private api = inject(ApiService);
  questions = signal<any[]>([]);
  lessons = signal<any[]>([]);
  tags = signal<any[]>([]);
  message = signal('');

  search = '';
  filterLessonId: number | undefined = undefined;
  filterDifficulty = '';

  showForm = false;
  editingId: number | null = null;
  form: any = {};

  ngOnInit(): void {
    this.api.getAdminLessons().subscribe((res) => this.lessons.set(res.lessons || []));
    this.api.getAdminTags().subscribe((res) => this.tags.set(res.tags || []));
    this.loadQuestions();
  }

  loadQuestions(): void {
    this.api
      .getAdminQuestions({
        search: this.search || undefined,
        lessonId: this.filterLessonId,
        difficulty: this.filterDifficulty || undefined,
      })
      .subscribe((res) => this.questions.set(res.questions || []));
  }

  openNewForm(): void {
    this.editingId = null;
    this.form = {
      lesson_id: this.lessons()[0]?.id || 1,
      tagId: this.tags()[0]?.id || 1,
      difficulty: 'MEDIUM',
      quiz_scope: 'ALL',
      question_text: '',
      code_snippet: '',
      explanation: '',
      options: [
        { option_key: 'A', option_text: '', is_correct: true },
        { option_key: 'B', option_text: '', is_correct: false },
        { option_key: 'C', option_text: '', is_correct: false },
        { option_key: 'D', option_text: '', is_correct: false },
      ],
    };
    this.showForm = true;
  }

  editQuestion(q: any): void {
    this.editingId = q.id;
    this.form = {
      lesson_id: q.lesson_id,
      tagId: q.tag_relations?.[0]?.knowledge_tag_id || this.tags()[0]?.id,
      difficulty: q.difficulty,
      quiz_scope: q.quiz_scope,
      question_text: q.question_text,
      code_snippet: q.code_snippet || '',
      explanation: q.explanation,
      options: q.options.map((o: any) => ({ ...o })),
    };
    this.showForm = true;
  }

  setCorrect(key: string): void {
    this.form.options.forEach((o: any) => (o.is_correct = o.option_key === key));
  }

  saveQuestion(): void {
    const payload = {
      ...this.form,
      tagIds: this.form.tagId ? [this.form.tagId] : [],
    };
    const obs$ = this.editingId
      ? this.api.updateAdminQuestion(this.editingId, payload)
      : this.api.createAdminQuestion(payload);

    obs$.subscribe({
      next: () => {
        this.showForm = false;
        this.message.set('บันทึกคำถามเรียบร้อยแล้ว');
        this.loadQuestions();
      },
      error: (err) => this.message.set(err.error?.error || 'บันทึกไม่สำเร็จ'),
    });
  }

  deleteQuestion(id: number): void {
    if (!confirm('ยืนยันลบคำถามนี้?')) return;
    this.api.deleteAdminQuestion(id).subscribe({
      next: (res) => {
        this.message.set(res.message);
        this.loadQuestions();
      },
      error: (err) => this.message.set(err.error?.error || 'ลบไม่สำเร็จ'),
    });
  }
}
