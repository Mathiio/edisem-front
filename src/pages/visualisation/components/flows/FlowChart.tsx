import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import * as d3 from 'd3';

import { useElementSize } from '../../hooks/useElementSize';

export type FlowMode = 'volume' | 'share';

export interface FlowLayer {
  key: string;
  label: string;
  color: string;
  total: number;
}

export interface FlowRow {
  year: number;
  counts: Record<string, number>;
  /** Dénominateur du mode « part » : récits du même type (ou de l'année) */
  totals: Record<string, number>;
}

export interface FlowSeries {
  layers: FlowLayer[];
  rows: FlowRow[];
}

export interface FlowHoverState {
  year: number;
  x: number;
}

function shareOf(row: FlowRow, key: string): number {
  const total = row.totals[key] ?? 0;
  return total > 0 ? ((row.counts[key] ?? 0) / total) * 100 : 0;
}

export function FlowChart({
  data,
  mode,
  highlightKey,
  selectedYear,
  onHover,
  onSelectYear,
}: {
  data: FlowSeries;
  mode: FlowMode;
  highlightKey: string | null;
  selectedYear: number | null;
  onHover: Dispatch<SetStateAction<FlowHoverState | null>>;
  onSelectYear: Dispatch<SetStateAction<number | null>>;
}) {
  const { ref: containerRef, size } = useElementSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    const { width, height } = size;
    if (!svgEl || width === 0 || height === 0 || data.rows.length < 2) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const margin = { top: 24, right: 28, bottom: 36, left: mode === 'share' ? 48 : 28 };
    const innerW = Math.max(0, width - margin.left - margin.right);
    const innerH = Math.max(0, height - margin.top - margin.bottom);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const years = data.rows.map((r) => r.year);
    const x = d3
      .scaleLinear()
      .domain([years[0], years[years.length - 1]])
      .range([0, innerW]);
    const keys = data.layers.map((l) => l.key);
    const colorOf = new Map(data.layers.map((l) => [l.key, l.color]));
    const opacityOf = (key: string, base: number) => (highlightKey && highlightKey !== key ? 0.12 : base);

    if (mode === 'volume') {
      const series = d3
        .stack<FlowRow>()
        .keys(keys)
        .value((row, key) => row.counts[key] ?? 0)
        .offset(d3.stackOffsetWiggle)
        .order(d3.stackOrderInsideOut)(data.rows);

      const yMin = d3.min(series, (s) => d3.min(s, (d) => d[0])) ?? 0;
      const yMax = d3.max(series, (s) => d3.max(s, (d) => d[1])) ?? 0;
      const y = d3
        .scaleLinear()
        .domain(yMax - yMin > 0 ? [yMin, yMax] : [-1, 1])
        .range([innerH, 0]);

      const area = d3
        .area<d3.SeriesPoint<FlowRow>>()
        .x((d) => x(d.data.year))
        .y0((d) => y(d[0]))
        .y1((d) => y(d[1]))
        .curve(d3.curveMonotoneX);

      g.selectAll('path.flow-layer')
        .data(series)
        .join('path')
        .attr('class', 'flow-layer')
        .attr('d', area)
        .attr('fill', (s) => colorOf.get(s.key) ?? '#888')
        .attr('fill-opacity', (s) => opacityOf(s.key, 0.85))
        .attr('stroke', (s) => colorOf.get(s.key) ?? '#888')
        .attr('stroke-opacity', (s) => opacityOf(s.key, 1))
        .attr('stroke-width', 0.75);
    } else {
      const maxShare = d3.max(data.rows, (r) => d3.max(keys, (k) => shareOf(r, k))) ?? 0;
      const y = d3
        .scaleLinear()
        .domain([0, Math.max(10, Math.ceil(maxShare / 10) * 10)])
        .range([innerH, 0]);

      const yAxis = g
        .append('g')
        .attr('class', 'text-c4')
        .call(
          d3
            .axisLeft(y)
            .ticks(4)
            .tickFormat((d) => `${d}%`)
            .tickSize(-innerW),
        );
      yAxis.select('.domain').remove();
      yAxis.selectAll('.tick line').attr('stroke-opacity', 0.12);
      yAxis.selectAll('text').attr('font-size', 11);

      for (const key of keys) {
        const color = colorOf.get(key) ?? '#888';
        const line = d3
          .line<FlowRow>()
          .x((r) => x(r.year))
          .y((r) => y(shareOf(r, key)))
          .curve(d3.curveMonotoneX);

        g.append('path')
          .datum(data.rows)
          .attr('d', line)
          .attr('fill', 'none')
          .attr('stroke', color)
          .attr('stroke-width', highlightKey === key ? 3 : 2)
          .attr('stroke-opacity', opacityOf(key, 0.95));

        g.selectAll(null)
          .data(data.rows.filter((r) => (r.counts[key] ?? 0) > 0))
          .join('circle')
          .attr('cx', (r) => x(r.year))
          .attr('cy', (r) => y(shareOf(r, key)))
          .attr('r', 3.5)
          .attr('fill', color)
          .attr('fill-opacity', opacityOf(key, 1));
      }
    }

    const step = Math.ceil(years.length / 12);
    const tickYears = years.filter((_, i) => i % step === 0);
    const xAxis = g
      .append('g')
      .attr('class', 'text-c4')
      .attr('transform', `translate(0,${innerH})`)
      .call(
        d3
          .axisBottom(x)
          .tickValues(tickYears)
          .tickFormat((d) => String(d))
          .tickSizeOuter(0),
      );
    xAxis.select('.domain').attr('stroke-opacity', 0.3);
    xAxis.selectAll('.tick line').attr('stroke-opacity', 0.3);
    xAxis.selectAll('text').attr('font-size', 11);

    if (selectedYear != null && selectedYear >= years[0] && selectedYear <= years[years.length - 1]) {
      g.append('line')
        .attr('class', 'text-c6')
        .attr('x1', x(selectedYear))
        .attr('x2', x(selectedYear))
        .attr('y1', 0)
        .attr('y2', innerH)
        .attr('stroke', 'currentColor')
        .attr('stroke-width', 1.5)
        .attr('stroke-opacity', 0.7);
    }

    const hoverLine = g
      .append('line')
      .attr('class', 'text-c4')
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', 'currentColor')
      .attr('stroke-dasharray', '3 3')
      .style('opacity', 0);

    const yearAt = (event: MouseEvent) => {
      const [mx] = d3.pointer(event);
      const year = Math.round(x.invert(mx));
      return Math.min(years[years.length - 1], Math.max(years[0], year));
    };

    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mousemove', (event: MouseEvent) => {
        const year = yearAt(event);
        hoverLine.attr('x1', x(year)).attr('x2', x(year)).style('opacity', 1);
        onHover({ year, x: margin.left + x(year) });
      })
      .on('mouseleave', () => {
        hoverLine.style('opacity', 0);
        onHover(null);
      })
      .on('click', (event: MouseEvent) => {
        const year = yearAt(event);
        onSelectYear((prev) => (prev === year ? null : year));
      });
  }, [data, mode, highlightKey, selectedYear, size, onHover, onSelectYear]);

  return (
    <div ref={containerRef} className='absolute inset-0'>
      <svg ref={svgRef} width={size.width} height={size.height} />
    </div>
  );
}

