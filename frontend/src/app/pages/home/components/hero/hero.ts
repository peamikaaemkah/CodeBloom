import { Component, Output, EventEmitter, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [CommonModule],
  styleUrl: './hero.css',
  template: `
    <section id="home" class="relative min-h-screen flex items-center pt-24 pb-16 overflow-hidden">
      <div class="container mx-auto px-6 relative z-10">
        <div class="flex flex-col lg:flex-row items-center gap-12">

          <!-- Left Text Column -->
          <div class="lg:w-1/2 hero-left" data-aos="fade-right">
            <div class="hero-eyebrow mb-6">
              <i class="fa-solid fa-graduation-cap"></i>
              <span>Next Gen Education for CS Students</span>
            </div>

            <h1 class="hero-title mb-6">
              Adaptive Learning<br/>
              <span class="t-blue">System for </span><span class="t-yel">OOP</span>
            </h1>

            <p class="hero-lead mb-8">
              ระบบการเรียนรู้ที่ออกแบบมาสำหรับวิชา Object-Oriented Programming พร้อมวิเคราะห์ระดับทักษะและแนะนำแบบฝึกหัด Java ที่เหมาะกับคุณ
            </p>

            <!-- CTA Button -->
            <div class="flex flex-wrap justify-center lg:justify-start gap-4">
              <button (click)="onGetStarted()" class="hero-btn primary">
                <span>Get Started</span>
                <i class="fa-solid fa-arrow-right text-sm"></i>
              </button>
              <button (click)="onViewPath()" class="hero-btn ghost">
                <i class="fa-solid fa-route text-sm"></i>
                <span>ดูเส้นทางการเรียนรู้</span>
              </button>
            </div>

            <div class="hero-meta mt-6 justify-center lg:justify-start">
              <span><i class="fa-solid fa-code"></i>Java OOP</span>
              <span><i class="fa-solid fa-robot"></i>AI Hint Assistant</span>
              <span><i class="fa-regular fa-circle-check"></i>4 บทเรียนหลัก</span>
            </div>
          </div>

          <!-- Right Visual Column -->
          <div class="lg:w-1/2 relative" data-aos="fade-left">
            <div class="hero-visual-container relative max-w-lg mx-auto">

              <!-- Main Code Card -->
              <div class="float-anim bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-700/50 text-white transform rotate-1">
                <div class="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
                  <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full bg-red-500"></span>
                    <span class="w-3 h-3 rounded-full bg-yellow-400"></span>
                    <span class="w-3 h-3 rounded-full bg-green-500"></span>
                  </div>
                  <span class="text-xs text-slate-400 font-mono">AdaptiveSystem.java</span>
                </div>
                <pre class="hero-code text-slate-300 overflow-x-auto"><code><span class="text-purple-400">public class</span> <span class="text-yellow-300">AdaptiveSystem</span> &#123;
  <span class="text-purple-400">public void</span> <span class="text-blue-400">analyze</span>(Student s) &#123;
    <span class="text-purple-400">if</span> (s.level == <span class="text-green-400">"Beginner"</span>) &#123;
      <span class="text-slate-500">// Load Basic OOP</span>
      s.loadModule(<span class="text-green-300">"OOP 101"</span>);
    &#125; <span class="text-purple-400">else</span> &#123;
      s.loadModule(<span class="text-green-300">"Design Patterns"</span>);
    &#125;
  &#125;
&#125;</code></pre>
              </div>

              <!-- Floating Class Design Badge (Top Right) -->
              <div class="float-anim-delay absolute -top-5 -right-5 bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-xl border border-slate-100 w-52">
                <div class="flex items-center gap-3 mb-2.5">
                  <div class="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center text-green-600 shrink-0">
                    <i class="fa-solid fa-check text-xs"></i>
                  </div>
                  <div>
                    <div class="text-sm font-semibold text-slate-800">Class Design</div>
                    <div class="text-[11px] text-slate-400">Completed</div>
                  </div>
                </div>
                <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div class="progress-bar-anim h-full bg-green-500 rounded-full"></div>
                </div>
              </div>

              <!-- Floating AI Assistant Hint (Bottom Left) -->
              <div class="float-anim-delay absolute -bottom-5 -left-5 bg-white/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-slate-100 flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                  <i class="fa-solid fa-robot text-sm"></i>
                </div>
                <div>
                  <div class="text-[11px] text-slate-400">AI Assistant</div>
                  <div class="text-sm font-semibold text-slate-800">Hint: Try Inheritance</div>
                </div>
              </div>

            </div>
          </div>

        </div>
      </div>
    </section>
  `
})
export class Hero implements OnInit {
  @Output() navigate = new EventEmitter<string>();
  @Output() needLogin = new EventEmitter<void>();

  private router = inject(Router);
  isLoggedIn = false;

  ngOnInit(): void {
    this.isLoggedIn = !!(localStorage.getItem('user') || sessionStorage.getItem('user'));
  }

  /** "ดูเส้นทางการเรียนรู้": learners go to their learning path, guests are asked to log in. */
  onViewPath(): void {
    const rawUser = localStorage.getItem('user') || sessionStorage.getItem('user');
    if (!rawUser) {
      this.needLogin.emit();
      return;
    }
    try {
      if (JSON.parse(rawUser)?.role === 'ADMIN') {
        this.router.navigate(['/admin']);
        return;
      }
    } catch {
      // fall through to learner page
    }
    this.router.navigate(['/app/learning-path']);
  }

  onGetStarted(): void {
    const rawUser = localStorage.getItem('user') || sessionStorage.getItem('user');
    this.isLoggedIn = !!rawUser;
    if (this.isLoggedIn) {
      try {
        const user = JSON.parse(rawUser!);
        if (user?.role === 'ADMIN') {
          this.router.navigate(['/admin']);
          return;
        }
      } catch {
        // fallback to learner dashboard
      }
      this.router.navigate(['/app/dashboard']);
    } else {
      this.needLogin.emit();
    }
  }
}
