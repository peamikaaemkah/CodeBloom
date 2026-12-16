import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';

export const CHECKLIST = [
  {
    color: 'bg-blue-100 text-blue-600',
    title: 'Diagnostic Pre-Test',
    desc: 'ระบบทำความเข้าใจจุดแข็งและจุดอ่อนของคุณก่อนเริ่มเรียน',
  },
];

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section id="about" class="py-24 relative overflow-hidden">
      <div class="container mx-auto px-6">
        <div class="flex flex-col lg:flex-row items-center gap-16">

          <!-- Image Column -->
          <div class="lg:w-1/2 relative" data-aos="fade-right">
            <div class="relative rounded-3xl overflow-hidden shadow-2xl border-4 border-white">
              <img
                src="https://images.unsplash.com/photo-1522202176988-66273c2fd55f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80"
                alt="Students Learning"
                class="w-full h-auto object-cover transform hover:scale-105 transition-transform duration-700"
              />
              <!-- Grade Badge -->
              <div class="absolute bottom-6 left-6 bg-white p-4 rounded-xl shadow-lg flex items-center gap-4">
                <div class="w-12 h-12 bg-yellow-400 rounded-full flex items-center justify-center text-white font-bold text-xl">
                  A+
                </div>
                <div>
                  <div class="text-sm text-slate-500">Average Grade</div>
                  <div class="text-xl font-bold text-slate-900">Improvement</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Text Column -->
          <div class="lg:w-1/2" data-aos="fade-left">
            <span class="text-blue-600 font-bold tracking-wider text-sm uppercase">How It Works</span>
            <h2 class="text-4xl font-bold text-slate-900 mt-2 mb-6 font-display">
              Personalized Path for Every Student
            </h2>
            <p class="text-slate-600 text-lg mb-8 leading-relaxed">
              ไม่ใช่ทุกคนที่เรียนรู้ในแบบเดียวกัน ระบบ Adaptive Learning ของเราใช้อัลกอริทึม
              เพื่อวิเคราะห์พฤติกรรมและผลการเรียนรู้ของคุณ จากนั้นจึงปรับเปลี่ยน
              "เส้นทางการเรียนรู้" (Learning Path) ให้เหมาะสมที่สุด
            </p>

            <!-- Checklist -->
            <ul class="space-y-4">
              <li *ngFor="let item of checklist" class="flex items-start gap-4">
                <div [class]="'w-6 h-6 rounded-full ' + item.color +
                              ' flex items-center justify-center mt-1 flex-shrink-0'">
                  <i class="fa-solid fa-check text-xs"></i>
                </div>
                <div>
                  <h4 class="font-bold text-slate-900">{{ item.title }}</h4>
                  <p class="text-slate-600 text-sm">{{ item.desc }}</p>
                </div>
              </li>
            </ul>
          </div>

        </div>
      </div>
    </section>
  `
})
export class About {
  checklist = CHECKLIST;
}
