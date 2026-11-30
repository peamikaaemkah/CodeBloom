import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';

@Component({
  selector: 'app-admin-lessons',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-lessons.component.html',
  styleUrl: './admin-lessons.component.css',
})
export class AdminLessonsComponent implements OnInit {
  private api = inject(ApiService);
  lessons = signal<any[]>([]);
  allTags = signal<any[]>([]);
  message = signal('');

  showForm = false;
  editingId: number | null = null;
  form: any = { order_index: 1, title: '', description: '', is_published: true, tagIds: [], contents: [] };

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.api.getAdminLessons().subscribe((res) => this.lessons.set(res.lessons || []));
    this.api.getAdminTags().subscribe((res) => this.allTags.set(res.tags || []));
  }

  openNewForm(): void {
    this.editingId = null;
    this.form = {
      order_index: this.lessons().length + 1,
      title: '',
      description: '',
      is_published: true,
      tagIds: [],
      contents: [{ title: '', body: '', code_snippet: '' }],
    };
    this.showForm = true;
  }

  editLesson(l: any): void {
    this.editingId = l.id;
    this.form = {
      order_index: l.order_index,
      title: l.title,
      description: l.description,
      is_published: l.is_published,
      tagIds: (l.topics || []).map((t: any) => t.knowledge_tag_id),
      contents: (l.contents || []).map((c: any) => ({
        title: c.title,
        body: c.body,
        code_snippet: c.code_snippet || '',
      })),
    };
    this.showForm = true;
  }

  toggleTag(tagId: number): void {
    const idx = this.form.tagIds.indexOf(tagId);
    if (idx >= 0) this.form.tagIds.splice(idx, 1);
    else this.form.tagIds.push(tagId);
  }

  addContentBlock(): void {
    this.form.contents.push({ title: '', body: '', code_snippet: '' });
  }

  saveLesson(): void {
    const obs$ = this.editingId
      ? this.api.updateAdminLesson(this.editingId, this.form)
      : this.api.createAdminLesson(this.form);

    obs$.subscribe({
      next: () => {
        this.showForm = false;
        this.message.set('บันทึกบทเรียนเรียบร้อยแล้ว');
        this.loadData();
      },
      error: (err) => this.message.set(err.error?.error || 'เกิดข้อผิดพลาดในการบันทึก'),
    });
  }

  deleteLesson(id: number): void {
    if (!confirm('ยืนยันการลบบทเรียนนี้?')) return;
    this.api.deleteAdminLesson(id).subscribe({
      next: (res) => {
        this.message.set(res.message);
        this.loadData();
      },
      error: (err) => this.message.set(err.error?.error || 'ลบไม่สำเร็จ'),
    });
  }
}
