import { Pipe, PipeTransform } from '@angular/core';

/**
 * Lesson names in the database already start with "บทที่ N" (e.g. "บทที่ 1 พื้นฐานการเขียนโปรแกรม").
 * Pages that show their own "บทที่ N" label use this pipe to drop that prefix, so it is not shown twice.
 */
@Pipe({ name: 'chapterTitle', standalone: true })
export class ChapterTitlePipe implements PipeTransform {
  transform(title: string | null | undefined): string {
    if (!title) return '';
    return title.replace(/^\s*บทที่\s*\d+\s*[:：.\-–—]?\s*/u, '').trim() || title;
  }
}
