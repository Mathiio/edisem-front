import { useMemo, useState, useRef, useCallback } from 'react';

export interface CrossMatrixCell {
  row: string;
  col: string;
  count: number;
}

interface CrossMatrixPanelProps {
  rows: string[];
  cols: string[];
  cells: CrossMatrixCell[];
  max: number;
  /** Nom d'une ligne / d'une colonne, au singulier */
  rowLabel: string;
  colLabel: string;
  /** Titre du détail d'une cellule */
  detailLabel?: string;
  /** Liste des paires les plus fréquentes au-dessus de la matrice */
  showTopPairs?: boolean;
}

const HOVER_CLEAR_MS = 100;

function cellStyle(count: number, max: number, lit: boolean): React.CSSProperties {
  if (!lit) return { backgroundColor: 'rgba(30, 41, 59, 0.5)', opacity: 0.45 };
  if (count === 0) return { backgroundColor: 'rgba(51, 65, 85, 0.45)' };
  const t = count / max;
  return { backgroundColor: `rgba(168, 85, 247, ${0.28 + t * 0.72})` };
}

/** Matrice de croisement : décomptes par paire, survol et épinglage d'une cellule. */
export function CrossMatrixPanel({
  rows,
  cols,
  cells,
  max,
  rowLabel,
  colLabel,
  detailLabel = 'Croisement',
  showTopPairs = true,
}: CrossMatrixPanelProps) {
  const [hoverRow, setHoverRow] = useState<string | null>(null);
  const [hoverCol, setHoverCol] = useState<string | null>(null);
  const [pinned, setPinned] = useState<CrossMatrixCell | null>(null);
  const clearRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const topPairs = useMemo(() => cells.filter((c) => c.count > 0).slice(0, 12), [cells]);

  const countAt = (p: string, r: string) =>
    cells.find((c) => c.row === p && c.col === r)?.count ?? 0;

  const cancelClear = useCallback(() => {
    if (clearRef.current) {
      clearTimeout(clearRef.current);
      clearRef.current = null;
    }
  }, []);

  const scheduleClear = useCallback(() => {
    if (pinned) return;
    cancelClear();
    clearRef.current = setTimeout(() => {
      setHoverRow(null);
      setHoverCol(null);
      clearRef.current = null;
    }, HOVER_CLEAR_MS);
  }, [pinned, cancelClear]);

  const setHover = useCallback(
    (p: string | null, r: string | null) => {
      cancelClear();
      setHoverRow(p);
      setHoverCol(r);
    },
    [cancelClear],
  );

  const pinCell = useCallback(
    (c: CrossMatrixCell) => {
      cancelClear();
      setPinned((prev) =>
        prev?.row === c.row && prev?.col === c.col ? null : c,
      );
      setHoverRow(c.row);
      setHoverCol(c.col);
    },
    [cancelClear],
  );

  const activeRow = pinned?.row ?? hoverRow;
  const activeCol = pinned?.col ?? hoverCol;
  const activeCount =
    activeRow && activeCol ? countAt(activeRow, activeCol) : pinned?.count ?? null;

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2 overflow-hidden'>
      <p className='text-sm text-c5 shrink-0'>
        Matrice {rowLabel.toLowerCase()} × {colLabel.toLowerCase()} · survol ou clic pour le détail (panneau fixe en bas)
      </p>

      {showTopPairs && (
        <div className='shrink-0 max-h-28 overflow-y-auto rounded-lg border border-c3/80 divide-y divide-c3/50'>
          {topPairs.map((c) => (
            <button
              key={`${c.row}-${c.col}`}
              type='button'
              onClick={() => pinCell(c)}
              onMouseEnter={() => setHover(c.row, c.col)}
              onMouseLeave={scheduleClear}
              className={`cursor-pointer w-full px-3 py-1.5 text-left text-xs hover:bg-c3/40 ${
                pinned?.row === c.row && pinned?.col === c.col ? 'bg-c3/50' : ''
              }`}>
              <span className='text-c6 line-clamp-1'>{c.row}</span>
              <span className='text-c4 mx-1'>×</span>
              <span className='text-c5 line-clamp-1'>{c.col}</span>
              <span className='float-right tabular-nums font-semibold text-datavisBlue'>{c.count}</span>
            </button>
          ))}
        </div>
      )}

      <div
        className='overflow-auto min-h-0 flex-1 rounded-xl border border-c3'
        onMouseEnter={cancelClear}
        onMouseLeave={() => {
          if (!pinned) {
            setHoverRow(null);
            setHoverCol(null);
          }
        }}>
        <table className='border-collapse text-sm min-w-max'>
          <thead>
            <tr>
              <th className='sticky left-0 top-0 z-[3] bg-c2 p-2 border-b border-r border-c3 min-w-[200px] max-w-[280px] text-left text-xs text-c5'>
                {rowLabel} ↓ / {colLabel} →
              </th>
              {cols.map((r) => {
                const colLit = !activeCol || activeCol === r;
                return (
                  <th
                    key={r}
                    onMouseEnter={() => setHover(hoverRow, r)}
                    onMouseLeave={scheduleClear}
                    className={`sticky top-0 z-[2] border-b border-c3 p-2 text-left font-normal min-w-[100px] max-w-[140px] align-bottom cursor-default ${
                      colLit ? 'bg-c2 text-c6' : 'bg-c2/60 text-c4/50'
                    } ${activeCol === r ? 'ring-1 ring-inset ring-action/40' : ''}`}>
                    <span className='text-[11px] leading-snug line-clamp-4' title={r}>
                      {r}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const rowLit = !activeRow || activeRow === p;
              return (
                <tr key={p}>
                  <th
                    onMouseEnter={() => setHover(p, hoverCol)}
                    onMouseLeave={scheduleClear}
                    className={`sticky left-0 z-[1] border-b border-r border-c3 p-2 text-left font-medium min-w-[200px] max-w-[280px] cursor-default ${
                      rowLit ? 'bg-c1 text-c6' : 'bg-c1/50 text-c4/50'
                    } ${activeRow === p ? 'ring-1 ring-inset ring-action/40' : ''}`}>
                    <span className='text-xs leading-snug line-clamp-3' title={p}>
                      {p}
                    </span>
                  </th>
                  {cols.map((r) => {
                    const count = countAt(p, r);
                    const cellLit =
                      rowLit && (!activeCol || activeCol === r) && (!activeRow || activeRow === p);
                    const isCross = activeRow === p && activeCol === r;
                    return (
                      <td
                        key={r}
                        onMouseEnter={() => setHover(p, r)}
                        onMouseLeave={scheduleClear}
                        onClick={() => pinCell({ row: p, col: r, count })}
                        className={`border-b border-c3/50 p-0 text-center tabular-nums cursor-pointer min-w-[2.5rem] ${
                          isCross ? 'ring-2 ring-action/60 ring-inset' : ''
                        }`}
                        style={cellStyle(count, max, cellLit)}
                        title={`${p} × ${r} : ${count} récit(s)`}>
                        <span
                          className={`inline-block py-2.5 px-1 text-sm ${
                            count > 0 && cellLit ? 'font-semibold text-white' : 'text-c4'
                          }`}>
                          {count > 0 ? count : '·'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className='shrink-0 h-[5.25rem] overflow-hidden rounded-xl border border-c3 bg-c2/90 px-4 py-2.5'>
        {activeRow && activeCol ? (
          <>
            <p className='text-[10px] uppercase tracking-wide text-c4'>{detailLabel}</p>
            <p className='text-sm text-c6 font-medium leading-snug line-clamp-1 mt-0.5'>{activeRow}</p>
            <p className='text-sm text-c6 font-medium leading-snug line-clamp-1'>{activeCol}</p>
            <p className='text-datavisBlue tabular-nums text-sm mt-1'>
              <strong>{activeCount ?? 0}</strong> récit(s)
              {pinned ? (
                <button
                  type='button'
                  className='cursor-pointer ms-3 text-xs text-action'
                  onClick={() => {
                    setPinned(null);
                    setHoverRow(null);
                    setHoverCol(null);
                  }}>
                  Désépingler
                </button>
              ) : (
                <span className='text-c4 text-xs ms-2'>· clic cellule pour épingler</span>
              )}
            </p>
          </>
        ) : activeRow || activeCol ? (
          <p className='text-sm text-c5 leading-snug line-clamp-3'>
            {activeRow ? (
              <>
                <span className='text-c4'>{rowLabel} · </span>
                {activeRow}
              </>
            ) : null}
            {activeCol ? (
              <>
                <span className='text-c4'>{activeRow ? ' — ' : `${colLabel} · `}</span>
                {activeCol}
              </>
            ) : null}
            <span className='block text-xs text-c4 mt-1'>Croisez avec une ligne ou colonne pour la paire complète.</span>
          </p>
        ) : (
          <p className='text-xs text-c4 leading-relaxed'>
            Survolez la matrice{showTopPairs ? ' ou une paire dans la liste' : ''}. Le détail s&apos;affiche ici sans déplacer le
            tableau.
          </p>
        )}
      </div>
    </div>
  );
}
