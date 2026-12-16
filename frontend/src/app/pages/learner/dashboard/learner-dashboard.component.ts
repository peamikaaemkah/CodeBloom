import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChapterTitlePipe } from '../../../core/pipes/chapter-title.pipe';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-learner-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, ChapterTitlePipe],
  templateUrl: './learner-dashboard.component.html',
  styleUrl: './learner-dashboard.component.css',
})
export class LearnerDashboardComponent implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);

  data = signal<any>(null);
  lessons = signal<any[]>([]);
  pathItems = signal<any[]>([]);
  loading = signal(true);
  error = signal('');

  /** Chapter tab picked in the "ระดับความรู้รายหัวข้อ" card (null = follow current lesson). */
  pickedLessonId = signal<number | null>(null);

  /** First lesson that is unlocked but not finished = the lesson the learner is on now. */
  currentLesson = computed(() =>
    this.lessons().find((l) => l.status === 'UNLOCKED' || l.status === 'IN_PROGRESS') || null
  );

  /** Learning-path item of the current lesson (reading / exercise / post-test flags). */
  currentPathItem = computed(() => {
    const cur = this.currentLesson();
    return cur ? this.pathItems().find((i) => i.lesson_id === cur.id) || null : null;
  });

  /** Next step for the hero card, derived from existing progress data only. */
  nextStep = computed(() => {
    const d = this.data();
    const cur = this.currentLesson();
    const item = this.currentPathItem();
    if (!d?.scores?.pretest && !d?.hasPretest) {
      return { key: 'PRETEST', label: 'เริ่มทำแบบทดสอบก่อนเรียน', icon: 'fa-play', link: ['/app/pretest'] };
    }
    if (!cur && d?.finalTest?.unlocked && !d?.finalTest?.done) {
      return { key: 'FINAL', label: 'ทำแบบทดสอบหลังเรียน (Post-test)', icon: 'fa-file-signature', link: ['/app/final-test'] };
    }
    if (!cur) {
      return { key: 'DONE', label: 'ไปที่คลังโจทย์', icon: 'fa-code', link: ['/app/question-bank'] };
    }
    if (item && item.exercise_done) {
      return { key: 'POSTTEST', label: 'ทำแบบทดสอบท้ายบท (Quiz)', icon: 'fa-file-signature', link: ['/app/posttest', cur.id] };
    }
    if (item && item.reading_done) {
      return { key: 'EXERCISE', label: 'ทำแบบฝึกหัดต่อ', icon: 'fa-play', link: ['/app/exercise', cur.id] };
    }
    return { key: 'READ', label: 'อ่านเนื้อหาต่อ', icon: 'fa-book-open', link: ['/app/lessons', cur.id] };
  });

  /** Live summary of the learner's path (the note saved at Pre-test time goes stale as lessons are passed) */
  pathNote = computed(() => {
    const todo = this.lessons().filter((l) => l.status !== 'COMPLETED');
    if (!todo.length) return 'เรียนครบทุกบทแล้ว';
    const done = this.lessons().length - todo.length;
    return `บทที่ต้องเรียน: ${todo.map((l) => 'บทที่ ' + l.order_index).join(', ')}` + (done ? ` · ผ่านแล้ว ${done} บท` : '');
  });

  /** Topic list under a lesson title, joined with middle dots like the design */
  dotJoin(text: string | null | undefined): string {
    return (text || '').split(/\s*[,،]\s*/).filter(Boolean).join(' · ');
  }

  /** What the learner is doing now in the current lesson (right side of its progress bar) */
  stepNote = computed(() => {
    switch (this.nextStep().key) {
      case 'READ': return 'กำลังอ่านเนื้อหา';
      case 'EXERCISE': return 'กำลังทำแบบฝึกหัด';
      case 'POSTTEST': return 'พร้อมทำแบบทดสอบท้ายบท (Quiz)';
      default: return '';
    }
  });

  isLastLesson = computed(() => {
    const cur = this.currentLesson();
    const all = this.lessons();
    return !!cur && all.length > 0 && cur.id === all[all.length - 1].id;
  });

  knowledgeLessonId = computed(() => {
    const picked = this.pickedLessonId();
    if (picked !== null) return picked;
    return this.currentLesson()?.id ?? this.lessons()[0]?.id ?? null;
  });

  knowledgeLesson = computed(() => this.lessons().find((l) => l.id === this.knowledgeLessonId()) || null);

  knowledgeForLesson = computed(() => {
    const all = this.data()?.knowledge?.all || [];
    const lid = this.knowledgeLessonId();
    const list = all.filter((k: any) => k.lesson_id === lid);
    return list.length ? list : lid === null ? all : [];
  });

  knowledgeLessonAvg = computed(() => {
    const vals = this.knowledgeForLesson()
      .map((k: any) => k.knowledge_level)
      .filter((v: any) => v !== null && v !== undefined);
    if (!vals.length) return null;
    return Math.round(vals.reduce((a: number, b: number) => a + b, 0) / vals.length);
  });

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

    // Read-only: used to show the stepper (ก่อนเรียน → อ่านเนื้อหา → แบบฝึกหัด → หลังเรียน)
    this.api.getLearningPath().subscribe({
      next: (res) => this.pathItems.set(res?.learningPath?.items || []),
      error: () => {},
    });
  }

  getDisplayName(): string {
    const u = this.auth.currentUser();
    return u?.fullName || u?.name || u?.username || 'ผู้เรียน';
  }

  stepState(step: 'PRE' | 'READ' | 'EX' | 'POST'): 'done' | 'cur' | '' {
    const d = this.data();
    if (step === 'PRE') return d?.scores?.pretest || d?.hasPretest ? 'done' : 'cur';
    const key = this.nextStep().key;
    const order = ['READ', 'EXERCISE', 'POSTTEST'];
    const map: any = { READ: 'READ', EX: 'EXERCISE', POST: 'POSTTEST' };
    if (key === 'PRETEST') return '';
    if (key === 'DONE' || key === 'FINAL') return 'done';
    const at = order.indexOf(key);
    const me = order.indexOf(map[step]);
    return me < at ? 'done' : me === at ? 'cur' : '';
  }

  /** Thai short date, e.g. "10 ธ.ค. 2569". */
  thaiDate(value: string | Date | null | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  levelClass(level: number | null): string {
    if (level === null || level === undefined) return 'gray';
    return level >= 50 ? 'ok' : 'am';
  }
}
