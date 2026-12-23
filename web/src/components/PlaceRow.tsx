import { MapPin, X } from 'lucide-react';
import { mapUrl, placeParts } from '../lib/place';

interface PlaceRowProps {
  place: string;
  onRemove: () => void;
  disabled?: boolean;
}

/** Onde o iPhone estava na hora da compra: tocar abre o mapa; o X apaga (ex.: compra online feita de casa) */
export function PlaceRow({ place, onRemove, disabled }: PlaceRowProps) {
  const { address, area } = placeParts(place);
  return (
    <div className="flex items-center rounded-xl border border-line bg-surface">
      <a
        href={mapUrl(place)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Ver no mapa: ${[address, area].filter(Boolean).join(', ')}`}
        className="flex-1 min-w-0 min-h-[56px] flex items-center gap-3 pl-3 py-2 rounded-xl hover:bg-ink/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
      >
        <MapPin className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-medium break-words">{address}</span>
          <span className="block text-xs text-muted">{area && `${area} · `}<span className="font-bold text-accent">Ver no mapa</span></span>
        </span>
      </a>
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label="Remover local"
        title="Remover local"
        className="shrink-0 w-11 h-11 mx-1 grid place-items-center rounded-xl text-muted hover:text-bad transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
