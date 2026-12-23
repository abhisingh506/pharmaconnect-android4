import { Component, input } from '@angular/core';

/** One piece of a reminder: text, bold, italic, link. */
export interface TextRun { t: string; b?: boolean; i?: boolean; href?: string; }

/** The reminder's text as the server wrote it. Only https links are opened. */
@Component({
  selector: 'pc-reminder-body',
  standalone: true,
  template: `@for (line of body(); track $index) {<p class="rem-line">@for (r of line; track $index) {@if (r.href?.startsWith('https://')) {<a [href]="r.href" target="_blank" rel="noopener noreferrer">{{ r.t }}</a>} @else {<span [class.b]="r.b" [class.i]="r.i">{{ r.t }}</span>}}</p>}`,
})
export class ReminderBodyComponent { readonly body = input.required<TextRun[][]>(); }
