import { useMemo } from 'react';

import type { RecitNode, RecitType } from '../../hooks/useRecitsData';
import { SankeyChart } from '../../components/SankeyChart';
import { buildTypeEnjeuxSankey } from '../../utils/guideInsightsData';

interface TypeEnjeuxSankeyProps {
  nodes: RecitNode[];
  activeTypes: Set<RecitType>;
  topEnjeux: number;
}

export function TypeEnjeuxSankey({ nodes, activeTypes, topEnjeux }: TypeEnjeuxSankeyProps) {
  const model = useMemo(
    () => buildTypeEnjeuxSankey(nodes, activeTypes, topEnjeux),
    [nodes, activeTypes, topEnjeux],
  );
  const enjeuxNodes = useMemo(() => model.enjeux.map((e) => ({ ...e, color: '#64748b' })), [model]);

  if (model.enjeux.length === 0) {
    return (
      <p className='text-sm text-c4 p-4'>
        Aucun enjeu Imaginaire sur les récits filtrés — le Sankey nécessite des annotations storyline:hasTheme.
      </p>
    );
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <SankeyChart
        left={model.types}
        right={enjeuxNodes}
        links={model.links}
        ariaLabel='Sankey type de récit vers enjeux'
      />
      <p className='text-xs text-c4 shrink-0 px-1'>
        {model.links.length} flux · épaisseur = nombre de récits · top {topEnjeux} enjeux
      </p>
    </div>
  );
}
