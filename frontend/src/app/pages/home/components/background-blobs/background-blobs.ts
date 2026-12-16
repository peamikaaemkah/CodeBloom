import { Component, ViewEncapsulation } from '@angular/core';

@Component({
  selector: 'app-background-blobs',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './background-blobs.css',
  template: `
    <div class="fixed inset-0 overflow-hidden pointer-events-none z-0">
      <div class="blob blob-1"></div>
      <div class="blob blob-2"></div>
      <div class="blob blob-3"></div>
    </div>
  `
})
export class BackgroundBlobs {}
