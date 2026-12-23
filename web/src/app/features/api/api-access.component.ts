import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MeStore } from '../../core/api.service';
import { rupees } from '../../core/chat/chat.models';
import { Feedback } from '../../core/feedback';
import { ApiReminder, ApiToken, PartnerApi } from '../../core/partner.api';

/** Tokens a distributor gives to their own ERP, and what that ERP sent. */
@Component({
  selector: 'pc-api-access',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <section class="page api-page">
      <h1>API access</h1>
      <p class="muted">Let your ERP send outstanding reminders to your chemists on PharmaConnect. Make a token, then paste it in the ERP or give it to your ERP company.</p>
      @if (!canManage()) { <p>Only a distributor's owner or admin can manage API access.</p> }
      @else {
        @if (fresh(); as t) {
          <div class="token-new" role="status">
            <strong>Copy the token for {{ t.name }} now</strong>
            <p class="muted small">You won't see it again. Anyone who has it can send reminders in your name, so don't post it in a chat or email.</p>
            <div class="token-copy"><input readonly [value]="t.token" aria-label="Token" (focus)="$any($event.target).select()" /><button class="btn primary" (click)="copy(t.token!)">{{ copied() ? 'Copied' : 'Copy' }}</button></div>
            <button class="link" (click)="fresh.set(null)">I've saved it</button>
          </div>
        } @else {
          <form class="token-form" (ngSubmit)="create()">
            <span><label for="erp">ERP name</label><input id="erp" name="erp" [(ngModel)]="name" maxlength="60" placeholder="e.g. Marg ERP, Busy, Tally" autocomplete="off" /></span>
            <button class="btn primary" [disabled]="busy() || name.trim().length < 2">{{ busy() ? 'Making…' : 'Make a token' }}</button>
          </form>
          <p class="muted small">Your chemists see this name on each reminder.</p>
        }

        <h2>Your tokens</h2>
        <ul class="rows">
          @for (t of tokens(); track t.id) {
            <li class="row"><div><strong>{{ t.name }}</strong>&ngsp;<span class="muted small">ends in {{ t.last4 }}</span>
              <p class="muted small">Made {{ t.createdAt | date: 'd MMM y' }}, {{ t.lastUsedAt ? 'last used ' + (t.lastUsedAt | date: 'd MMM, h:mm a') : 'not used yet' }}</p></div>
              <button class="link danger" (click)="remove(t)">Delete</button></li>
          } @empty { <li class="row muted">No tokens yet.</li> }
        </ul>

        <h2>Sent by your ERP</h2>
        <ul class="rows">
          @for (r of sent(); track r.id) {
            <li class="row"><div><strong>{{ r.to }}</strong>
              <p class="muted small">{{ r.erp }}, {{ r.at | date: 'd MMM, h:mm a' }}</p></div>
              <span class="api-sent"><strong>{{ rupees(r.amountDue) }}</strong><span class="tag" [class.ok]="r.status === 'read' || r.status === 'delivered'">{{ status[r.status] }}</span></span></li>
          } @empty { <li class="row muted">Reminders from your ERP will show here.</li> }
        </ul>

        <h2>For your ERP company</h2>
        <p>Share this page with them. It has the address, the fields and ready code.</p>
        <p class="api-share"><a class="btn" routerLink="/developers">Open the developer page</a><button class="btn" (click)="copyDocs()">{{ docsCopied() ? 'Link copied' : 'Copy its link' }}</button></p>
      }
      @if (fb.message()) { <p class="status" [class.error]="fb.isError()" role="status">{{ fb.message() }}</p> }
    </section>
  `,
})
export class ApiAccessComponent {
  private readonly api = inject(PartnerApi);
  private readonly me = inject(MeStore);
  protected readonly fb = new Feedback();
  protected readonly business = computed(() => this.me.activeBusiness());
  protected readonly canManage = computed(() => { const b = this.business(); return b?.kind === 'distributor' && (b.role === 'owner' || b.role === 'admin'); });
  protected readonly tokens = signal<ApiToken[]>([]);
  protected readonly sent = signal<ApiReminder[]>([]);
  protected readonly fresh = signal<ApiToken | null>(null);
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  protected readonly docsCopied = signal(false);
  protected readonly rupees = rupees;
  protected readonly status = { sending: 'Sending', failed: 'Not sent', sent: 'Sent', delivered: 'Delivered', read: 'Read' };
  protected name = '';

  constructor() { effect(() => { if (this.canManage()) void this.load(); }); }

  private async load(): Promise<void> {
    const id = this.business()!.businessId;
    try { const [t, s] = await Promise.all([this.api.list(id), this.api.reminders(id)]); this.tokens.set(t); this.sent.set(s); } catch (e) { this.fb.fail(e); }
  }
  protected async create(): Promise<void> {
    this.busy.set(true); this.copied.set(false);
    try { this.fresh.set(await this.api.create(this.business()!.businessId, this.name.trim())); this.name = ''; await this.load(); } catch (e) { this.fb.fail(e); } finally { this.busy.set(false); }
  }
  protected async remove(t: ApiToken): Promise<void> {
    if (!confirm(`Delete the token for ${t.name}? That ERP stops sending reminders at once.`)) return;
    try { await this.api.remove(t.id); if (this.fresh()?.id === t.id) this.fresh.set(null); await this.load(); } catch (e) { this.fb.fail(e); }
  }
  protected copy(text: string): void { navigator.clipboard?.writeText(text).then(() => this.copied.set(true), () => {}); }
  protected copyDocs(): void { navigator.clipboard?.writeText('https://pharmaconnect.appslin.com/developers').then(() => this.docsCopied.set(true), () => {}); }
}
