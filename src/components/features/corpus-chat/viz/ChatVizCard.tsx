import { lazy, Suspense } from 'react';
import { Info } from 'lucide-react';

import { TYPE_CONFIG } from '@/pages/visualisation/recitTypeConfig';
import type { RecitType } from '@/pages/visualisation/hooks/useRecitsData';
import type { ChatViz } from '@/services/CorpusChat';

import { VIZ_BY_TYPE, VIZ_DIMENSION_LABELS } from './vizCatalog';

const LazyChatVizChart = lazy(() => import('./ChatVizChart'));

function plural(count: number, singular: string, many = `${singular}s`): string {
  return `${count} ${count > 1 ? many : singular}`;
}

function describeFilters({ types, yearMin, yearMax, values }: ChatViz['spec']['filters']): string[] {
  const chips = types.map((t) => TYPE_CONFIG[t]?.label ?? t);
  if (yearMin !== null && yearMax !== null) chips.push(yearMin === yearMax ? `${yearMin}` : `${yearMin}–${yearMax}`);
  else if (yearMin !== null) chips.push(`depuis ${yearMin}`);
  else if (yearMax !== null) chips.push(`jusqu'à ${yearMax}`);
  chips.push(...values.map((v) => `${VIZ_DIMENSION_LABELS[v.dimension].singular} : ${v.label}`));
  return chips;
}

function describeScope({ meta }: ChatViz): string {
  const parts = [`${plural(meta.recitCount, 'récit')} ${meta.recitCount > 1 ? 'analysés' : 'analysé'}`];
  if (meta.excludedCount > 0) {
    parts.push(`${meta.excludedCount} non ${meta.excludedCount > 1 ? 'renseignés' : 'renseigné'}`);
  }
  if (meta.truncated) {
    const unit = meta.truncated.unit === 'recits' ? 'récits affichés' : 'valeurs affichées';
    parts.push(`${meta.truncated.shown} ${unit} sur ${meta.truncated.available}`);
  }
  return parts.join(' · ');
}

function describeUndated({ meta }: ChatViz): string | null {
  if (!meta.undatedCount) return null;
  const types = Object.entries(meta.undatedByType ?? {}).map(
    ([type, count]) => `${TYPE_CONFIG[type as RecitType]?.short ?? type} : ${count}`,
  );
  const count = plural(meta.undatedCount, 'récit');
  return `${count} sans date ${meta.undatedCount > 1 ? 'absents' : 'absent'} du graphique (${types.join(', ')})`;
}

/** Visualisation d'une réponse : titre, filtres, graphique et périmètre des données. */
export function ChatVizCard({ viz }: { viz: ChatViz }) {
  const entry = VIZ_BY_TYPE[viz.type];
  if (!entry) return null;

  const Icon = entry.icon;
  const filters = describeFilters(viz.spec.filters);
  const undated = describeUndated(viz);

  return (
    <figure
      data-testid='chat-viz-card'
      data-viz-type={viz.type}
      className='flex flex-col gap-4 rounded-2xl border border-c3 bg-c2 p-4'>
      <figcaption className='flex items-start gap-3'>
        <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-datavisBlue/15 text-datavisBlue'>
          <Icon size={16} aria-hidden />
        </span>
        <div className='flex min-w-0 flex-col gap-1.5'>
          <p className='text-sm font-semibold leading-snug text-c6'>{viz.title}</p>
          <p className='text-xs text-c4'>
            {viz.spec.dimensions.map((d) => VIZ_DIMENSION_LABELS[d].plural).join(' × ')}
          </p>
          {filters.length > 0 && (
            <ul className='flex flex-wrap gap-1.5' aria-label='Filtres appliqués'>
              {filters.map((filter) => (
                <li key={filter} className='rounded-md bg-c3/60 px-2 py-0.5 text-xs text-c5'>
                  {filter}
                </li>
              ))}
            </ul>
          )}
        </div>
      </figcaption>

      <Suspense
        fallback={<div className='h-72 animate-pulse rounded-xl bg-c3/50' role='status' aria-label='Chargement du graphique' />}>
        <LazyChatVizChart viz={viz} />
      </Suspense>

      <div className='flex flex-col gap-1 border-t border-c3/60 pt-3 text-xs text-c4'>
        <p>{describeScope(viz)} · chiffres calculés sur le corpus EdiSem</p>
        {undated && <p className='text-datavisOrange'>{undated}</p>}
      </div>
    </figure>
  );
}

/** Explication affichée quand la visualisation demandée n'a pas pu être produite. */
export function ChatVizNotice({ message }: { message: string }) {
  return (
    <p
      role='note'
      className='flex items-start gap-2 rounded-xl border border-c3 bg-c2/60 px-3 py-2.5 text-xs leading-relaxed text-c5'>
      <Info size={14} className='mt-0.5 shrink-0 text-c4' aria-hidden />
      <span>Pas de visualisation pour cette réponse : {message}</span>
    </p>
  );
}
