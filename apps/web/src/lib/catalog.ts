'use client';
import { useCallback, useEffect, useState } from 'react';
import { DIMENSION_KEYS, MAX_COMPARE, type CategoryView, type DimensionKey, type Dimensions, type FamilyView, type MaterialView } from '@modulares/contracts';
import { api } from './api';

/** Ordena las categorías como árbol (padre antes que hijos) con su profundidad. */
export function asTree(list: CategoryView[]): Array<CategoryView & { depth: number; path: string }> {
  const byParent = new Map<string | null, CategoryView[]>();
  for (const c of list) {
    const k = c.parentId && list.some((p) => p.id === c.parentId) ? c.parentId : null;
    byParent.set(k, [...(byParent.get(k) ?? []), c]);
  }
  const out: Array<CategoryView & { depth: number; path: string }> = [];
  const walk = (parent: string | null, depth: number, prefix: string) => {
    for (const c of byParent.get(parent) ?? []) {
      const path = prefix ? `${prefix} › ${c.name}` : c.name;
      out.push({ ...c, depth, path });
      walk(c.id, depth + 1, path);
    }
  };
  walk(null, 0, '');
  return out;
}

export function useCategories(status: 'ACTIVE' | 'ARCHIVED' | 'ALL' = 'ACTIVE') {
  const [data, setData] = useState<CategoryView[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    api<CategoryView[]>(`/catalog/categories?status=${status}`).then(setData).catch((e) => {
      setData([]);
      setError(e);
    });
  }, [status]);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

export function useMaterials() {
  const [data, setData] = useState<MaterialView[] | null>(null);
  useEffect(() => {
    api<MaterialView[]>('/catalog/materials').then(setData).catch(() => setData([]));
  }, []);
  return data;
}

export function useFamilies() {
  const [data, setData] = useState<FamilyView[] | null>(null);
  useEffect(() => {
    api<FamilyView[]>('/catalog/families').then(setData).catch(() => setData([]));
  }, []);
  return data;
}

/** Medidas como texto: «Largo 600 · Ancho 400» en el orden fijo de DIMENSION_KEYS. */
export function formatDimensions(dims: Dimensions, labels: Record<DimensionKey, string>, locale: string): string {
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-GT', { maximumFractionDigits: 2 });
  return DIMENSION_KEYS.filter((k) => dims[k] !== undefined)
    .map((k) => `${labels[k]} ${nf.format(dims[k]!)} mm`)
    .join(' · ');
}

/* ───── Selección para el comparador (hasta 4), guardada en la pestaña del navegador ───── */

const COMPARE_KEY = 'modulares.compare';
const COMPARE_EVENT = 'modulares-compare';

export type CompareItem = { id: string; modularCode: string };

function readCompare(): CompareItem[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(COMPARE_KEY) ?? '[]');
    return Array.isArray(v) ? v.slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}

export function useCompare() {
  const [items, setItems] = useState<CompareItem[]>([]);
  useEffect(() => {
    const sync = () => setItems(readCompare());
    sync();
    window.addEventListener(COMPARE_EVENT, sync);
    return () => window.removeEventListener(COMPARE_EVENT, sync);
  }, []);
  const save = (next: CompareItem[]) => {
    sessionStorage.setItem(COMPARE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(COMPARE_EVENT));
  };
  const has = (id: string) => items.some((i) => i.id === id);
  return {
    items,
    has,
    full: items.length >= MAX_COMPARE,
    toggle: (c: CompareItem) => save(has(c.id) ? items.filter((i) => i.id !== c.id) : [...items, c].slice(0, MAX_COMPARE)),
    clear: () => save([]),
  };
}

/** Marca o quita un favorito; devuelve el nuevo estado. */
export function toggleFavorite(id: string, on: boolean) {
  return api<{ isFavorite: boolean }>(`/catalog/components/${id}/${on ? 'favorite' : 'unfavorite'}`, { method: 'POST', json: {} });
}