export function FlowTooltip({
  hover,
  data,
  mode,
  containerWidth,
}: {
  hover: FlowHoverState;
  data: FlowSeries;
  mode: FlowMode;
  containerWidth: number;
}) {
  const row = data.rows.find((r) => r.year === hover.year);
  if (!row) return null;
  const entries = data.layers
    .map((layer) => ({ layer, count: row.counts[layer.key] ?? 0, total: row.totals[layer.key] ?? 0 }))
    .filter((e) => e.count > 0)
    .sort((a, b) => b.count - a.count);

  const tooltipWidth = 224; // w-56
  const gap = 12;
  const pad = 8;

  // Suit la ligne de lecture : d’abord à droite du curseur, bascule à gauche si débord à droite.
  let transform = `translateX(${gap}px)`;
  if (hover.x + gap + tooltipWidth > containerWidth - pad) {
    transform = `translateX(calc(-100% - ${gap}px))`;
  }

  // Si la variante « à gauche » sort du cadre (bord gauche du graphique), rester collé à la ligne à droite.
  const overflowsLeft =
    transform.includes('-100%') && hover.x - tooltipWidth - gap < pad;
  if (overflowsLeft) {
    transform = `translateX(${gap}px)`;
  }

  return (
    <div
      className='pointer-events-none absolute top-3 z-30 w-56 rounded-xl border-2 border-c3 bg-c2/95 backdrop-blur-sm px-3 py-2.5 shadow-sm'
      style={{ left: hover.x, transform }}>
      <p className='text-sm font-medium text-c6 mb-1.5'>{hover.year}</p>
      {entries.length === 0 ? (
        <p className='text-xs text-c4'>Aucune occurrence</p>
      ) : (
        <ul className='flex flex-col gap-1'>
          {entries.map(({ layer, count, total }) => (
            <li key={layer.key} className='flex items-center gap-2 text-xs'>
              <span className='w-2 h-2 rounded-full shrink-0' style={{ backgroundColor: layer.color }} />
              <span className='flex-1 min-w-0 truncate text-c5'>{layer.label}</span>
              <span className='text-c6 tabular-nums'>
                {mode === 'share' ? `${Math.round((count / total) * 100)}%` : count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
