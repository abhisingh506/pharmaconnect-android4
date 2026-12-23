import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MeStore } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { APK_PATH, ConnectApi, ConnectPreview, PLAY_STORE_LIVE, forgetConnect, parseConnect, pendingConnect, playStoreUrl, rememberConnect } from '../../core/connect';
import { problemMessage } from '../../core/models';
import { native } from '../../core/native';
import { IconComponent, avatarHue, initials } from '../../shared/icon.component';

/** Where the QR on a distributor's bill leads. Works before sign-in, in a browser and in the app. */
@Component({
  selector: 'pc-connect',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <main class="connect">
      <a class="brand" routerLink="/"><span class="brand-mark" aria-hidden="true"></span>PharmaConnect</a>
      @if (preview(); as d) {
        <section class="connect-card">
          <span class="avatar sq connect-avatar" [style.--hue]="hue(d.name)" aria-hidden="true">{{ initials(d.name) }}</span>
          <h1>{{ d.name }}</h1>
          <p class="muted">Your distributor@if (d.city) { in {{ d.city }}}@if (d.verified) {<span class="connect-ok"><pc-icon name="check" [size]="14" /> Licence verified</span>}</p>
          <ul class="connect-points">
            <li><pc-icon name="camera" [size]="20" /><span><strong lang="hi">फोटो, आवाज़ या लिखकर ऑर्डर करें</strong>Order by photo, voice or text</span></li>
            <li><pc-icon name="receipt" [size]="20" /><span><strong lang="hi">बिल और बकाया तुरंत देखें</strong>See your bills and dues any time</span></li>
            <li><pc-icon name="truck" [size]="20" /><span><strong lang="hi">फोन किए बिना ऑर्डर की जानकारी</strong>Track orders without calling</span></li>
          </ul>

          @if (!signedIn()) {
            @if (isNative) {
              <button class="btn primary lg" (click)="signIn()">Continue with mobile number</button>
            } @else if (android && getApp()) {
              <a class="btn primary lg" [href]="getApp()" [attr.download]="viaApk() ? 'PharmaConnect.apk' : null">Get the app</a>
              @if (viaApk()) { <p class="small"><span lang="hi">ऐप खोलकर यही QR दोबारा स्कैन करें।</span><br />After installing, open the app and scan this QR again.</p> }
              <button class="link" (click)="signIn()">Continue in the browser</button>
            } @else {
              <button class="btn primary lg" (click)="signIn()">Continue with mobile number</button>
            }
          } @else if (shops().length) {
            @if (shops().length > 1) {
              <label for="shop">Connect which store?</label>
              <select id="shop" #s (change)="shop.set(s.value)">@for (m of shops(); track m.businessId) { <option [value]="m.businessId" [selected]="m.businessId === shopId()">{{ m.businessName }}</option> }</select>
            }
            <button class="btn primary lg" [disabled]="busy()" (click)="connect()">{{ busy() ? 'Connecting…' : 'Connect' + (shops().length === 1 ? ' ' + shops()[0].businessName : '') }}</button>
            <button class="link" (click)="later()">Not now</button>
          } @else if (distributorOnly()) {
            <p>This QR is for medical stores. You are signed in as a distributor.</p>
            <a class="btn" routerLink="/">Go to home</a>
          } @else {
            <p class="muted small">Add your store once. Then you're connected.</p>
            <button class="btn primary lg" (click)="register()">Add my store</button>
          }
          @if (error()) { <p class="status error" role="alert">{{ error() }}</p> }
        </section>
      } @else if (error()) {
        <section class="connect-card"><h1>Couldn't open this QR</h1><p role="alert">{{ error() }}</p>
          <button class="btn primary" (click)="load()">Try again</button> <a class="btn" routerLink="/">Go to home</a></section>
      } @else { <p class="muted" role="status">Loading…</p> }
    </main>
  `,
})
export class ConnectComponent implements OnInit {
  private readonly api = inject(ConnectApi);
  private readonly auth = inject(AuthService);
  private readonly me = inject(MeStore);
  private readonly router = inject(Router);
  readonly code = input.required<string>();
  readonly p = input<string>();

  protected readonly isNative = !!native();
  protected readonly android = /Android/i.test(navigator.userAgent);
  protected readonly hue = avatarHue;
  protected readonly initials = initials;
  protected readonly preview = signal<ConnectPreview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly shop = signal<string | null>(null);
  protected readonly signedIn = computed(() => this.auth.isLoggedIn() && !!this.me.me());
  protected readonly shops = computed(() => this.me.me()?.memberships.filter(m => m.kind === 'retailer') ?? []);
  protected readonly shopId = computed(() => this.shop() ?? this.shops().find(m => m.businessId === this.me.selectedBusinessId())?.businessId ?? this.shops()[0]?.businessId);
  protected readonly distributorOnly = computed(() => !this.shops().length && !!this.me.me()?.memberships.length);
  private readonly link = computed(() => {
    const l = parseConnect(this.code());
    return l && { ...l, party: this.p()?.trim().slice(0, 40) || undefined };
  });
  protected readonly viaApk = signal(false);
  protected readonly getApp = computed(() => PLAY_STORE_LIVE ? playStoreUrl(this.link()!) : this.viaApk() ? APK_PATH : null);

  ngOnInit(): void {
    void this.load();
    if (!PLAY_STORE_LIVE && this.android && !this.isNative)
      // A missing file answers with the website's own page, so the type decides.
      void fetch(APK_PATH, { method: 'HEAD' }).then(r => this.viaApk.set(r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')), () => {});
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    const l = this.link();
    if (!l) { this.error.set("We don't recognise this code. Check it, or ask your distributor for a new one."); return; }
    try {
      if (this.auth.isLoggedIn() && !this.me.me()) await this.me.load();
      this.preview.set(await this.api.preview(l.code, !this.auth.isLoggedIn()));
      const kept = pendingConnect();
      if (kept?.agreed && kept.code === l.code && this.signedIn() && this.shops().length === 1) await this.connect();
    } catch (e) { this.error.set(problemMessage(e)); }
  }

  protected signIn(): void { rememberConnect({ ...this.link()!, agreed: true }); void this.router.navigateByUrl('/login'); }
  protected register(): void { rememberConnect({ ...this.link()!, agreed: true }); void this.router.navigateByUrl(this.me.me()?.needsProfile ? '/settings/profile?welcome=1' : '/business/new'); }
  protected later(): void { forgetConnect(); void this.router.navigateByUrl(native() ? '/chats' : '/', { replaceUrl: true }); }

  protected async connect(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const shop = this.shopId()!;
      const r = await this.api.connect(this.link()!, shop);
      forgetConnect();
      this.me.selectedBusinessId.set(shop);
      await this.router.navigate(['/chats', r.chatId], { replaceUrl: true });
    } catch (e) { this.error.set(problemMessage(e)); this.busy.set(false); }
  }
}
