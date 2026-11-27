/**
 * Impact ledger + use-soon shelf.
 * Stored in Firestore under users/{uid}/… (offline-persistent cache, syncs when back online).
 * Falls back to localStorage in demo mode. Photos are never stored — only short text summaries.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import type { Category } from './config';
import { db, settings, uid } from './firebase';

export type Outcome = 'eaten' | 'repaired' | 'donated' | 'resold' | 'recycled' | 'composted' | 'ewaste' | 'landfill';

export interface LedgerEntry {
  id?: string;
  createdAt: number;
  item: string;
  category: Category;
  outcome: Outcome;
  weightKg: number;
  co2Kg: number;
  moneySavedUsd: number;
}

export interface ShelfItem {
  id?: string;
  item: string;
  addedAt: number;
  useByDays: number;
  weightKg: number;
  valueUsd: number;
}

const KEPT: Outcome[] = ['eaten', 'repaired', 'donated', 'resold'];

/** Estimated impact of one decision. Factors come from Remote Config. */
export function estimateImpact(category: Category, outcome: Outcome, weightKg: number, replacementUsd: number, fixCostUsd = 0) {
  const w = Math.max(0, Math.min(weightKg || 0, 50));
  const f = settings.co2PerKg;
  const kept = KEPT.includes(outcome);
  const co2Kg = outcome === 'landfill' ? 0 : w * (kept ? f[category] ?? f.unknown : f.diverted);
  const moneySavedUsd = outcome === 'eaten' || outcome === 'repaired' ? Math.max(0, replacementUsd - fixCostUsd) : 0;
  return { co2Kg: round(co2Kg), moneySavedUsd: round(moneySavedUsd), weightKg: round(w) };
}

const round = (n: number) => Math.round(n * 100) / 100;

// ---------- backend selection ----------

const useCloud = () => !!(db && uid);
const col = (name: 'ledger' | 'shelf') => collection(db!, 'users', uid!, name);

function localGet<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]') as T[];
  } catch {
    return [];
  }
}
function localSet<T>(key: string, v: T[]) {
  localStorage.setItem(key, JSON.stringify(v));
}
const newId = () => Math.random().toString(36).slice(2, 10);

// ---------- ledger ----------

export async function addLedger(e: LedgerEntry): Promise<void> {
  if (useCloud()) {
    // Don't await the server round-trip: the write lands in the offline cache instantly.
    void addDoc(col('ledger'), e);
    return;
  }
  localSet('binit.ledger', [{ ...e, id: newId() }, ...localGet<LedgerEntry>('binit.ledger')]);
}

export async function listLedger(): Promise<LedgerEntry[]> {
  if (useCloud()) {
    const snap = await getDocs(query(col('ledger'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as LedgerEntry) }));
  }
  return localGet<LedgerEntry>('binit.ledger');
}

// ---------- shelf ----------

export async function addShelf(s: ShelfItem): Promise<void> {
  if (useCloud()) {
    void addDoc(col('shelf'), s);
    return;
  }
  localSet('binit.shelf', [{ ...s, id: newId() }, ...localGet<ShelfItem>('binit.shelf')]);
}

export async function listShelf(): Promise<ShelfItem[]> {
  let items: ShelfItem[];
  if (useCloud()) {
    const snap = await getDocs(query(col('shelf'), orderBy('addedAt', 'desc'), limit(100)));
    items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as ShelfItem) }));
  } else {
    items = localGet<ShelfItem>('binit.shelf');
  }
  return items.sort((a, b) => daysLeft(a) - daysLeft(b));
}

export async function removeShelf(id: string): Promise<void> {
  if (useCloud()) {
    void deleteDoc(doc(db!, 'users', uid!, 'shelf', id));
    return;
  }
  localSet('binit.shelf', localGet<ShelfItem>('binit.shelf').filter((s) => s.id !== id));
}

export function daysLeft(s: ShelfItem): number {
  return Math.round(s.useByDays - (Date.now() - s.addedAt) / 86_400_000);
}
