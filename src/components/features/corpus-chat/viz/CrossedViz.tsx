import { useMemo } from 'react';

import { CrossMatrixPanel } from '@/pages/visualisation/components/CrossMatrixPanel';
import { SankeyChart } from '@/pages/visualisation/components/SankeyChart';
import type { VizCrossedData, VizDimension } from '@/services/CorpusChat';

import { VIZ_DIMENSION_LABELS, vizItemColor } from './vizCatalog';

interface CrossedVizProps {
  dimensions: VizDimension[];
  data: VizCrossedData;
}

/** Croisement de deux dimensions sous forme de matrice. */
export function MatrixViz({ dimensions, data }: CrossedVizProps) {
  const model = useMemo(() => {
    const rowLabels = new Map(data.rows.map((r) => [r.key, r.label]));
    const colLabels = new Map(data.cols.map((c) => [c.key, c.label]));
    return {
      rows: data.rows.map((r) => r.label),
      cols: data.cols.map((c) => c.label),
      cells: data.cells.map((c) => ({
        row: rowLabels.get(c.row) ?? c.row,
        col: colLabels.get(c.col) ?? c.col,
        count: c.count,
      })),
      max: Math.max(1, ...data.cells.map((c) => c.count)),
    };
  }, [data]);

  return (
    <div className='flex h-[520px] flex-col'>
      <CrossMatrixPanel
        {...model}
        rowLabel={VIZ_DIMENSION_LABELS[dimensions[0]].singular}
        colLabel={VIZ_DIMENSION_LABELS[dimensions[1]].singular}
        showTopPairs={false}
      />
    </div>
  );
}

/** Croisement de deux dimensions sous forme de flux. */
export function SankeyViz({ dimensions, data }: CrossedVizProps) {
  const [leftDimension, rightDimension] = dimensions;

  const model = useMemo(() => {
    // Hauteur d'un nœud = somme de ses flux affichés, comme dans le volet Datavisualisation.
    const sum = (side: 'row' | 'col', key: string) =>
      data.cells.reduce((total, c) => (c[side] === key ? total + c.count : total), 0);
    return {
      left: data.rows.map((r, i) => ({
        id: r.key,
        label: r.label,
        color: vizItemColor(leftDimension, r, i),
        total: sum('row', r.key),
      })),
      right: data.cols.map((c, i) => ({
        id: c.key,
        label: c.label,
        color: rightDimension === 'type' ? vizItemColor('type', c, i) : '#64748b',
        total: sum('col', c.key),
      })),
      links: data.cells.map((c) => ({ source: c.row, target: c.col, value: c.count })),
    };
  }, [data, leftDimension, rightDimension]);

  const nodeCount = Math.max(model.left.length, model.right.length);

  return (
    <div className='flex flex-col gap-1' style={{ height: Math.max(340, nodeCount * 34) }}>
      <div className='flex justify-between text-xs text-c4'>
        <span>{VIZ_DIMENSION_LABELS[leftDimension].plural}</span>
        <span>{VIZ_DIMENSION_LABELS[rightDimension].plural}</span>
      </div>
      <div className='min-h-0 flex-1'>
        <SankeyChart
          left={model.left}
          right={model.right}
          links={model.links}
          ariaLabel={`Sankey ${VIZ_DIMENSION_LABELS[leftDimension].plural} vers ${VIZ_DIMENSION_LABELS[rightDimension].plural}`}
          marginLeft={leftDimension === 'type' ? 136 : 184}
          marginRight={200}
          maxLabelChars={32}
          labelColor='currentColor'
          fitHeight
        />
      </div>
    </div>
  );
}
