import type { VizDimension, VizItem } from '@/services/CorpusChat';

import { vizItemColor } from './vizCatalog';

interface BarsVizProps {
  dimension: VizDimension;
  items: VizItem[];
  recitCount: number;
}

/** Barres horizontales : récits par valeur, et part des récits analysés. */
export function BarsViz({ dimension, items, recitCount }: BarsVizProps) {
  const max = Math.max(1, ...items.map((i) => i.count));

  return (
    <ul className='flex flex-col gap-2.5'>
      {items.map((item, index) => (
        <li key={item.key} className='flex flex-col gap-1'>
          <div className='flex items-baseline justify-between gap-3 text-sm'>
            <span className='min-w-0 text-c6'>{item.label}</span>
            <span className='shrink-0 tabular-nums text-c5'>
              {item.count}
              {recitCount > 0 && (
                <span className='text-xs text-c4'> · {Math.round((item.count / recitCount) * 100)} %</span>
              )}
            </span>
          </div>
          <div className='h-2 overflow-hidden rounded-full bg-c3/50'>
            <div
              className={`h-full rounded-full ${dimension === 'type' ? '' : 'bg-datavisBlue'}`}
              style={{
                width: `${(item.count / max) * 100}%`,
                backgroundColor: dimension === 'type' ? vizItemColor(dimension, item, index) : undefined,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
