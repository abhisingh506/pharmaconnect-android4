import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ApiToken { id: string; name: string; last4: string; createdAt: string; lastUsedAt?: string; /** Only right after creating it. */ token?: string; }
export interface ApiReminder { id: string; requestId: string; erp: string; to: string; amountDue: number; status: 'sending' | 'failed' | 'sent' | 'delivered' | 'read'; at: string; }

@Injectable({ providedIn: 'root' })
export class PartnerApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/v1/api-tokens`;
  list(businessId: string) { return firstValueFrom(this.http.get<ApiToken[]>(this.base, { params: { businessId } })); }
  create(businessId: string, name: string) { return firstValueFrom(this.http.post<ApiToken>(this.base, { businessId, name })); }
  remove(id: string) { return firstValueFrom(this.http.delete(`${this.base}/${id}`)); }
  reminders(businessId: string) { return firstValueFrom(this.http.get<ApiReminder[]>(`${this.base}/reminders`, { params: { businessId } })); }
}
