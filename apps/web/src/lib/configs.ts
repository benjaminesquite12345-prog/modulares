'use client';
import { useEffect, useState } from 'react';

/* Selección de configuraciones para el comparador (hasta 4), guardada en la pestaña del navegador. */
const KEY = 'modulares.compare.configs';
const EVENT = 'modulares-compare-configs';
export const MAX_CONFIG_COMPARE = 4;
export type ConfigCompareItem = { id: string; label: string };

function read(): ConfigCompareItem[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.slice(0, MAX_CONFIG_COMPARE) : [];
  } catch {
    return [];
  }
}

export function useConfigCompare() {
  const [items, setItems] = useState<ConfigCompareItem[]>([]);
  useEffect(() => {
    const sync = () => setItems(read());
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const save = (next: ConfigCompareItem[]) => {
    sessionStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  };
  const has = (id: string) => items.some((i) => i.id === id);
  return {
    items,
    has,
    full: items.length >= MAX_CONFIG_COMPARE,
    toggle: (c: ConfigCompareItem) => save(has(c.id) ? items.filter((i) => i.id !== c.id) : [...items, c].slice(0, MAX_CONFIG_COMPARE)),
    remove: (id: string) => save(items.filter((i) => i.id !== id)),
    clear: () => save([]),
  };
}

/** Días completos que faltan hasta una fecha (0 si ya pasó). */
export function daysLeft(iso: string | null) {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));
}
