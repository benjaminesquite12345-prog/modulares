'use client';
import { useCallback, useEffect, useState } from 'react';
import { DIMENSION_KEYS, type CategoryView, type DimensionKey, type Dimensions, type FamilyView, type MaterialView } from '@modulares/contracts';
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
