import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { MeStore } from './api.service';

export type Side = 'distributor' | 'retailer';
export type HiddenMenus = Record<Side, string[]>;

/** Menus the admin can hide. The same keys are checked in PlatformSettings.cs. Home, Chats, the business profile and settings always stay. */
export const MENUS: { key: string; name: string; text: string; icon: string; only?: Side }[] = [
  { key: 'catalog', name: 'Catalog', text: 'Browse and order medicines', icon: 'box', only: 'retailer' },
  { key: 'add-distributor', name: 'Add a distributor', text: 'Scan the QR on a bill', icon: 'qr', only: 'retailer' },
  { key: 'status', name: 'Status', text: 'Updates and offers. "Updates" in the app', icon: 'status' },
  { key: 'outstanding', name: 'Payments', text: 'What is due, reports and setup', icon: 'rupee' },
  { key: 'account-book', name: 'Ledger and bills', text: 'Statement, bill copies, receipts', icon: 'book' },
  { key: 'expiry', name: 'Batch expiry', text: 'Batches that expire soon', icon: 'calendar' },
  { key: 'broadcasts', name: 'Broadcasts', text: 'One message to many partners', icon: 'megaphone' },
  { key: 'starred', name: 'Starred', text: 'Saved messages', icon: 'star' },
  { key: 'team', name: 'Team', text: 'Staff and what they can do', icon: 'users' },
  { key: 'bill-qr', name: 'Bill QR', text: 'QR to print on bills', icon: 'receipt', only: 'distributor' },
  { key: 'pricing', name: 'Retailer prices', text: 'Special rates and discounts', icon: 'tag', only: 'distributor' },
  { key: 'erp', name: 'Marg ERP', text: 'Connection and sync', icon: 'plug', only: 'distributor' },
  { key: 'api-access', name: 'API access', text: 'Tokens for any ERP', icon: 'lock', only: 'distributor' },
];

const SAVED = 'pc.menus.hidden';
const NONE: HiddenMenus = { distributor: [], retailer: [] };

/**
 * What the admin has hidden. One style rule per hidden menu takes away every link to it, in the menu, the tabs and inside pages,
 * so a new link somewhere can't be forgotten. The shell also leaves a page that is hidden.
 */
@Injectable({ providedIn: 'root' })
export class FeatureStore {
  private readonly http = inject(HttpClient);
  private readonly me = inject(MeStore);
  readonly hidden = signal<HiddenMenus>(saved());
  private readonly now = computed(() => { const kind = this.me.activeBusiness()?.kind as Side | undefined; return kind ? this.hidden()[kind] ?? [] : []; });
  private readonly style = document.head.appendChild(document.createElement('style'));
  private at = 0;

  constructor() {
    effect(() => {
      this.style.textContent = this.now().filter(k => /^[a-z-]+$/.test(k)).map(k =>
        `${k === 'team' ? 'a[href^="/business/"][href$="/team"]' : `a[href="/${k}"], a[href^="/${k}?"]`}, [data-menu="${k}"] { display: none !important; }`).join('\n');
    });
    // A change by the admin arrives the next time the person comes back to the app or tab.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - this.at > 60_000) void this.load(); });
  }

  isHidden(path: string): boolean {
    const key = /^\/business\/[^/]+\/team$/.test(path) ? 'team' : path.split('/')[1] ?? '';
    return this.now().includes(key);
  }

  /** Offline or an older server: keeps what was known. */
  async load(): Promise<void> {
    this.at = Date.now();
    try { this.set(await firstValueFrom(this.http.get<HiddenMenus>(`${environment.apiUrl}/api/v1/features`))); } catch { /* next time */ }
  }
  async save(h: HiddenMenus): Promise<void> { this.set(await firstValueFrom(this.http.put<HiddenMenus>(`${environment.apiUrl}/api/v1/admin/settings/menus`, h))); }

  private set(h: HiddenMenus): void {
    this.hidden.set({ ...NONE, ...h });
    try { localStorage.setItem(SAVED, JSON.stringify(h)); } catch { /* storage blocked */ }
  }
}

function saved(): HiddenMenus {
  try { return { ...NONE, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') }; } catch { return NONE; }
}
