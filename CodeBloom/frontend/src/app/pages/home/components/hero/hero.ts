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
          <div class="lg:w-1/2 text-center lg:text-left" data-aos="fade-right">
            <div class="inline-flex items-center px-4 py-1.5 rounded-full bg-blue-50/90 backdrop-blur-sm border border-blue-100 shadow-sm mb-6">
              <span class="text-xs font-semibold text-blue-600">
                Next Gen Education for CS Students
              </span>
            </div>

            <h1 class="text-5xl lg:text-6xl font-bold text-slate-900 leading-tight mb-6 font-display">
              Adaptive Learning<br/>
              <span class="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-blue-400">System for </span>
              <span class="text-yellow-500">OOP</span><span class="text-yellow-400 font-light animate-pulse">|</span>
            </h1>

            <p class="text-base lg:text-lg text-slate-500 mb-8 leading-relaxed max-w-lg mx-auto lg:mx-0">
              ระบบการเรียนรู้ที่ออกแบบมาสำหรับวิชา Object-Oriented Programming
            </p>

            <!-- CTA Button -->
            <div class="flex flex-wrap justify-center lg:justify-start gap-4">
              <button
                (click)="onGetStarted()"
                class="px-8 py-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold
                       shadow-xl shadow-blue-500/30 hover:shadow-blue-500/40 hover:scale-[1.03] active:scale-[0.98]
                       transition-all duration-200 flex items-center gap-2.5 cursor-pointer"
              >
                <span>Get Started</span>
                <i class="fa-solid fa-arrow-right text-sm"></i>
              </button>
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
                  <span class="text-xs text-slate-400 font-mono">StudentLogic.java</span>
                </div>
                <pre class="text-sm font-mono leading-relaxed text-slate-300 overflow-x-auto"><code><span class="text-purple-400">public class</span> <span class="text-yellow-300">AdaptiveSystem</span> &#123;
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
                    <div class="text-xs font-bold text-slate-800">Class Design</div>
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
                  <div class="text-xs font-bold text-slate-800">Hint: Try Inheritance</div>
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
