import type { CashRegisterClosing } from '../types/accounting';
import { getApiUrl } from './apiConfig';
import { getAuthHeaders, getInMemoryAuthToken } from './authSessionStore';

const CASH_CLOSINGS_STORAGE_KEY = 'meh_cash_closings_v1';

export function loadLocalCashClosings(): CashRegisterClosing[] {
  try {
    const raw = localStorage.getItem(CASH_CLOSINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('Error loading local cash closings:', err);
  }
  return [];
}

export function saveLocalCashClosings(closings: CashRegisterClosing[]): void {
  try {
    localStorage.setItem(CASH_CLOSINGS_STORAGE_KEY, JSON.stringify(closings));
  } catch (err) {
    console.warn('Error saving local cash closings:', err);
  }
}

export async function fetchServerCashClosings(): Promise<CashRegisterClosing[] | null> {
  try {
    if (!getInMemoryAuthToken()) return null;
    const res = await fetch(getApiUrl('/api/cash-closings'), {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.ok && Array.isArray(json.data)) {
      return json.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function pushServerCashClosings(closings: CashRegisterClosing[]): Promise<boolean> {
  try {
    if (!getInMemoryAuthToken()) return false;
    const res = await fetch(getApiUrl('/api/cash-closings'), {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ closings }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
