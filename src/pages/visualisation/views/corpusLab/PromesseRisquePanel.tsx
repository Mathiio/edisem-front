import { useMemo } from 'react';

import { CrossMatrixPanel } from '../../components/CrossMatrixPanel';
import type { PromesseRisqueCell } from '../../utils/corpusLabData';

interface PromesseRisquePanelProps {
  promesses: string[];
  risques: string[];
  cells: PromesseRisqueCell[];
  max: number;
}

export function PromesseRisquePanel({ promesses, risques, cells, max }: PromesseRisquePanelProps) {
  const matrixCells = useMemo(
    () => cells.map((c) => ({ row: c.promesse, col: c.risque, count: c.count })),
    [cells],
  );

  return (
    <CrossMatrixPanel
      rows={promesses}
      cols={risques}
      cells={matrixCells}
      max={max}
      rowLabel='Promesse'
      colLabel='Risque'
      detailLabel='Tension'
    />
  );
}
