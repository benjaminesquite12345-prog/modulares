'use client';
import { useCallback, useEffect, useState } from 'react';
import type { CategoryView } from '@modulares/contracts';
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
