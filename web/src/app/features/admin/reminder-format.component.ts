import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Feedback } from '../../core/feedback';
import { problemMessage } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { ReminderBodyComponent, TextRun } from '../../shared/reminder-body.component';

interface Format { text: string; buttonText: string; buttonUrl: string; showPay: boolean; linkSites: string[]; }
interface Preview { reminder: { body: TextRun[][]; buttonText: string; buttonUrl?: string; showPay: boolean }; erpFields: string[]; }

/** The admin writes how an ERP's reminder reads and where its button leads, and sees the card while typing. */
@Component({
  selector: 'pc-reminder-format',
  standalone: true,
  imports: [FormsModule, IconComponent, ReminderBodyComponent],
  template: `
    <section class="page fmt-page">
      <h1>Reminder format</h1>
      <p class="muted">How a payment reminder from an ERP looks in the chemist's chat. Changes apply to new reminders only.</p>
      @if (f; as x) {
        <div class="fmt-grid">
          <form (ngSubmit)="save()">
            <label for="ftext">Message</label>
            <textarea #area id="ftext" name="text" rows="17" maxlength="2000" [(ngModel)]="x.text" (ngModelChange)="changed()"></textarea>
            <p class="muted small">*bold* and _italic_ work as in WhatsApp. A line is left out when the ERP doesn't send its value.</p>
            <p class="small fmt-label">Tap to add a value</p>
            <div class="fmt-values">@for (v of values; track v[0]) { <button type="button" class="chip" (click)="add(v[0])" [title]="'{' + v[0] + '}'">{{ v[1] }}</button> }</div>

            <label for="fbtn">Button name</label>
            <input id="fbtn" name="btn" maxlength="25" [(ngModel)]="x.buttonText" (ngModelChange)="changed()" />
            <label for="furl">Button link</label>
            <textarea id="furl" name="url" rows="3" class="fmt-url" maxlength="500" spellcheck="false" [(ngModel)]="x.buttonUrl" (ngModelChange)="changed()"></textarea>
            <p class="muted small">Put values that change for each chemist in brackets, such as {{ '{walletId}' }}. If the link is empty or a value wasn't sent, the button starts a reply in the chat.</p>
            <label for="fsites">Websites that links may open</label>
            <input id="fsites" name="sites" spellcheck="false" autocapitalize="off" [(ngModel)]="sites" (ngModelChange)="changed()" placeholder="margcompusoft.com, me9.in" />
            <p class="muted small">This protects chemists from fake payment links. Separate names with a comma.</p>
            <label class="fmt-check"><input type="checkbox" class="switch" name="pay" [(ngModel)]="x.showPay" (ngModelChange)="changed()" />Show the Pay now button</label>
            @if (fb.message()) { <p class="status" [class.error]="fb.isError()" role="status">{{ fb.message() }}</p> }
            <div class="form-actions"><button class="btn primary" [disabled]="fb.busy() || !!problem()">{{ fb.busy() ? 'Saving…' : 'Save format' }}</button>
              <button type="button" class="btn" (click)="reset()">Use the original</button></div>
          </form>

          <div class="fmt-preview">
            <h2>Preview</h2>
            @if (problem()) { <p class="status error" role="alert">{{ problem() }}</p> }
            @if (preview(); as p) {
              <div class="fmt-chat" [class.stale]="problem()"><div class="card fmt-card">
                <span class="file rem-pdf"><span class="file-kind">PDF</span><strong>Outstanding_23_12_2026.pdf</strong></span>
                <pc-reminder-body [body]="p.reminder.body" />
                <footer>
                  @if (p.reminder.showPay) { <span class="btn primary">Pay now</span> }
                  @if (p.reminder.buttonUrl) { <a class="btn" [href]="p.reminder.buttonUrl" target="_blank" rel="noopener noreferrer"><pc-icon name="external" [size]="16" />{{ p.reminder.buttonText }}</a> }
                  @else { <span class="btn">{{ p.reminder.buttonText }}</span> }
                </footer></div></div>
              @if (p.reminder.buttonUrl) { <p class="muted small fmt-link">Opens {{ p.reminder.buttonUrl }}</p> }
              @if (p.erpFields.length) { <div class="fmt-need"><strong>The ERP has to send</strong><pre>{{ needs(p.erpFields) }}</pre></div> }
            }
          </div>
        </div>
      } @else { <p class="muted">{{ fb.message() ?? 'Loading…' }}</p> }
    </section>
  `,
})
export class ReminderFormatComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/v1/admin/settings/reminder-format`;
  @ViewChild('area') private area?: ElementRef<HTMLTextAreaElement>;
  protected readonly fb = new Feedback();
  protected readonly preview = signal<Preview | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected f: Format | null = null;
  protected sites = '';
  private timer = 0;
  private round = 0;
  protected readonly values = [
    ['distributor', 'Distributor'], ['name', 'Name after Dear'], ['store', 'Store'], ['asOn', 'As on date'], ['billText', 'Bills'], ['firstBill', 'First bill'], ['billCount', 'Number of bills'],
    ['amountDue', 'Amount due'], ['ledgerBalance', 'Ledger balance'], ['oldestDueDate', 'Oldest due date'], ['previewUrl', 'Preview link'], ['note', 'Note'], ['pdfNote', 'PDF attached line'], ['erp', 'ERP name'],
  ];

  async ngOnInit(): Promise<void> { try { this.show(await firstValueFrom(this.http.get<Format>(this.base))); } catch (e) { this.fb.fail(e); } }

  private show(f: Format): void { this.f = { ...f, buttonUrl: f.buttonUrl ?? '' }; this.sites = f.linkSites.join(', '); void this.check(); }
  private body(): Format { return { ...this.f!, linkSites: this.sites.split(/[\s,]+/).filter(Boolean) }; }
  protected changed(): void { this.fb.ok(); clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.check(), 350); }

  private async check(): Promise<void> {
    const round = ++this.round;
    try { const p = await firstValueFrom(this.http.post<Preview>(`${this.base}/preview`, this.body())); if (round === this.round) { this.preview.set(p); this.problem.set(null); } }
    catch (e) { if (round === this.round) this.problem.set(problemMessage(e)); }
  }

  protected add(key: string): void {
    const el = this.area!.nativeElement, at = el.selectionStart ?? this.f!.text.length, word = `{${key}}`;
    this.f!.text = this.f!.text.slice(0, at) + word + this.f!.text.slice(el.selectionEnd ?? at);
    this.changed();
    setTimeout(() => { el.focus(); el.setSelectionRange(at + word.length, at + word.length); });
  }
  protected needs(fields: string[]): string {
    const sample: Record<string, string> = { walletId: '658', partyCode: 'Qk5TWQ==' };
    return `"fields": {\n${fields.map(k => `  "${k}": "${sample[k] ?? '...'}"`).join(',\n')}\n}`;
  }
  protected async reset(): Promise<void> {
    if (!confirm('Put back the original message, button and websites? Nothing is saved until you press Save format.')) return;
    try { this.show(await firstValueFrom(this.http.get<Format>(`${this.base}/default`))); this.fb.ok('The original is back. Press Save format to use it.'); } catch (e) { this.fb.fail(e); }
  }
  protected async save(): Promise<void> {
    this.fb.start();
    try { this.show(await firstValueFrom(this.http.put<Format>(this.base, this.body()))); this.fb.ok('Saved. New reminders use this format.'); } catch (e) { this.fb.fail(e); }
  }
}
