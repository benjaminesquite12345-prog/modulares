'use client';
import { useState } from 'react';
import { toggleFavorite } from '@/lib/catalog';
import { useI18n } from '@/i18n';

/** Estrella de favorito: una sola lista personal por usuario. */
export function FavoriteButton({ c, onChange }: { c: { id: string; name: string; isFavorite: boolean }; onChange: (on: boolean) => void }) {
  const { d } = useI18n();
  const [busy, setBusy] = useState(false);
  const label = c.isFavorite ? d.catalog.unfavorite : d.catalog.favorite;
  return (
    <button
      type="button"
      aria-label={`${label}: ${c.name}`}
      aria-pressed={c.isFavorite}
      title={label}
      disabled={busy}
      className={`text-lg leading-none ${c.isFavorite ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
      onClick={async () => {
        setBusy(true);
        try {
          onChange((await toggleFavorite(c.id, !c.isFavorite)).isFavorite);
        } finally {
          setBusy(false);
        }
      }}
    >
      {c.isFavorite ? '★' : '☆'}
    </button>
  );
}

