import { DatePipe } from '@angular/common';
import { Component, ElementRef, ViewChild, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import QRCode from 'qrcode';
import { MeStore } from '../../core/api.service';
import { AccountBill, BankDetails, Ledger, MessagePayload, rupees } from '../../core/chat/chat.models';
import { DocsApi } from '../../core/chat/docs.api';
import { problemMessage } from '../../core/models';
import { native } from '../../core/native';
import { IconComponent } from '../../shared/icon.component';

const METHODS = [
  { value: 'upi', label: 'UPI' }, { value: 'neft', label: 'NEFT' }, { value: 'imps', label: 'IMPS' },
  { value: 'rtgs', label: 'RTGS' }, { value: 'cheque', label: 'Cheque' }, { value: 'cash', label: 'Cash' },
];
/** Most banks stop a single UPI payment at ₹1 lakh. */
const UPI_MAX = 100000;

export interface PayOptions {
  /** Opens with only this bill ticked. */
  billId?: string;
  /** From a reminder the distributor's ERP sent. Its bills may exist only in that ERP, so its amount is used when they aren't here. */
  reminder?: MessagePayload;
  /** Set on the distributor's side: shows a QR for the chemist to scan. This business's own UPI ID receives the money. */
  collectFor?: string;
}

/**
 * Tick one bill or several; the amount and the UPI QR follow. Money goes straight to the distributor's account; PharmaConnect never holds it.
 * Chemist: pay, then report the reference; the distributor confirms and the ticked bills are settled first.
 * Distributor: the same screen makes a QR to show at the counter or share.
 */
@Component({
  selector: 'pc-pay-dialog',
  standalone: true,
  imports: [DatePipe, FormsModule, IconComponent, RouterLink],
  template: `
    <dialog #dlg class="dialog pay-dialog">
      <header class="panel-head">
        <h2>{{ collecting() ? 'Payment QR for ' + name() : 'Pay ' + name() }}</h2>
        <button type="button" class="icon-btn" (click)="dlg.close()" aria-label="Close"><pc-icon name="close" [size]="18" /></button>
      </header>

      @if (done()) {
        <div class="pay-done">
          <span class="pay-done-mark"><pc-icon name="check" [size]="28" /></span>
          <h3>Payment reported</h3>
          <p class="muted">{{ name() }} will check their account and confirm. Your bills update as soon as they do.</p>
          <button class="btn primary" (click)="dlg.close()">Done</button>
        </div>
      } @else {
        @if (!collecting()) {
          <ol class="pay-steps" aria-label="Steps">
            <li [class.on]="step() === 1" [class.done]="step() > 1"><span>1</span>Pay</li>
            <li [class.on]="step() === 2"><span>2</span>Tell {{ short() }}</li>
          </ol>
        }

        @if (loading()) { <p class="muted">Getting the bills…</p> }
        @else if (ready()) {
          @if (step() === 1) {
            <div class="pay-grid">
              <div>
                @if (bills().length) {
                  <div class="bill-pick-head"><strong>{{ picked().length ? picked().length + ' of ' + bills().length + ' bills' : 'Choose bills' }}</strong>
                    <span class="bill-pick-all">
                      @if (overdueBills().length && overdueBills().length < bills().length) { <button type="button" class="link" (click)="pick(overdueBills())">Overdue</button> }
                      <button type="button" class="link" (click)="pick(picked().length === bills().length ? [] : bills())">{{ picked().length === bills().length ? 'Clear' : 'Select all' }}</button>
                    </span></div>
                  <ul class="bill-pick">
                    @for (b of bills(); track b.id) {
                      <li><label [class.on]="chosen().has(b.id)">
                        <input type="checkbox" [checked]="chosen().has(b.id)" (change)="toggle(b)" />
                        <span class="bill-pick-main"><strong>{{ b.number }}</strong>
                          <span class="small" [class.error]="b.daysLate > 0" [class.muted]="b.daysLate <= 0">{{ b.disputed ? 'Disputed' : b.daysLate > 0 ? b.daysLate + (b.daysLate === 1 ? ' day late' : ' days late') : '' }}@if (!b.disputed && b.daysLate <= 0) {Due {{ b.dueDate | date: 'd MMM y' }}}</span></span>
                        <span class="bill-pick-amt">{{ rupees(b.outstanding) }}</span>
                      </label></li>
                    }
                  </ul>
                }
                <label class="pay-amount-label" for="pamt">{{ collecting() ? 'Amount to collect' : 'Amount to pay' }}</label>
                <div class="pay-amount"><span>₹</span><input id="pamt" type="number" inputmode="decimal" min="1" step="0.01" [ngModel]="amount()" (ngModelChange)="setAmount($event)" /></div>
                @if (hint(); as h) { <p class="muted small">{{ h }}</p> }
              </div>

              <div class="pay-qr-side">
                @if (qr()) {
                  <div class="pay-qr">
                    <img [src]="qr()" [alt]="'UPI QR code for ' + rupees(amount())" width="200" height="200" />
                    <strong>{{ rupees(amount()) }}</strong>
                    <span class="muted small">{{ billNames() }}</span>
                    <span class="muted small">Scan with PhonePe, Google Pay, Paytm or BHIM.</span>
                  </div>
                  @if (collecting()) { <button type="button" class="btn primary lg" (click)="shareQr()">{{ canShare ? 'Share QR' : 'Download QR' }}</button> }
                  @else { <a class="btn primary lg" [href]="upiUrl()">Pay {{ rupees(amount()) }} with a UPI app</a>
                    <button type="button" class="link" (click)="shareQr()">{{ canShare ? 'Share this QR' : 'Download this QR' }}</button> }
                } @else {
                  <div class="pay-qr-empty"><pc-icon name="qr" [size]="34" /><p class="small">{{ noQr() }}</p>
                    @if (collecting() && !vpaLink()) { <a class="btn sm" routerLink="/outstanding" [queryParams]="{ tab: 'setup' }" (click)="dlg.close()">Open payment setup</a> }</div>
                }
              </div>
            </div>

            @if (bank(); as b) {
              <details class="bank-box" [open]="!qr()">
                <summary>Bank transfer (NEFT / IMPS / RTGS)</summary>
                <dl>
                  <div><dt>Account name</dt><dd>{{ b.accountName }}</dd></div>
                  <div><dt>Account number</dt><dd>{{ b.accountNo }} <button type="button" class="link small" (click)="copy(b.accountNo)">Copy</button></dd></div>
                  <div><dt>IFSC</dt><dd>{{ b.ifsc }} <button type="button" class="link small" (click)="copy(b.ifsc)">Copy</button></dd></div>
                  @if (b.bankName) { <div><dt>Bank</dt><dd>{{ b.bankName }}</dd></div> }
                </dl>
              </details>
            }
            @if (!collecting()) {
              <div class="form-actions">
                <button class="btn" (click)="step.set(2)" [disabled]="!(amount() > 0)">I've paid, next</button>
                <span class="muted small">You can also pay in cash or by cheque and report it.</span>
              </div>
            }
          } @else {
            <div class="two">
              <span><label for="pmethod">How you paid</label>
                <select id="pmethod" [(ngModel)]="method">@for (m of methods; track m.value) { <option [value]="m.value">{{ m.label }}</option> }</select></span>
              <span><label for="pdate">Paid on</label><input id="pdate" type="date" [(ngModel)]="paidOn" [max]="today" /></span>
            </div>
            <label for="pref">{{ refLabel() }}</label>
            <input id="pref" [(ngModel)]="reference" [placeholder]="refHint()" [attr.inputmode]="method === 'upi' ? 'numeric' : null" autocomplete="off" maxlength="40" />
            <p class="muted small">{{ method === 'upi' ? 'Find the 12-digit UTR or UPI reference in your UPI app’s payment history.' : method === 'cash' ? 'Add who you handed it to, if you like.' : 'This helps them find the payment in their bank statement.' }}</p>
            <div class="pay-summary"><span>Reporting</span><strong>{{ rupees(amount()) }}</strong><span>to {{ name() }}</span>@if (picked().length) { <span class="muted small pay-summary-bills">{{ billNames() }}</span> }</div>
            <div class="form-actions">
              <button class="btn" (click)="step.set(1)">Back</button>
              <button class="btn primary" (click)="report()" [disabled]="busy() || !canReport()">{{ busy() ? 'Sending…' : 'Report payment' }}</button>
            </div>
          }
        }
        @if (error()) { <p class="status error" role="alert">{{ error() }}</p> }
      }
    </dialog>
  `,
})
export class PayDialogComponent {
  private readonly api = inject(DocsApi);
  private readonly me = inject(MeStore);
  readonly reported = output<void>();
  @ViewChild('dlg') private dlg?: ElementRef<HTMLDialogElement>;

  protected readonly rupees = rupees;
  protected readonly methods = METHODS;
  protected readonly canShare = !!native() || (typeof navigator.canShare === 'function' && matchMedia('(pointer: coarse)').matches);
  protected readonly name = signal('');
  protected readonly collecting = signal(false);
  protected readonly bills = signal<AccountBill[]>([]);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  private readonly ledger = signal<Ledger | null>(null);
  /** Any valid UPI link to this distributor. Amount, note and reference are filled in per selection. */
  protected readonly vpaLink = signal<string | null>(null);
  private readonly serverNote = signal<string | null>(null);
  protected readonly bank = signal<BankDetails | null>(null);
  protected readonly amount = signal(0);
  protected readonly qr = signal<string | null>(null);
  protected readonly upiUrl = signal<string | null>(null);
  protected readonly step = signal(1);
  protected readonly loading = signal(false);
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly today = new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time
  protected method = 'upi';
  protected reference = '';
  protected paidOn = this.today;
  private chatId = '';
  private round = 0;

  protected readonly reminder = signal<MessagePayload | null>(null);
  protected readonly picked = computed(() => this.bills().filter(b => this.chosen().has(b.id)));
  protected readonly overdueBills = computed(() => this.bills().filter(b => b.daysLate > 0 && !b.disputed));
  protected readonly billNames = computed(() => {
    const p = this.picked();
    if (!p.length) return '';
    return (p.length === 1 ? 'Bill ' : 'Bills ') + p.slice(0, 4).map(b => b.number).join(', ') + (p.length > 4 ? ` and ${p.length - 4} more` : '');
  });
  private readonly sum = computed(() => round2(this.picked().reduce((n, b) => n + b.outstanding, 0)));
  /** Bills can add up to more than is owed: an advance, or a payment still waiting for confirmation. Nobody should pay that part twice. */
  private readonly owed = computed(() => { const l = this.ledger(); return l ? Math.max(0, round2(l.outstanding - l.pendingConfirmation)) : Infinity; });
  protected readonly hint = computed(() => {
    const waiting = this.ledger()?.pendingConfirmation ?? 0;
    const who = this.collecting() ? 'They have already reported' : 'You have already reported';
    const cut = round2(this.sum() - this.owed());
    const r = this.reminder();
    if (r && !this.picked().length) return `${waiting > 0 ? `You have already reported ${rupees(waiting)}, waiting for confirmation. It is taken off. ` : ''}From the reminder of ${new Date(r.asOn ?? '').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. If you paid something after that, lower the amount.`;
    if (waiting > 0) return `${who} ${rupees(waiting)}, waiting for confirmation. Check it isn't for the same bills.${cut > 0 ? ' It is taken off this amount.' : ''}`;
    if (cut > 0) return `${rupees(cut)} already paid in advance is taken off.`;
    return this.bills().length ? 'Change the amount to pay part.' : 'No open bills. You can still pay an advance.';
  });
  protected readonly noQr = computed(() => {
    if (!this.vpaLink()) return this.collecting() ? 'Add your UPI ID in payment setup to make QR codes.' : this.serverNote() ?? 'This distributor has not added a UPI ID yet.';
    if (this.amount() > UPI_MAX) return 'UPI payments are usually limited to ₹1,00,000. Tick fewer bills, or use a bank transfer.';
    return this.bills().length ? 'Tick the bills to pay and the QR appears here.' : 'Enter an amount and the QR appears here.';
  });

  protected short(): string { return this.name().split(' ')[0] || 'them'; }

  async open(chatId: string, partnerName: string, opts: PayOptions = {}): Promise<void> {
    const round = ++this.round;
    this.chatId = chatId;
    this.name.set(partnerName);
    this.collecting.set(!!opts.collectFor);
    this.step.set(1);
    for (const s of [this.done, this.ready, this.busy]) s.set(false);
    for (const s of [this.error, this.qr, this.upiUrl, this.vpaLink, this.serverNote]) s.set(null);
    this.bank.set(null); this.ledger.set(null); this.bills.set([]); this.chosen.set(new Set()); this.amount.set(0);
    this.reminder.set(opts.reminder ?? null);
    this.reference = '';
    this.paidOn = this.today;
    this.dlg?.nativeElement.showModal();
    this.loading.set(true);
    try {
      const [book, ledger, link] = await Promise.all([
        allowed(this.api.account(chatId)), allowed(this.api.ledger(chatId)), opts.collectFor ? this.ownLink(opts.collectFor) : this.theirLink(chatId, opts.reminder?.amount),
      ]);
      // A single bill can still have a link when the whole balance is over the UPI limit or already reported.
      let url = link.url;
      const pending = book?.pendingBills ?? [];
      const small = pending.find(b => b.outstanding <= UPI_MAX);
      if (!url && !opts.collectFor && small) {
        const one = await this.api.invoicePay(small.id);
        url = one.upiUrl ?? null;
        link.note = one.note ?? link.note; link.bank ??= one.bank ?? null;
      }
      if (round !== this.round) return; // closed and opened for someone else meanwhile
      this.vpaLink.set(url); this.serverNote.set(link.note); this.bank.set(link.bank);
      this.ledger.set(ledger);
      this.bills.set(pending);
      this.method = url || !link.bank ? 'upi' : 'neft';
      this.ready.set(true);
      const named = new Set(opts.reminder?.billNumbers ?? []);
      const asked = pending.filter(b => b.id === opts.billId || named.has(b.number));
      const due = this.overdueBills();
      this.pick(asked.length ? asked : (ledger?.pendingConfirmation ?? 0) > 0 ? [] : due.length ? due : pending.filter(b => !b.disputed));
      if (opts.reminder && !asked.length) { this.chosen.set(new Set()); this.setAmount(Math.max(0, (opts.reminder.amount ?? 0) - (ledger?.pendingConfirmation ?? 0))); }
    } catch (e) { if (round === this.round) this.error.set(problemMessage(e)); } finally { if (round === this.round) this.loading.set(false); }
  }

  private async theirLink(chatId: string, due?: number): Promise<{ url: string | null; note: string | null; bank: BankDetails | null }> {
    const pi = await this.api.ledgerPay(chatId, due ? Math.min(due, UPI_MAX) : undefined);
    return { url: pi.upiUrl ?? null, note: pi.note ?? null, bank: pi.bank ?? null };
  }
  private async ownLink(businessId: string): Promise<{ url: string | null; note: string | null; bank: BankDetails | null }> {
    const s = await this.api.paymentSettings(businessId);
    const mine = this.me.me()?.memberships.find(m => m.businessId === businessId);
    const payee = s.upiPayeeName || mine?.businessName || 'Payment';
    return { url: s.upiVpa ? `upi://pay?pa=${encodeURIComponent(s.upiVpa)}&pn=${encodeURIComponent(payee)}&am=0&cu=INR&tn=x&tr=x` : null, note: null, bank: null };
  }

  protected toggle(b: AccountBill): void {
    const next = new Set(this.chosen());
    if (!next.delete(b.id)) next.add(b.id);
    this.pick(this.bills().filter(x => next.has(x.id)));
  }
  protected pick(list: AccountBill[]): void {
    this.chosen.set(new Set(list.map(b => b.id)));
    this.setAmount(Math.min(this.sum(), this.owed()));
  }

  protected setAmount(value: number | null): void {
    const amount = round2(Number(value) || 0);
    this.amount.set(amount);
    const base = this.vpaLink();
    if (!base || !(amount > 0) || amount > UPI_MAX) { this.upiUrl.set(null); this.qr.set(null); return; }
    const numbers = this.picked().map(b => b.number).join(' ');
    const note = !numbers && this.reminder()?.billNumbers?.length ? 'Bills ' + this.reminder()!.billNumbers!.join(' ') : numbers ? (this.picked().length === 1 ? 'Bill ' : 'Bills ') + numbers : 'Payment';
    const put = (url: string, key: string, v: string) => url.replace(new RegExp(`([?&]${key}=)[^&]*`), (_, k: string) => k + encodeURIComponent(v));
    const url = put(put(put(base, 'am', amount.toFixed(2)), 'tn', note.length > 50 ? note.slice(0, 47) + '...' : note), 'tr', 'PC' + Date.now().toString(36).toUpperCase());
    this.upiUrl.set(url);
    QRCode.toDataURL(url, { margin: 1, width: 400 }).then(q => { if (this.upiUrl() === url) this.qr.set(q); }, () => this.qr.set(null));
  }

  /** The QR with the name, amount and bill numbers on it, so it still makes sense after it is forwarded. */
  protected async shareQr(): Promise<void> {
    const src = this.qr();
    if (!src) return;
    const payee = new URLSearchParams(this.upiUrl()!.split('?')[1]).get('pn') ?? '';
    const c = document.createElement('canvas'); c.width = 720; c.height = 940;
    const g = c.getContext('2d')!;
    const img = new Image(); img.src = src; await img.decode();
    const font = getComputedStyle(document.body).fontFamily;
    const line = (t: string, y: number, size: number, color: string, weight = 400) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.fillText(t, 360, y, 640); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, 720, 940); g.textAlign = 'center';
    line('Pay ' + payee, 80, 36, '#101d1a', 500); line(rupees(this.amount()), 160, 64, '#0a7a5c', 700);
    g.imageSmoothingEnabled = false; g.drawImage(img, 90, 200, 540, 540);
    line(this.billNames() || 'Payment', 800, 30, '#101d1a', 500); line('Scan with PhonePe, Google Pay, Paytm or BHIM', 860, 26, '#5d6f69');
    const file = `Payment QR ${this.picked().length === 1 ? this.picked()[0].number.replace(/[^\w-]+/g, '-') : this.name().replace(/[^\p{L}\p{N} _-]+/gu, '')}.png`;
    const png = c.toDataURL('image/png');
    try {
      const n = native();
      if (n?.shareImage) { await n.shareImage(file, png); return; }
      if (this.canShare) {
        const f = new File([await (await fetch(png)).blob()], file, { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
      }
      const a = document.createElement('a'); a.href = png; a.download = file; a.click();
    } catch (e) { if ((e as Error)?.name !== 'AbortError' && !/cancel/i.test(String((e as Error)?.message))) this.error.set('Could not share the QR. Take a screenshot instead.'); }
  }

  protected refLabel(): string {
    return ({ upi: 'UTR / UPI reference', neft: 'NEFT UTR', imps: 'IMPS reference', rtgs: 'RTGS UTR', cheque: 'Cheque number', cash: 'Note (optional)' } as Record<string, string>)[this.method] ?? 'Reference';
  }
  protected refHint(): string { return this.method === 'upi' ? 'e.g. 431298765012' : this.method === 'cheque' ? 'e.g. 004512' : ''; }
  protected canReport(): boolean {
    if (!(this.amount() > 0) || !this.paidOn) return false;
    const ref = this.reference.trim();
    return this.method === 'cash' || (this.method === 'upi' ? /^\d{12}$/.test(ref) : ref.length >= 4);
  }

  protected async report(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.reportPayment({
        chatId: this.chatId, amount: this.amount(), method: this.method, reference: this.reference.trim() || null, paidOn: this.paidOn,
        invoiceIds: this.picked().map(b => b.id),
      });
      this.done.set(true);
      this.reported.emit();
    } catch (e) { this.error.set(problemMessage(e)); } finally { this.busy.set(false); }
  }

  protected copy(text: string): void { void navigator.clipboard?.writeText(text).catch(() => {}); }
}

/** Staff may report payments without being allowed to see the ledger: they type the amount. Any other failure must show, or a payment could be made twice. */
function allowed<T>(p: Promise<T>): Promise<T | null> { return p.catch(e => { if ((e as { status?: number }).status === 403) return null; throw e; }); }
function round2(n: number): number { return Math.round(n * 100) / 100; }
