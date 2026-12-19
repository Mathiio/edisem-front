import { omekaApiUrl, OMEKA_API_BASE } from '@/utils/omekaApi';

/**
 * Lit o:is_public d'un item Omeka S.
 * Retourne null si l'item est introuvable ou si la requête échoue.
 */
export async function fetchResourceIsPublic(id: string | number): Promise<boolean | null> {
  try {
    const response = await fetch(omekaApiUrl(`${OMEKA_API_BASE}items/${id}`));
    if (!response.ok) return null;
    const item = await response.json();
    return typeof item?.['o:is_public'] === 'boolean' ? item['o:is_public'] : null;
  } catch {
    return null;
  }
}

/** Lit o:is_public pour plusieurs items en une requête. Les ids introuvables sont absents du résultat. */
export async function fetchResourcesIsPublic(ids: Array<string | number>): Promise<Record<string, boolean>> {
  if (ids.length === 0) return {};
  const query = ids.map((id) => `id[]=${encodeURIComponent(String(id))}`).join('&');
  try {
    const response = await fetch(omekaApiUrl(`${OMEKA_API_BASE}items?${query}&per_page=${ids.length}`));
    if (!response.ok) return {};
    const items = await response.json();
    if (!Array.isArray(items)) return {};
    const result: Record<string, boolean> = {};
    for (const item of items) {
      if (typeof item?.['o:is_public'] === 'boolean') result[String(item['o:id'])] = item['o:is_public'];
    }
    return result;
  } catch {
    return {};
  }
}

/** Change o:is_public d'un item (GET puis PUT de l'item complet, comme les sauvegardes du mode édition). */
export async function setResourceIsPublic(id: string | number, isPublic: boolean): Promise<void> {
  const url = omekaApiUrl(`${OMEKA_API_BASE}items/${id}`);
  const getResponse = await fetch(url);
  if (!getResponse.ok) throw new Error(`Item #${id} introuvable (${getResponse.status})`);
  const item = await getResponse.json();

  const putResponse = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...item, 'o:is_public': isPublic }),
  });
  if (!putResponse.ok) {
    const err = await putResponse.json().catch(() => ({}));
    throw new Error((err as any)?.errors?.[0]?.message || `Erreur mise à jour de la visibilité #${id}`);
  }
}
