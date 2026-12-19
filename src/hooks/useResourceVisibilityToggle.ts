import { useCallback, useEffect, useRef, useState } from 'react';
import { addToast } from '@/theme/components';
import { clearItemsCache } from '@/services/Items';
import { canToggleResourceVisibility } from '@/config/resourceConfig';
import { fetchResourcesIsPublic, setResourceIsPublic } from '@/services/resourceVisibility';

export type VisibilityListItem = {
  id: string | number;
  type?: string;
  title?: string;
  isPublic?: boolean;
};

/** Bascule o:is_public sur les lignes Mon espace / Administration (ressources parentes uniquement). */
export function useResourceVisibilityToggle<T extends VisibilityListItem>(
  displayedItems: T[],
  applyPatch: (visibility: Record<string, boolean>) => void,
  findItem: (id: string) => T | undefined,
) {
  const [togglingVisibilityIds, setTogglingVisibilityIds] = useState<Set<string>>(() => new Set());
  const requestedVisibilityIdsRef = useRef<Set<string>>(new Set());
  const knownVisibilityRef = useRef<Record<string, boolean>>({});

  const patchResourceVisibility = useCallback(
    (visibility: Record<string, boolean>) => {
      Object.assign(knownVisibilityRef.current, visibility);
      applyPatch(visibility);
    },
    [applyPatch],
  );

  useEffect(() => {
    const missing = displayedItems
      .filter((r) => canToggleResourceVisibility(r.type) && r.isPublic === undefined)
      .map((r) => String(r.id));
    if (missing.length === 0) return;

    const known: Record<string, boolean> = {};
    const toFetch: string[] = [];
    for (const id of missing) {
      if (knownVisibilityRef.current[id] !== undefined) known[id] = knownVisibilityRef.current[id];
      else if (!requestedVisibilityIdsRef.current.has(id)) toFetch.push(id);
    }
    if (Object.keys(known).length > 0) patchResourceVisibility(known);
    if (toFetch.length === 0) return;

    toFetch.forEach((id) => requestedVisibilityIdsRef.current.add(id));
    fetchResourcesIsPublic(toFetch).then((visibility) => {
      if (Object.keys(visibility).length > 0) patchResourceVisibility(visibility);
    });
  }, [displayedItems, patchResourceVisibility]);

  const handleToggleVisibility = useCallback(
    async (id: string) => {
      const item = findItem(id);
      if (!item || !canToggleResourceVisibility(item.type)) return;

      const wasPublic = item.isPublic ?? true;
      const nextIsPublic = !wasPublic;

      setTogglingVisibilityIds((prev) => new Set(prev).add(id));
      patchResourceVisibility({ [id]: nextIsPublic });
      try {
        await setResourceIsPublic(id, nextIsPublic);
        clearItemsCache();
        addToast({
          title: nextIsPublic ? 'Ressource publique' : 'Ressource masquée',
          description: nextIsPublic
            ? `« ${item.title || 'Sans titre'} » est visible sur le site.`
            : `« ${item.title || 'Sans titre'} » n'apparaît plus sur le site.`,
          color: 'success',
        });
      } catch (error) {
        patchResourceVisibility({ [id]: wasPublic });
        addToast({
          title: 'Erreur',
          description: error instanceof Error ? error.message : 'Impossible de changer la visibilité.',
          color: 'danger',
        });
      } finally {
        setTogglingVisibilityIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [findItem, patchResourceVisibility],
  );

  return { handleToggleVisibility, togglingVisibilityIds };
}