import { useMemo, useState } from 'react';

import {
  FlowChart,
  FlowTooltip,
  type FlowHoverState,
  type FlowMode,
  type FlowSeries,
} from '@/pages/visualisation/components/flows/FlowChart';
import { useElementSize } from '@/pages/visualisation/hooks/useElementSize';
import type { VizDimension, VizTimelineData } from '@/services/CorpusChat';

import { vizItemColor } from './vizCatalog';

const MODES: { key: FlowMode; label: string }[] = [
  { key: 'volume', label: 'Volume' },
  { key: 'share', label: 'Part (%)' },
];

/** Évolution par année, avec le graphique de la vue Flux. */
export function TimelineViz({ dimension, data }: { dimension: VizDimension; data: VizTimelineData }) {
  const [mode, setMode] = useState<FlowMode>('volume');
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [hover, setHover] = useState<FlowHoverState | null>(null);
  const { ref, size } = useElementSize<HTMLDivElement>();

  const series = useMemo<FlowSeries>(() => {
    const byKey = (values: number[]) =>
      Object.fromEntries(data.layers.map((layer, i) => [layer.key, values[i] ?? 0]));
    return {
      layers: data.layers.map((layer, i) => ({
        key: layer.key,
        label: layer.label,
        color: vizItemColor(dimension, layer, i),
        total: layer.count,
      })),
      rows: data.rows.map((row) => ({ year: row.year, counts: byKey(row.counts), totals: byKey(row.totals) })),
    };
  }, [data, dimension]);

  return (
    <div className='flex flex-col gap-3'>
      <div role='group' aria-label='Mode de lecture' className='flex gap-1 self-end'>
        {MODES.map(({ key, label }) => (
          <button
            key={key}
            type='button'
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
            className={`cursor-pointer rounded-md px-2 py-1 text-xs transition-colors ${
              mode === key ? 'bg-c3 text-c6' : 'text-c4 hover:text-c6'
            }`}>
            {label}
          </button>
        ))}
      </div>

      <div ref={ref} className='relative h-72 overflow-hidden rounded-xl border border-c3 bg-c1'>
        <FlowChart
          data={series}
          mode={mode}
          highlightKey={highlightKey}
          selectedYear={selectedYear}
          onHover={setHover}
          onSelectYear={setSelectedYear}
        />
        {hover && <FlowTooltip hover={hover} data={series} mode={mode} containerWidth={size.width} />}
      </div>

      <ul className='flex flex-wrap gap-x-4 gap-y-1.5'>
        {series.layers.map((layer) => (
          <li
            key={layer.key}
            onMouseEnter={() => setHighlightKey(layer.key)}
            onMouseLeave={() => setHighlightKey(null)}
            className='flex items-center gap-1.5 text-xs text-c5'>
            <span className='h-2.5 w-2.5 shrink-0 rounded-full' style={{ backgroundColor: layer.color }} />
            {layer.label}
            <span className='tabular-nums text-c4'>{layer.total}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
