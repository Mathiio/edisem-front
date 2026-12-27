import { Type, type LucideIcon } from 'lucide-react';

import type { VizType } from '@/services/CorpusChat';

import { VIZ_BY_TYPE, VIZ_CATALOG } from './vizCatalog';

interface VizPickerProps {
  value: VizType | null;
  onChange: (value: VizType | null) => void;
  isDisabled?: boolean;
}

const OPTIONS: { type: VizType | null; label: string; icon: LucideIcon; title: string }[] = [
  { type: null, label: 'Texte seul', icon: Type, title: 'Réponse sans visualisation' },
  ...VIZ_CATALOG.map(({ type, label, icon, description }) => ({ type, label, icon, title: description })),
];

/** Choix du format de réponse, au-dessus du champ de saisie. */
export function VizPicker({ value, onChange, isDisabled = false }: VizPickerProps) {
  const selected = value ? VIZ_BY_TYPE[value] : null;

  return (
    <div className='flex flex-col gap-1.5'>
      <div role='group' aria-label='Format de la réponse' className='flex flex-wrap gap-1.5'>
        {OPTIONS.map(({ type, label, icon: Icon, title }) => {
          const isActive = type === value;
          return (
            <button
              key={type ?? 'text'}
              type='button'
              aria-pressed={isActive}
              title={title}
              disabled={isDisabled}
              onClick={() => onChange(type)}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border-2 px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isActive ? 'border-action bg-action/15 text-c6' : 'border-c3 bg-c2 text-c5 hover:bg-c3'
              }`}>
              <Icon size={14} className={isActive ? 'text-action' : 'text-c4'} aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      {selected && (
        <p className='text-xs text-c4'>
          {selected.description} · ex. « {selected.example} »
        </p>
      )}
    </div>
  );
}
