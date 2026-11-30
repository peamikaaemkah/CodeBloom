import {
  Component, HostListener, Output, EventEmitter,
  OnInit, ElementRef, ChangeDetectorRef, ViewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <nav class="fixed w-full z-50 transition-all duration-300 backdrop-blur-md bg-white/70 border-b border-white/40">
      <div class="container mx-auto px-6 py-4 flex justify-between items-center">

        <!-- Logo -->
        <a href="#" class="text-xl font-bold flex items-center gap-2.5 group">
          <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/25 group-hover:rotate-6 transition-transform duration-300">
            <i class="fa-solid fa-cube text-base"></i>
          </div>
          <span class="font-display tracking-wide text-slate-900">
            OOP<span class="text-yellow-400">Adaptive</span>
          </span>
        </a>

        <!-- Center Navigation -->
        <div class="hidden md:flex items-center gap-8 font-medium text-xs tracking-wider uppercase text-slate-600">
          <button (click)="scrollToSection('home')" class="hover:text-blue-600 transition-colors cursor-pointer">HOME</button>
          <button (click)="scrollToSection('features')" class="hover:text-blue-600 transition-colors cursor-pointer">FEATURES</button>
          <button (click)="scrollToSection('about')" class="hover:text-blue-600 transition-colors cursor-pointer">ABOUT</button>
          <button (click)="scrollToSection('contact')" class="hover:text-blue-600 transition-colors cursor-pointer">CONTACT</button>
        </div>

        <!-- Right: Auth Buttons OR User Profile -->
        <div class="flex items-center gap-3">
          <ng-container *ngIf="currentUser; else guestBtns">
            <div class="relative">
              <button
                #triggerBtn
                (click)="toggleDropdown($event)"
                class="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-full bg-white/90 hover:bg-white border border-slate-200/80 shadow-sm transition-all cursor-pointer"
              >
                <div class="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                  {{ getInitial() }}
                </div>
                <span class="text-sm font-semibold text-slate-700 max-w-[130px] truncate hidden sm:inline">
                  {{ currentUser.fullName || currentUser.username }}
                </span>
                <i class="fa-solid fa-chevron-down text-[10px] text-slate-400 transition-transform duration-200"
                   [class.rotate-180]="dropdownOpen"></i>
              </button>

              <!-- Dropdown Menu (aligned with trigger button, logout only) -->
              <div
                *ngIf="dropdownOpen"
                [style.position]="'fixed'"
                [style.top.px]="dropdownTop"
                [style.left.px]="dropdownLeft"
                [style.minWidth.px]="dropdownWidth"
                style="z-index: 9999;"
                class="bg-white rounded-2xl shadow-xl shadow-slate-200/70 border border-slate-100 p-1.5"
              >
                <div class="px-3 py-2 border-b border-slate-100 mb-1">
                  <p class="text-xs font-bold text-slate-800 truncate">
                    {{ currentUser.fullName || currentUser.username }}
                  </p>
                  <p class="text-[11px] text-slate-400 truncate">&#64;{{ currentUser.username }}</p>
                </div>
                <button
                  (click)="logout($event)"
                  class="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-500 hover:bg-red-50 transition-colors cursor-pointer text-left"
                >
                  <i class="fa-solid fa-right-from-bracket text-xs"></i>
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </div>
          </ng-container>

          <ng-template #guestBtns>
            <button
              (click)="openAuth.emit('login')"
              class="hidden sm:inline-flex px-5 py-2 rounded-full text-sm font-medium text-slate-700 bg-white/80 border border-slate-300 hover:border-blue-500 hover:text-blue-600 transition-all cursor-pointer"
            >
              Login
            </button>
            <button
              (click)="openAuth.emit('register')"
              class="px-5 py-2 rounded-full text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/25 hover:shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
            >
              Register
            </button>
          </ng-template>
        </div>

      </div>
    </nav>
  `
})
export class Navbar implements OnInit {
  @Output() navigate = new EventEmitter<string>();
  @Output() openAuth = new EventEmitter<'login' | 'register'>();
  @Output() loggedOut = new EventEmitter<void>();
  @Output() needLogin = new EventEmitter<void>();

  @ViewChild('triggerBtn') triggerBtn!: ElementRef<HTMLButtonElement>;

  currentUser: any = null;
  dropdownOpen = false;
  dropdownTop = 0;
  dropdownLeft = 0;
  dropdownWidth = 200;

  constructor(private elRef: ElementRef, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.loadUser();
  }

  loadUser(): void {
    const raw = localStorage.getItem('user') || sessionStorage.getItem('user');
    this.currentUser = raw ? JSON.parse(raw) : null;
    this.cdr.detectChanges();
  }

  getInitial(): string {
    const name = this.currentUser?.fullName || this.currentUser?.username || '?';
    return name.charAt(0).toUpperCase();
  }

  toggleDropdown(e: MouseEvent): void {
    e.stopPropagation();
    this.dropdownOpen = !this.dropdownOpen;
    if (this.dropdownOpen && this.triggerBtn) {
      const rect = this.triggerBtn.nativeElement.getBoundingClientRect();
      this.dropdownTop = rect.bottom + 8;
      this.dropdownWidth = Math.max(rect.width, 200);
      this.dropdownLeft = Math.min(rect.left, window.innerWidth - this.dropdownWidth - 16);
    }
  }

  logout(e: MouseEvent): void {
    e.stopPropagation();
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    this.currentUser = null;
    this.dropdownOpen = false;
    this.cdr.detectChanges();
    this.loggedOut.emit();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    if (this.dropdownOpen && !this.elRef.nativeElement.contains(e.target)) {
      this.dropdownOpen = false;
    }
  }

  scrollToSection(id: string): void {
    this.navigate.emit(id);
  }
}
