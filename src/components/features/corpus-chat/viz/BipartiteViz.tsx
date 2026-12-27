import { useMemo } from 'react';

import { BipartiteGraphCanvas } from '@/pages/visualisation/components/corpusLab/BipartiteGraphCanvas';
import { TYPE_CONFIG } from '@/pages/visualisation/recitTypeConfig';
import type { LabGraphModel } from '@/pages/visualisation/utils/corpusLabData';
import type { VizBipartiteData, VizDimension } from '@/services/CorpusChat';

import { VIZ_DIMENSION_LABELS, vizItemColor } from './vizCatalog';

/** Récits reliés aux valeurs d'une dimension ; un clic sur un récit ouvre sa fiche. */
export function BipartiteViz({ dimension, data }: { dimension: VizDimension; data: VizBipartiteData }) {
  const model = useMemo<LabGraphModel>(
    () => ({
      nodes: [
        ...data.recits.map((r) => ({
          id: `r-${r.id}`,
          label: r.title,
          side: 'left' as const,
          color: TYPE_CONFIG[r.type]?.color ?? '#94a3b8',
          meta: TYPE_CONFIG[r.type]?.short,
          url: r.url,
        })),
        ...data.values.map((v, i) => ({
          id: `v-${v.key}`,
          label: v.label,
          side: 'right' as const,
          color: dimension === 'type' ? vizItemColor(dimension, v, i) : '#94a3b8',
        })),
      ],
      links: data.recits.flatMap((r) => r.values.map((v) => ({ source: `r-${r.id}`, target: `v-${v}` }))),
    }),
    [data, dimension],
  );

  return (
    <div className='flex h-[480px] flex-col'>
      <BipartiteGraphCanvas model={model} leftLabel='Récits' rightLabel={VIZ_DIMENSION_LABELS[dimension].plural} />
    </div>
  );
}
