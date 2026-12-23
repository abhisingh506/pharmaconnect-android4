import { Component, OnInit, inject, signal } from '@angular/core';
import { Feedback } from '../../core/feedback';
import { FeatureStore, HiddenMenus, MENUS, Side } from '../../core/feature.store';
import { IconComponent } from '../../shared/icon.component';

/** The admin decides which menus distributors and chemists see. Each switch saves at once. */
@Component({
  selector: 'pc-admin-menus',
  standalone: true,
  imports: [IconComponent],
  template: `
    <section class="page">
      <h1>Menus</h1>
      <p class="muted">Switch off a menu to hide it on the website and in the app. People see the change the next time they open PharmaConnect.</p>
      <div class="menu-grid" role="table" aria-label="Menus shown to each side">
        <div class="menu-line menu-head" role="row"><span role="columnheader">Menu</span><span role="columnheader">Distributor</span><span role="columnheader">Retailer</span></div>
        @for (m of menus; track m.key) {
          <div class="menu-line" role="row">
            <span class="menu-name" role="rowheader"><pc-icon [name]="m.icon" [size]="20" /><span><strong>{{ m.name }}</strong><small>{{ m.text }}</small></span></span>
            @for (s of sides; track s) {
              <span role="cell">@if (!m.only || m.only === s) {
                <input type="checkbox" class="switch" role="switch" [checked]="shown(s, m.key)" [disabled]="fb.busy() || !ready()" (change)="toggle(s, m.key)" [attr.aria-label]="m.name + ' for ' + s + 's'" />
              } @else { <span class="muted" aria-label="Not for this side">–</span> }</span>
            }
          </div>
        }
      </div>
      @if (fb.message()) { <p class="status" [class.error]="fb.isError()" role="status">{{ fb.message() }}</p> }
      <p class="muted small">Home, Chats, Business profile and account settings always stay. Hiding a menu deletes nothing, and Pay buttons inside chats keep working.</p>
    </section>
  `,
})
export class AdminMenusComponent implements OnInit {
  protected readonly features = inject(FeatureStore);
  protected readonly fb = new Feedback();
  protected readonly menus = MENUS;
  protected readonly sides: Side[] = ['distributor', 'retailer'];
  protected readonly ready = signal(false);

  async ngOnInit(): Promise<void> { await this.features.load(); this.ready.set(true); }
  protected shown(side: Side, key: string): boolean { return !this.features.hidden()[side].includes(key); }

  protected async toggle(side: Side, key: string): Promise<void> {
    const before = this.features.hidden();
    const hide = this.shown(side, key);
    const next: HiddenMenus = { ...before, [side]: hide ? [...before[side], key] : before[side].filter(k => k !== key) };
    this.features.hidden.set(next); // the switch moves now; it goes back if saving fails
    this.fb.start();
    try {
      await this.features.save(next);
      this.fb.ok(`${MENUS.find(m => m.key === key)!.name} is now ${hide ? 'hidden from' : 'shown to'} ${side}s.`);
    } catch (e) { this.features.hidden.set(before); this.fb.fail(e); }
  }
}
