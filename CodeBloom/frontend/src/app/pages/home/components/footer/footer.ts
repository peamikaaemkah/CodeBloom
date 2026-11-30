import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';

export const PLATFORM_LINKS = ['Browse Courses', 'Mentorship', 'Pricing', 'For Business'];
export const RESOURCE_LINKS = ['Blog', 'Cheatsheets', 'OOP Guides', 'Help Center'];
export const SOCIALS = [
  { icon: 'fa-brands fa-facebook-f', hover: 'hover:bg-blue-600' },
  { icon: 'fa-brands fa-twitter', hover: 'hover:bg-blue-400' },
  { icon: 'fa-brands fa-instagram', hover: 'hover:bg-pink-600' },
];

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule],
  template: `
    <footer class="bg-slate-900 text-white pt-20 pb-10 border-t border-slate-800">
      <div class="container mx-auto px-6">
        <div class="grid grid-cols-1 md:grid-cols-4 gap-12 mb-16">

          <!-- Brand -->
          <div class="col-span-1">
            <a href="#" class="text-2xl font-bold flex items-center gap-2 mb-6">
              <i class="fa-solid fa-cube text-blue-500"></i>
              <span>OOP<span class="text-yellow-400">Adaptive</span></span>
            </a>
            <p class="text-slate-400 text-sm leading-relaxed">
              ยกระดับการเรียนรู้การเขียนโปรแกรมเชิงวัตถุด้วยเทคโนโลยีปัญญาประดิษฐ์
              สร้างสรรค์อนาคตดิจิทัลไปด้วยกัน
            </p>
          </div>

          <!-- Platform Links -->
          <div>
            <h4 class="font-bold text-lg mb-6">Platform</h4>
            <ul class="space-y-3 text-slate-400 text-sm">
              <li *ngFor="let link of platforms">
                <a href="#" class="hover:text-white transition-colors">{{ link }}</a>
              </li>
            </ul>
          </div>

          <!-- Resource Links -->
          <div>
            <h4 class="font-bold text-lg mb-6">Resources</h4>
            <ul class="space-y-3 text-slate-400 text-sm">
              <li *ngFor="let link of resources">
                <a href="#" class="hover:text-white transition-colors">{{ link }}</a>
              </li>
            </ul>
          </div>

          <!-- Socials -->
          <div>
            <h4 class="font-bold text-lg mb-6">Stay Connected</h4>
            <div class="flex gap-4 mb-6">
              <a
                *ngFor="let s of socials"
                href="#"
                [class]="'w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center transition-colors ' + s.hover"
              >
                <i [class]="s.icon"></i>
              </a>
            </div>
            <p class="text-slate-500 text-xs">© 2024 OOP Adaptive Learning. All rights reserved.</p>
          </div>

        </div>
      </div>
    </footer>
  `
})
export class Footer {
  platforms = PLATFORM_LINKS;
  resources = RESOURCE_LINKS;
  socials = SOCIALS;
}
