import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface Feature {
  icon: string;
  iconColor: string;
  iconBg: string;
  title: string;
  desc: string;
}

export const FEATURES: Feature[] = [
  {
    icon: 'fa-solid fa-clipboard-check',
    iconColor: 'text-blue-600',
    iconBg: 'bg-blue-100',
    title: 'Pre-Test Assessment',
    desc: 'วิเคราะห์ระดับความรู้พื้นฐานก่อนเริ่มเรียนเพื่อวางแผนการเรียนรู้ที่เหมาะสม',
  },
  {
    icon: 'fa-solid fa-brain',
    iconColor: 'text-yellow-600',
    iconBg: 'bg-yellow-100',
    title: 'Adaptive Learning',
    desc: 'ระบบปรับเนื้อหาและความยากง่ายของบทเรียนตามผลการเรียนรู้แบบ Real-time',
  },
  {
    icon: 'fa-solid fa-robot',
    iconColor: 'text-indigo-600',
    iconBg: 'bg-indigo-100',
    title: 'AI Hint System',
    desc: 'ผู้ช่วยอัจฉริยะที่จะใบ้คำใบ้เมื่อผู้เรียนติดขัด โดยไม่ให้คำตอบโดยตรง',
  },
  {
    icon: 'fa-solid fa-chart-line',
    iconColor: 'text-green-600',
    iconBg: 'bg-green-100',
    title: 'Progress Dashboard',
    desc: 'ติดตามความก้าวหน้า สถิติการเรียน และจุดอ่อนของผู้เรียนแบบละเอียด',
  },
];

@Component({
  selector: 'app-features',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section id="features" class="py-24 relative bg-white/50">
      <div class="container mx-auto px-6">

        <!-- Header -->
        <div class="text-center max-w-3xl mx-auto mb-16" data-aos="fade-up">
          <span class="text-blue-600 font-bold tracking-wider text-sm uppercase">Why Choose Us</span>
          <h2 class="text-4xl font-bold text-slate-900 mt-2 mb-4 font-display">
            Complete Learning Ecosystem
          </h2>
          <p class="text-slate-600">
            ระบบที่ครบวงจรช่วยให้คุณเข้าใจ OOP ได้ลึกซึ้งและนำไปใช้งานจริงได้ทันที
          </p>
        </div>

        <!-- Feature Cards -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          <div
            *ngFor="let f of features; let i = index"
            [attr.data-aos]="'fade-up'"
            [attr.data-aos-delay]="i * 100"
            class="feature-card group p-8 rounded-2xl bg-white shadow-sm border border-slate-100
                   hover:shadow-2xl hover:border-blue-200 transition-all duration-300 hover:-translate-y-2"
          >
            <div [class]="'w-14 h-14 rounded-xl ' + f.iconBg +
                          ' flex items-center justify-center text-2xl mb-6 group-hover:scale-110 transition-transform duration-300'">
              <i [class]="f.icon + ' ' + f.iconColor"></i>
            </div>
            <h3 class="text-xl font-bold text-slate-900 mb-3 group-hover:text-blue-600 transition-colors">
              {{ f.title }}
            </h3>
            <p class="text-slate-600 leading-relaxed">{{ f.desc }}</p>
          </div>
        </div>

      </div>
    </section>
  `
})
export class Features {
  features = FEATURES;
}
