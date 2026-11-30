import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';

@Component({
  selector: 'app-admin-tags',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-tags.component.html',
  styleUrl: './admin-tags.component.css',
})
export class AdminTagsComponent implements OnInit {
  private api = inject(ApiService);
  tags = signal<any[]>([]);
  tagName = '';
  description = '';
  message = signal('');

  ngOnInit(): void {
    this.loadTags();
  }

  loadTags(): void {
    this.api.getAdminTags().subscribe((res) => this.tags.set(res.tags || []));
  }

  createTag(): void {
    if (!this.tagName.trim()) return;
    this.api.createAdminTag({ tag_name: this.tagName, description: this.description }).subscribe({
      next: () => {
        this.tagName = '';
        this.description = '';
        this.message.set('เพิ่ม Knowledge Tag สำเร็จ');
        this.loadTags();
      },
      error: (err) => this.message.set(err.error?.error || 'เพิ่มไม่สำเร็จ'),
    });
  }

  deleteTag(id: number): void {
    if (!confirm('ยืนยันลบ Knowledge Tag นี้?')) return;
    this.api.deleteAdminTag(id).subscribe({
      next: (res) => {
        this.message.set(res.message);
        this.loadTags();
      },
      error: (err) => this.message.set(err.error?.error || 'ลบไม่สำเร็จ'),
    });
  }
}
