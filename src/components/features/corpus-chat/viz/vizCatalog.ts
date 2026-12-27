import { BarChart3, GitBranch, Grid3X3, Network, TrendingUp, type LucideIcon } from 'lucide-react';

import { TYPE_CONFIG } from '@/pages/visualisation/recitTypeConfig';
import type { RecitType } from '@/pages/visualisation/hooks/useRecitsData';
import type { VizDimension, VizItem, VizType } from '@/services/CorpusChat';

export interface VizCatalogEntry {
  type: VizType;
  label: string;
  icon: LucideIcon;
  description: string;
  example: string;
}

/** Visualisations proposées dans le chat ; doit rester aligné avec CorpusVizBuilder::TYPES (PHP). */
export const VIZ_CATALOG: VizCatalogEntry[] = [
  {
    type: 'bars',
    label: 'Barres',
    icon: BarChart3,
    description: 'Répartition des récits selon une dimension',
    example: 'Quels risques sont les plus cités ?',
  },
  {
    type: 'timeline',
    label: 'Évolution',
    icon: TrendingUp,
    description: 'Nombre de récits datés, année par année',
    example: "Comment les figures de l'IA évoluent-elles dans le temps ?",
  },
  {
    type: 'matrix',
    label: 'Matrice',
    icon: Grid3X3,
    description: 'Croisement de deux dimensions',
    example: 'Quelles promesses vont avec quels risques ?',
  },
  {
    type: 'sankey',
    label: 'Sankey',
    icon: GitBranch,
    description: 'Flux entre deux dimensions',
    example: 'Quels enjeux portent les différents types de récits ?',
  },
  {
    type: 'bipartite',
    label: 'Réseau',
    icon: Network,
    description: "Récits reliés aux valeurs qu'ils partagent",
    example: "Quels récits artistiques partagent les mêmes figures de l'IA ?",
  },
];

export const VIZ_BY_TYPE = Object.fromEntries(VIZ_CATALOG.map((v) => [v.type, v])) as Record<
  VizType,
  VizCatalogEntry
>;

export const VIZ_DIMENSION_LABELS: Record<VizDimension, { singular: string; plural: string }> = {
  type: { singular: 'Type de récit', plural: 'Types de récits' },
  figures: { singular: 'Figure', plural: "Figures de l'IA" },
  enjeux: { singular: 'Enjeu', plural: 'Enjeux' },
  cadrages: { singular: 'Cadrage', plural: 'Cadrages' },
  promesses: { singular: 'Promesse', plural: 'Promesses' },
  risques: { singular: 'Risque', plural: 'Risques' },
  affects: { singular: 'Affect', plural: 'Affects' },
  keywords: { singular: 'Mot-clé', plural: 'Mots-clés' },
};

const VALUE_PALETTE = ['#AFC8FF', '#FFB6C1', '#C8E6C9', '#FFF1B8', '#A9E2DA', '#D7B8FF', '#FFD6A5', '#B8E0FF'];

/** Couleur d'une valeur : celle du type de récit, sinon une couleur de la palette du volet Datavisualisation. */
export function vizItemColor(dimension: VizDimension, item: VizItem, index: number): string {
  if (dimension === 'type') return TYPE_CONFIG[item.key as RecitType]?.color ?? '#94a3b8';
  return VALUE_PALETTE[index % VALUE_PALETTE.length];
}
