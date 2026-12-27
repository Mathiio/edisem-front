import type { ChatViz } from '@/services/CorpusChat';

import { BarsViz } from './BarsViz';
import { BipartiteViz } from './BipartiteViz';
import { MatrixViz, SankeyViz } from './CrossedViz';
import { TimelineViz } from './TimelineViz';

/** Graphique correspondant au type ; chargé à la demande par ChatVizCard (d3). */
export default function ChatVizChart({ viz }: { viz: ChatViz }) {
  const { dimensions } = viz.spec;

  switch (viz.type) {
    case 'bars':
      return <BarsViz dimension={dimensions[0]} items={viz.data.items} recitCount={viz.meta.recitCount} />;
    case 'timeline':
      return <TimelineViz dimension={dimensions[0]} data={viz.data} />;
    case 'matrix':
      return <MatrixViz dimensions={dimensions} data={viz.data} />;
    case 'sankey':
      return <SankeyViz dimensions={dimensions} data={viz.data} />;
    case 'bipartite':
      return <BipartiteViz dimension={dimensions[0]} data={viz.data} />;
    default:
      return null;
  }
}
