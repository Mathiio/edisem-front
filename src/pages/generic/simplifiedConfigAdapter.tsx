/**
 * Adaptateur unifié pour convertir SimplifiedDetailConfig en GenericDetailPageConfig
 *
 * Ce fichier fournit:
 * - Une fonction de conversion unique `convertToGenericConfig`
 * - Un composant wrapper `SimpleDetailPage` prêt à l'emploi
 *
 * FONCTIONNALITÉS D'ÉDITION :
 * ✅ Sauvegarde complète vers l'API Omeka S (handleSave)
 * ✅ Gestion des ressources liées (loadResourceInfo, loadResourcesByTemplate)
 * ✅ Upload et suppression de médias (uploadMedia, deleteMedia)
 * ✅ Support pour le format de données de GenericDetailPage
 * ✅ Mapping automatique des propriétés simples vers Omeka S
 * ✅ Validation et gestion des erreurs
 */

import React, { useState } from 'react';
import { AddIcon } from '@/components/ui/icons';
import { AlertModal } from '@/components/ui/AlertModal';
import { modalCloseButtonClasses, ModalCloseIcon } from '@/theme/components/modal';
import { getTemplatePropertiesMap } from '@/services/Items';
import { OMEKA_PROPERTY_IDS } from '@/config/resourceConfig';
import { OMEKA_API_BASE as API_BASE, omekaApiUrl, omekaAuthErrorMessage } from '@/utils/omekaApi';
import { GenericDetailPageConfig, FetchResult, ViewOption, ProgressiveDataFetcher, ProgressCallback, FormFieldConfig, FormFieldType } from './config';
import { isRecitPdfResourceType } from '@/lib/recitPdfExport';
import { SimplifiedDetailConfig, SimplifiedViewConfig, InternalFieldConfig, FieldType, extractFieldsFromConfig } from './simplifiedConfig';
import { SimpleOverviewCard, SimpleDetailsCard, SimpleOverviewSkeleton, SimpleDetailsSkeleton, VocabGroupRenderer } from './SimpleComponents';
import { ItemsList, SimpleTextBlock } from './components';
import { Bibliographies } from '@/components/features/resource-links/BibliographyCards';
import { Mediagraphies } from '@/components/features/resource-links/MediagraphyCards';
import { Citations } from '@/components/features/resource-links/CitationsCards';
import { Microresumes } from '@/components/features/resource-links/MicroresumesCards';
import { getItemPage, invalidateItemPageCache, reorderItemMedia } from '@/services/itemPage';
import { buildInlineChildViewsFromConfig, persistInlineChildViews } from '@/lib/inlineChildViews';
import { shouldOpenInLinkedResourcePopup } from '@/config/linkedResourcePopupConfig';
import { createItemPageDataFetcher, createProgressiveItemPageDataFetcher } from './itemPageFastFetcher';
import { ReferenceAddButtons } from '@/components/features/forms/edit/AddResourceCard';
import { outlineButtonClass } from '@/theme/components/button';
import { dropdownTriggerButtonClass } from '@/theme/components/dropdown';
import { formatEditAddButtonLabel } from '@/lib/editModeLabels';
import type { MediaGalleryOrderEntry, MediaGallerySavePayload } from '@/lib/mediaGallery';
import { mediaUrlKey } from '@/lib/mediaGallery';
import { GenericDetailPage } from './GenericDetailPage';
import AutoResizingField, { getAutoResizeTextareaProps } from '@/components/ui/form/AutoResizingTextarea';
import { ResourcePicker } from '@/components/features/forms/modals/ResourcePicker';

// ========================================
// Helpers pour timecodes
// ========================================

const formatTimecode = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

const parseTimecode = (str: string): number => {
  const parts = str.split(':').map(Number).filter((n) => !isNaN(n));
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
};

const inlineChildCardClass = 'relative flex flex-col gap-2 p-3 bg-c1 rounded-lg border-2 border-c3';
const inlineFieldClass =
  'w-full bg-c2 border-2 border-c3 rounded-lg px-3 py-2 text-c6 text-sm resize-none focus:outline-none focus:border-c3';
const inlineTimeFieldClass =
  'bg-c2 border-2 border-c3 rounded-lg px-3 py-2 text-c6 text-sm w-28 focus:outline-none focus:border-c3';
/** Même rendu que `ItemsList` (bibliographies) et chips mots-clés (`selectedResourceRemoveButtonClass`). */
const inlineRemoveButtonClass = [modalCloseButtonClasses, 'inline-flex items-center justify-center shrink-0 p-1 text-sm'].join(' ');
const inlineToolChipClass =
  'flex items-center gap-2 pl-2 pr-1 h-10 border-2 border-c3 bg-c2 text-c6 rounded-lg text-sm shrink-0 max-w-full';
const MICRORESUME_OUTIL_TEMPLATE_IDS = [114, 129];

const InlineChildRemoveConfirmModal: React.FC<{
  isOpen: boolean;
  resourceLabel: string;
  preview?: string;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ isOpen, resourceLabel, preview, onClose, onConfirm }) => (
  <AlertModal
    isOpen={isOpen}
    onClose={onClose}
    title={`Retirer ce ${resourceLabel} ?`}
    type='danger'
    confirmLabel='Retirer'
    onConfirm={onConfirm}
    description={
      <>
        {preview ? (
          <p>
            <span className='text-c6 font-medium line-clamp-2'>&quot;{preview}&quot;</span>
          </p>
        ) : null}
        <p className={preview ? 'mt-2.5' : undefined}>
          Il sera retiré de cette conférence. Après sauvegarde, il sera supprimé définitivement dans Omeka S.
        </p>
        <p className='text-c4 text-sm mt-2.5'>Cette action est irréversible.</p>
      </>
    }
  />
);

function useConfirmInlineChildRemove(
  items: { id?: number; citation?: string; title?: string }[],
  remove: (i: number) => void,
  resourceLabel: string,
) {
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);

  const requestRemove = (i: number) => {
    if (items[i]?.id) setPendingIndex(i);
    else remove(i);
  };

  const preview =
    pendingIndex != null
      ? resourceLabel === 'citation'
        ? (items[pendingIndex]?.citation || '').trim().slice(0, 120)
        : (items[pendingIndex]?.title || items[pendingIndex]?.citation || '').trim().slice(0, 120)
      : '';

  const modal = (
    <InlineChildRemoveConfirmModal
      isOpen={pendingIndex !== null}
      resourceLabel={resourceLabel}
      preview={preview || undefined}
      onClose={() => setPendingIndex(null)}
      onConfirm={() => {
        if (pendingIndex !== null) {
          remove(pendingIndex);
          setPendingIndex(null);
        }
      }}
    />
  );

  return { requestRemove, modal };
}

const mapReferenceToToolItem = (
  ref: any,
  updatedResources?: Record<string, { title?: string; thumbnail?: string }>,
) => {
  const refId = String(ref.id || ref['o:id'] || ref['value_resource_id']);
  return {
    id: refId,
    title:
      updatedResources?.[refId]?.title ||
      getLinkedResourceTitle(ref) ||
      ref.title ||
      ref['o:title'] ||
      'Ressource',
    thumbnail: updatedResources?.[refId]?.thumbnail || ref.thumbnail || ref.thumbnailUrl,
    url: ref.url || '#',
    ownerId: getResourceOwnerId(ref),
  };
};

const getReferenceResourceId = (ref: any): number | undefined => {
  const raw = ref?.value_resource_id ?? ref?.id ?? ref?.['o:id'];
  if (raw === undefined || raw === null || raw === '') return undefined;
  const id = Number(raw);
  return Number.isFinite(id) ? id : undefined;
};

const isReferenceEnriched = (ref: any): boolean =>
  !!(
    ref?.title ||
    ref?.['o:title'] ||
    ref?.class ||
    ref?.template ||
    ref?.resource_template_id ||
    ref?.mediagraphyType ||
    ref?.type === 'mediagraphie' ||
    ref?.type === 'bibliographie'
  );

const resolveReferenceFromCache = (ref: any, resourceCache?: Record<number, any>): any | null => {
  if (!ref) return null;
  if (isReferenceEnriched(ref)) return ref;

  const id = getReferenceResourceId(ref);
  if (id === undefined) return ref;

  const cached = resourceCache?.[id];
  if (cached) return cached;

  // Fallback : métadonnées embarquées dans la propriété parente (si hors cache / limite atteinte)
  const displayTitle = ref.display_title;
  const thumbnail =
    pickOmekaDisplayThumbnail(ref['thumbnail_display_urls']) ||
    resolveOmekaThumbnail(ref.thumbnail_url);
  if (displayTitle || thumbnail) {
    return {
      id,
      title: displayTitle || getResourceFallbackTitle(id),
      thumbnail,
      thumbnailUrl: thumbnail,
      value_resource_id: id,
    };
  }

  return null;
};

const ReferenceLoadingSkeleton: React.FC<{ count?: number }> = ({ count = 1 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className='w-full h-20 bg-c3 rounded-xl animate-pulse' />
    ))}
  </>
);

// ========================================
// Inline form: Ajouter des citations
// ========================================

const InlineCitationForm: React.FC<{
  items: any[];
  onChange: (items: any[]) => void;
}> = ({ items, onChange }) => {
  const add = () => onChange([...items, { citation: '', startTime: 0, endTime: 0 }]);
  const update = (i: number, field: string, value: any) => {
    const updated = [...items];
    updated[i] = { ...updated[i], [field]: value };
    onChange(updated);
  };
  const remove = (i: number) => onChange(items.filter((_, idx) => idx !== i));
  const { requestRemove, modal } = useConfirmInlineChildRemove(items, remove, 'citation');

  return (
    <div className='flex flex-col gap-2.5'>
      {items.map((item, i) => (
        <div key={item.id ?? `new-citation-${i}`} className={inlineChildCardClass}>
          <button
            type='button'
            onClick={() => requestRemove(i)}
            className={`absolute top-3 right-3 z-10 ${inlineRemoveButtonClass}`}
            title='Supprimer'
            aria-label='Supprimer la citation'>
            <ModalCloseIcon />
          </button>
          <div className='flex gap-2 items-center'>
            <input
              type='text'
              value={formatTimecode(item.startTime || 0)}
              onChange={(e) => update(i, 'startTime', parseTimecode(e.target.value))}
              placeholder='00:00:00'
              className={inlineTimeFieldClass}
            />
            <p className='text-c4'> : </p>
            <input
              type='text'
              value={formatTimecode(item.endTime || 0)}
              onChange={(e) => update(i, 'endTime', parseTimecode(e.target.value))}
              placeholder='00:00:00'
              className={inlineTimeFieldClass}
            />
          </div>
          <AutoResizingField
            value={item.citation ?? ''}
            onChange={(e) => update(i, 'citation', e.target.value)}
            placeholder='Contenu de la citation...'
            isReadOnly={false}
            textareaProps={getAutoResizeTextareaProps({ size: 'sm' })}
          />
        </div>
      ))}
      {modal}
      <button type='button' onClick={add} className={outlineButtonClass}>
        <AddIcon size={14} className='text-c4' />
        {formatEditAddButtonLabel('Citation')}
      </button>
    </div>
  );
};

// ========================================
// Inline form: Ajouter des micro-résumés
// ========================================

const InlineMicroresumeForm: React.FC<{
  items: any[];
  onChange: (items: any[]) => void;
}> = ({ items, onChange }) => {
  const [outilPickerIndex, setOutilPickerIndex] = useState<number | null>(null);

  const add = () => onChange([...items, { title: '', description: '', startTime: 0, endTime: 0, outils: [], outilIds: [] }]);
  const update = (i: number, field: string, value: any) => {
    const updated = [...items];
    updated[i] = { ...updated[i], [field]: value };
    onChange(updated);
  };
  const setOutils = (i: number, outils: { id: number; title: string; thumbnail?: string | null }[]) => {
    const updated = [...items];
    updated[i] = {
      ...updated[i],
      outils,
      outilIds: outils.map((o) => o.id),
    };
    onChange(updated);
  };
  const remove = (i: number) => onChange(items.filter((_, idx) => idx !== i));
  const { requestRemove, modal } = useConfirmInlineChildRemove(items, remove, 'micro-résumé');

  const pickerItem = outilPickerIndex != null ? items[outilPickerIndex] : null;
  const pickerSelectedIds = Array.isArray(pickerItem?.outils) ? pickerItem.outils.map((o: { id: number }) => o.id) : [];

  return (
    <div className='flex flex-col gap-2.5'>
      {items.map((item, i) => (
        <div key={item.id ?? `new-micro-${i}`} className={inlineChildCardClass}>
          <button
            type='button'
            onClick={() => requestRemove(i)}
            className={`absolute top-3 right-3 z-10 ${inlineRemoveButtonClass}`}
            title='Supprimer'
            aria-label='Supprimer le micro-résumé'>
            <ModalCloseIcon />
          </button>
          <div className='flex gap-2 items-center'>
            <input
              type='text'
              value={formatTimecode(item.startTime || 0)}
              onChange={(e) => update(i, 'startTime', parseTimecode(e.target.value))}
              placeholder='00:00:00'
              className={inlineTimeFieldClass}
            />
            <p className='text-c4'> : </p>
            <input
              type='text'
              value={formatTimecode(item.endTime || 0)}
              onChange={(e) => update(i, 'endTime', parseTimecode(e.target.value))}
              placeholder='00:00:00'
              className={inlineTimeFieldClass}
            />
          </div>
          <input
            type='text'
            value={item.title}
            onChange={(e) => update(i, 'title', e.target.value)}
            placeholder='Titre du micro-résumé'
            className={inlineFieldClass}
          />
          <AutoResizingField
            value={item.description ?? ''}
            onChange={(e) => update(i, 'description', e.target.value)}
            placeholder='Description...'
            isReadOnly={false}
            textareaProps={getAutoResizeTextareaProps({ size: 'sm' })}
          />
          <div className='flex flex-wrap gap-2 items-center'>
            {(Array.isArray(item.outils) ? item.outils : []).map((outil: { id: number; title: string; thumbnail?: string | null }) => (
              <div key={outil.id} className={inlineToolChipClass}>
                {outil.thumbnail ? (
                  <img src={outil.thumbnail} alt='' className='w-6 h-6 rounded-md object-cover shrink-0' />
                ) : null}
                <span className='truncate max-w-[12rem]'>{outil.title || `Outil #${outil.id}`}</span>
                <button
                  type='button'
                  onClick={() => setOutils(i, [])}
                  className={inlineRemoveButtonClass}
                  aria-label="Retirer l'outil">
                  <ModalCloseIcon />
                </button>
              </div>
            ))}
            {!(Array.isArray(item.outils) && item.outils.length > 0) && (
              <button
                type='button'
                onClick={() => setOutilPickerIndex(i)}
                className={`${dropdownTriggerButtonClass} shrink-0`}>
                <AddIcon size={14} className='text-c4 shrink-0' />
                {formatEditAddButtonLabel('Outil')}
              </button>
            )}
          </div>
        </div>
      ))}
      {modal}
      <ResourcePicker
        isOpen={outilPickerIndex !== null}
        onClose={() => setOutilPickerIndex(null)}
        title="Lier un outil"
        resourceTemplateIds={MICRORESUME_OUTIL_TEMPLATE_IDS}
        multiSelect={false}
        selectedIds={pickerSelectedIds}
        onSelect={(resources) => {
          if (outilPickerIndex == null) return;
          const r = resources[0];
          if (!r) {
            setOutilPickerIndex(null);
            return;
          }
          const id = Number(r['o:id'] ?? r.id);
          const thumbnail =
            r.thumbnail_display_urls?.square ||
            r.thumbnailUrl ||
            r.thumbnail ||
            r.picture ||
            null;
          setOutils(outilPickerIndex, [
            {
              id,
              title: getLinkedResourceTitle(r),
              thumbnail,
            },
          ]);
          setOutilPickerIndex(null);
        }}
      />
      <button type='button' onClick={add} className={outlineButtonClass}>
        <AddIcon size={14} className='text-c4' />
        {formatEditAddButtonLabel('Micro-résumé')}
      </button>
    </div>
  );
};
import { getResourceConfigByTemplateId, isFormOnlyResourceType, resolveResourceTypeFromOmekaItem } from '@/config/resourceConfig';
import { buildCachedResourceUrl, extractExternalUrlFromOmekaItem, getResourceThumbnail, getYouTubeThumbnail, isOverviewMediaUrl, pickOmekaDisplayThumbnail, pickOmekaMediaThumbnail, readOmekaPersonFirstName, readOmekaPersonLastName, resolveOmekaThumbnail } from '@/lib/resourceUtils';
import { isValidYouTubeUrl } from '@/lib/utils';
import { enrichItemWithResourceOwner } from '@/lib/resourceOwner';
import {
  inferViewCreateOnly,
  getLinkedResourceId,
  getLinkedResourceTitle,
  getResourceFallbackTitle,
  getResourceOwnerId,
  resolveViewTemplateId,
} from '@/lib/resourceEditHelpers';

// ========================================
// Helpers pour extraire les valeurs Omeka S
// ========================================

/**
 * Extrait une valeur simple d'une propriété Omeka S
 */
export const getOmekaValue = (data: any, property: string): string | number | any[] | null => {
  if (!data || !property) return null;

  const propData = data[property];
  if (!propData) return null;

  if (Array.isArray(propData)) {
    if (propData.length === 0) return null;

    // Valeur texte simple
    if (propData[0]['@value'] !== undefined) {
      return propData[0]['@value'];
    }

    // Ressource liée avec display_title (retourner le titre lisible)
    if (propData[0].display_title !== undefined) {
      return propData.length === 1 ? propData[0].display_title : propData.map((v: any) => v.display_title).join(', ');
    }

    // URL/URI
    if (propData[0]['@id'] !== undefined) {
      return propData[0]['@id'];
    }

    // Ressource liée (fallback par IDs)
    if (propData[0].value_resource_id !== undefined) {
      return propData.map((v: any) => v.value_resource_id);
    }

    return propData;
  }

  return propData;
};

/**
 * Extrait TOUTES les valeurs texte d'une propriété (literal ou uri)
 */
export const getAllOmekaValues = (data: any, property: string): string[] => {
  if (!data || !property) return [];
  const propData = data[property];
  if (!Array.isArray(propData)) return [];
  return propData.filter((v: any) => v['@value'] !== undefined || v['@id'] !== undefined).map((v: any) => (v['@value'] !== undefined ? String(v['@value']) : String(v['@id'])));
};

/**
 * Extrait les IDs de ressources liées d'une propriété
 */
export const getResourceIds = (data: any, property: string): number[] => {
  if (!data || !property) return [];

  const propData = data[property];
  if (!Array.isArray(propData)) return [];

  return propData.filter((v: any) => v.value_resource_id !== undefined).map((v: any) => v.value_resource_id);
};

/**
 * Vérifie si une propriété contient des URIs
 */
const isUriProperty = (data: any, property: string): boolean => {
  if (!data || !property) return false;
  const propData = data[property];
  if (!Array.isArray(propData) || propData.length === 0) return false;
  return propData[0]?.type === 'uri' || propData[0]?.['@id'] !== undefined;
};

// ========================================
// Conversion InternalFieldConfig -> FormFieldConfig
// ========================================

const fieldTypeToFormType: Record<FieldType, FormFieldType> = {
  title: 'text',
  text: 'text',
  textarea: 'textarea',
  date: 'date',
  slider: 'slider',
  url: 'url',
  resource: 'multiselection',
  itemset: 'selection',
  select: 'selection',
  media: 'media',
  status: 'text',
  percentage: 'slider',
  editionLink: 'editionLink',
};

export const fieldToFormField = (field: InternalFieldConfig): FormFieldConfig => {
  // For URL type fields, use @id instead of @value (Omeka S stores URIs in @id)
  // For itemset fields, use value_resource_id (linked resource)
  const dataPath =
    field.type === 'editionLink'
      ? 'editionLink'
      : field.type === 'url'
        ? `${field.property}.0.@id`
        : field.type === 'itemset'
          ? `${field.property}.0.value_resource_id`
          : `${field.property}.0.@value`;
  return {
    key: field.key,
    label: field.label,
    dataPath,
    type: fieldTypeToFormType[field.type] || 'text',
    required: field.required,
    placeholder: field.placeholder,
    min: field.min,
    max: field.max,
    step: field.step,
    options: field.options,
    customVocabId: field.customVocabId,
    zone: field.zone,
    selectionConfig: field.resourceTemplateId || field.resourceTemplateIds?.length
      ? {
          resourceType: field.label,
          templateId: field.resourceTemplateId,
          templateIds: field.resourceTemplateIds,
          multiple: field.multiSelect,
          pickerVariant: field.pickerVariant,
        }
      : field.itemSetId
        ? {
            resourceType: field.label,
            itemSetId: field.itemSetId,
            multiple: field.multiSelect ?? false,
        }
      : undefined,
  };
};

// ========================================
// Fetch avec retry
// ========================================

async function fetchWithRetry(url: string, retries = 2, delay = 500): Promise<Response | null> {
  for (let i = 0; i <= retries; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return response;
      }
      if (response.status >= 500 && i < retries) {
        console.warn(`Retry ${i + 1}/${retries} for ${url} (status ${response.status})`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      return null;
    } catch (error) {
      if (i < retries) {
        console.warn(`Retry ${i + 1}/${retries} for ${url} (network error)`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      console.error(`Failed to fetch ${url} after ${retries} retries:`, error);
      return null;
    }
  }
  return null;
}

type AssociatedMediaEntry = { url: string; mediaId?: number };

async function fetchOmekaMediaUrl(mediaId: number): Promise<string | null> {
  try {
    const res = await fetchWithRetry(`${API_BASE}media/${mediaId}`, 1, 300);
    if (!res || !res.ok) return null;
    const mediaData = await res.json();
    if (mediaData['o:ingester'] === 'youtube' && mediaData['o:source']) {
      return mediaData['o:source'];
    }
    return mediaData['o:original_url'] ?? null;
  } catch (err) {
    console.error(`Erreur chargement média ${mediaId}:`, err);
    return null;
  }
}

async function loadDirectOmekaMediaEntries(mediaRefs: any[]): Promise<AssociatedMediaEntry[]> {
  const results = await Promise.all(
    mediaRefs.slice(0, 10).map(async (mediaRef: any) => {
      const mediaId = mediaRef?.['o:id'];
      if (!mediaId) return null;
      const url = await fetchOmekaMediaUrl(mediaId);
      return url ? { url, mediaId } : null;
    }),
  );
  return results.filter(Boolean) as AssociatedMediaEntry[];
}

/** Conserve l'ordre Omeka (position). */
function sortAssociatedMediaEntries(entries: AssociatedMediaEntry[]): AssociatedMediaEntry[] {
  return [...entries];
}

function applyAssociatedMediaToItem(enrichedData: Record<string, unknown>, entries: AssociatedMediaEntry[]) {
  const sorted = sortAssociatedMediaEntries(entries).filter((entry) => isOverviewMediaUrl(entry.url));
  enrichedData.associatedMedia = sorted.map((entry) => entry.url);
  enrichedData.associatedMediaIds = sorted.map((entry) => entry.mediaId ?? null);
}

// ========================================
// Media Management Functions
// ========================================

/**
 * Uploader un nouveau média vers Omeka S
 */
export const uploadMediaReturningId = async (file: File, itemId: string): Promise<number | null> => {
  const url = omekaApiUrl(`${API_BASE}media`);

  const formData = new FormData();
  const mediaData = {
    'o:ingester': 'upload',
    'o:item': { 'o:id': parseInt(itemId, 10) },
    file_index: '0',
  };
  formData.append('data', JSON.stringify(mediaData));
  formData.append('file[0]', file);

  try {
    const response = await fetch(url, {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) return null;
    const data = await response.json();
    const mediaId = data['o:id'];
    return typeof mediaId === 'number' ? mediaId : null;
  } catch (err) {
    console.error('Erreur upload média:', err);
    return null;
  }
};

export const uploadMedia = async (file: File, itemId: string): Promise<boolean> => {
  const mediaId = await uploadMediaReturningId(file, itemId);
  return mediaId != null;
};

export const createYoutubeMediaReturningId = async (
  ytUrl: string,
  itemId: string | number,
): Promise<number | null> => {
  const videoIdMatch = ytUrl.match(/(?:youtube\.com\/(?:embed\/|v\/|watch\?v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  const videoId = videoIdMatch ? videoIdMatch[1] : null;
  if (!videoId) return null;

  try {
    const ytResponse = await fetch(omekaApiUrl(`${API_BASE}media`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        'o:ingester': 'youtube',
        'o:renderer': 'youtube',
        'o:source': ytUrl,
        'o:item': { 'o:id': itemId },
        data: { id: videoId },
        is_public: true,
      }),
    });
    if (!ytResponse.ok) return null;
    const data = await ytResponse.json();
    const mediaId = data['o:id'];
    return typeof mediaId === 'number' ? mediaId : null;
  } catch (err) {
    console.error('Erreur ajout YouTube:', err);
    return null;
  }
};

export const updateMediaPosition = async (mediaId: number, position: number): Promise<boolean> => {
  const url = omekaApiUrl(`${API_BASE}media/${mediaId}`);
  try {
    // o:position est un champ top-level : PATCH suffit (pas une propriété RDF).
    let response = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 'o:position': position }),
    });

    if (!response.ok) {
      const getRes = await fetch(url);
      if (!getRes.ok) {
        console.error(`updateMediaPosition: impossible de lire le média #${mediaId}`, getRes.status);
        return false;
      }
      const media = await getRes.json();
      media['o:position'] = position;
      response = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(media),
      });
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error(`updateMediaPosition: échec média #${mediaId} position ${position}`, response.status, errBody);
    }
    return response.ok;
  } catch (err) {
    console.error(`Erreur position média #${mediaId}:`, err);
    return false;
  }
};

function extractYoutubeVideoId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:embed\/|v\/|watch\?v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

function registerMediaLookupKeys(map: Map<string, number>, mediaId: number, urls: Array<string | null | undefined>): void {
  urls.filter(Boolean).forEach((raw) => map.set(mediaUrlKey(raw!), mediaId));
  for (const raw of urls) {
    if (!raw) continue;
    const videoId = extractYoutubeVideoId(raw);
    if (videoId) map.set(`yt:${videoId}`, mediaId);
  }
}

function lookupMediaIdFromMap(map: Map<string, number>, sourceUrl: string): number | null {
  const direct = map.get(mediaUrlKey(sourceUrl));
  if (direct) return direct;
  const videoId = extractYoutubeVideoId(sourceUrl);
  if (videoId) {
    const byVideo = map.get(`yt:${videoId}`);
    if (byVideo) return byVideo;
  }
  return null;
}

/** Charge les médias directs de l'item (table media.item_id) indexés par URL. */
async function fetchItemDirectMediaLookup(itemId: string | number): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const listUrl = omekaApiUrl(`${API_BASE}media?item_id=${itemId}&per_page=100`);
  const listRes = await fetch(listUrl);
  if (!listRes.ok) return map;

  const mediaList = await listRes.json();
  if (!Array.isArray(mediaList)) return map;

  await Promise.all(
    mediaList.map(async (summary: Record<string, unknown>) => {
      const mediaId = summary['o:id'];
      if (typeof mediaId !== 'number') return;

      const detailUrl = omekaApiUrl(`${API_BASE}media/${mediaId}`);
      const detailRes = await fetch(detailUrl);
      if (!detailRes.ok) return;

      const detail = await detailRes.json();
      const source = typeof detail['o:source'] === 'string' ? detail['o:source'] : null;
      const original = typeof detail['o:original_url'] === 'string' ? detail['o:original_url'] : null;
      registerMediaLookupKeys(map, mediaId, [source, original]);
    }),
  );

  return map;
}

function resolveOrderEntryMediaId(
  entry: MediaGalleryOrderEntry,
  urlLookup: Map<string, number>,
  deletedSet: Set<number>,
): number | null {
  if (entry.omekaMediaId && !deletedSet.has(entry.omekaMediaId)) {
    return entry.omekaMediaId;
  }
  const matched = lookupMediaIdFromMap(urlLookup, entry.sourceUrl);
  if (matched && !deletedSet.has(matched)) return matched;
  return null;
}

/** Applique suppressions, créations et ordre final des médias (position Omeka). */
export const persistMediaGallery = async (
  itemId: string | number,
  payload: MediaGallerySavePayload,
): Promise<string[]> => {
  const mediaErrors: string[] = [];
  const deletedSet = new Set(payload.mediaToDelete);

  for (const mediaId of payload.mediaToDelete) {
    const deleted = await deleteMedia(mediaId);
    if (!deleted) {
      mediaErrors.push(`Erreur suppression média #${mediaId}`);
    }
  }

  const urlLookup = await fetchItemDirectMediaLookup(itemId);
  const directMediaIdSet = new Set(urlLookup.values());
  const directMediaIds: number[] = [];
  const linkedResourceIds: number[] = [];

  for (const entry of payload.mediaOrder) {
    const existingId = resolveOrderEntryMediaId(entry, urlLookup, deletedSet);
    if (existingId) {
      if (directMediaIdSet.has(existingId)) {
        directMediaIds.push(existingId);
      } else {
        linkedResourceIds.push(existingId);
      }
      continue;
    }
    if (entry.file) {
      const uploadedId = await uploadMediaReturningId(entry.file, String(itemId));
      if (uploadedId) {
        directMediaIds.push(uploadedId);
        registerMediaLookupKeys(urlLookup, uploadedId, [entry.sourceUrl]);
        directMediaIdSet.add(uploadedId);
      } else {
        mediaErrors.push(`Erreur upload ${entry.file.name}`);
      }
      continue;
    }
    if (entry.isYouTube) {
      const youtubeId = await createYoutubeMediaReturningId(entry.sourceUrl, itemId);
      if (youtubeId) {
        directMediaIds.push(youtubeId);
        registerMediaLookupKeys(urlLookup, youtubeId, [entry.sourceUrl]);
        directMediaIdSet.add(youtubeId);
      } else {
        mediaErrors.push(`Erreur ajout YouTube ${entry.sourceUrl}`);
      }
      continue;
    }

    mediaErrors.push(`Média introuvable pour réordonnancement (${entry.sourceUrl})`);
  }

  if (directMediaIds.length > 0 || linkedResourceIds.length > 0) {
    const reorderResult = await reorderItemMedia(itemId, directMediaIds, linkedResourceIds);
    if (!reorderResult.success) {
      mediaErrors.push(reorderResult.message ?? 'Erreur réordonnancement médias');

      // Repli REST (dev local avec VITE_API_KEY)
      if (directMediaIds.length > 0) {
        await Promise.all(
          directMediaIds.map((mediaId, index) =>
            updateMediaPosition(mediaId, index + 1).then((ok) => {
              if (!ok) mediaErrors.push(`Erreur position média #${mediaId}`);
            }),
          ),
        );
      }
    }
  }

  return mediaErrors;
};

/**
 * Supprimer un média depuis Omeka S
 */
export const deleteMedia = async (mediaId: number): Promise<boolean> => {
  const url = omekaApiUrl(`${API_BASE}media/${mediaId}`);

  try {
    const response = await fetch(url, { method: 'DELETE' });
    return response.ok;
  } catch (err) {
    console.error('Erreur suppression média:', err);
    return false;
  }
};

// ========================================
// Linked Resources Management Functions
// ========================================

interface ResourceInfo {
  id: number;
  title: string;
  resourceClass?: string;
  thumbnailUrl?: string;
  templateId?: number;
}

/**
 * Charger les informations d'une ressource liée depuis Omeka S
 */
export const loadResourceInfo = async (resourceId: number): Promise<ResourceInfo | null> => {
  try {
    const res = await fetchWithRetry(`${API_BASE}items/${resourceId}`, 1, 300);
    if (!res || !res.ok) return null;

    const item = await res.json();

    let thumbnailUrl: string | undefined;
    const displayThumb = pickOmekaDisplayThumbnail(item['thumbnail_display_urls']);
    if (displayThumb) {
      thumbnailUrl = displayThumb;
    } else if (item['o:thumbnail']?.['o:id']) {
      const mediaRes = await fetchWithRetry(`${API_BASE}media/${item['o:thumbnail']['o:id']}`, 1, 300);
      if (mediaRes && mediaRes.ok) {
        const mediaData = await mediaRes.json();
        thumbnailUrl = pickOmekaMediaThumbnail(mediaData);
      }
    } else if (item['o:media']?.[0]?.['o:id']) {
      const mediaRes = await fetchWithRetry(`${API_BASE}media/${item['o:media'][0]['o:id']}`, 1, 300);
      if (mediaRes && mediaRes.ok) {
        const mediaData = await mediaRes.json();
        thumbnailUrl = pickOmekaMediaThumbnail(mediaData);
      }
    }

    const templateId = item['o:resource_template']?.['o:id'];
    return {
      id: resourceId,
      title: item['o:title'] || getResourceFallbackTitle(resourceId, templateId),
      resourceClass: item['o:resource_class']?.['o:label'],
      templateId,
      thumbnailUrl,
    };
  } catch (err) {
    console.error(`Erreur chargement ressource ${resourceId}:`, err);
    return { id: resourceId, title: getResourceFallbackTitle(resourceId) };
  }
};

/**
 * Charger toutes les ressources d'un template donné
 */
export const loadResourcesByTemplate = async (templateId: number, maxResults = 100): Promise<ResourceInfo[]> => {
  try {
    const url = `${API_BASE}items?resource_template_id=${templateId}&per_page=${maxResults}`;
    const response = await fetchWithRetry(url);

    if (!response || !response.ok) {
      console.error('Erreur chargement ressources par template');
      return [];
    }

    const items = await response.json();
    return items.map((item: any) => {
      const templateId = item['o:resource_template']?.['o:id'];
      return {
      id: item['o:id'],
        title: item['o:title'] || getResourceFallbackTitle(item['o:id'], templateId),
      resourceClass: item['o:resource_class']?.['o:label'],
      thumbnailUrl: item['thumbnail_display_urls']?.square,
        templateId,
      };
    });
  } catch (err) {
    console.error('Erreur chargement ressources:', err);
    return [];
  }
};

/**
 * Export des fonctions de gestion pour utilisation externe
 */
export const resourceManagement = {
  loadResourceInfo,
  loadResourcesByTemplate,
};

// ========================================
// Helper Functions
// ========================================

/**
 * Détermine le type de ressource basé sur le template ID
 */
export const getResourceTypeFromTemplate = (
  templateId: number | undefined,
  resourceData?: Record<string, unknown>,
): string => {
  if (resourceData) {
    const fromItem = resolveResourceTypeFromOmekaItem(resourceData);
    if (fromItem) return fromItem;
  }
  if (!templateId) return 'unknown';
  const config = getResourceConfigByTemplateId(templateId);
  return config?.type || 'unknown';
};

const extractCreators = (resourceData: any): { first_name: string; last_name: string }[] => {
  const creators = resourceData['dcterms:creator'];
  if (!creators || !Array.isArray(creators)) return [];

  return creators.map((creator: any) => {
    const fullName = creator['@value'] || '';

    if (fullName.includes(',')) {
      const [last_name, first_name] = fullName.split(',').map((s: string) => s.trim());
      return { first_name: first_name || '', last_name: last_name || '' };
    } else {
      const parts = fullName.trim().split(' ');
      const last_name = parts.pop() || '';
      const first_name = parts.join(' ');
      return { first_name, last_name };
    }
  });
};

/**
 * Collecte les propriétés sources pour combiner plusieurs propriétés
 */
const collectSourceProperties = (fields: InternalFieldConfig[]): Record<string, string[]> => {
  const result: Record<string, string[]> = {};
  fields.forEach((field) => {
    if (field.sourceProperties && field.sourceProperties.length > 0) {
      result[field.key] = field.sourceProperties;
    }
  });
  return result;
};

/** Nombre max de ressources liées préchargées (hors bibliographies/médiagraphies, toujours chargées à part). */
const MAX_LINKED_RESOURCES = 60;

export const getContributorDisplayType = (templateId: number | undefined): string | undefined => {
  if (templateId === 72) return 'actant';
  if (templateId === 96) return 'student';
  if (templateId === 104) return 'organisation';
  if (templateId === 33) return 'personne';
  return undefined;
};

const collectAllLinkedResourceIds = (data: any): number[] => {
  const ids = new Set<number>();
  Object.entries(data).forEach(([, value]) => {
    if (Array.isArray(value)) {
      value.forEach((v: any) => {
        if (v.value_resource_id !== undefined) {
          ids.add(v.value_resource_id);
        }
      });
    }
  });
  return Array.from(ids);
};

const usesAssociatedMediaAsReferenceView = (config: SimplifiedDetailConfig): boolean =>
  config.views?.some(
    (view) => view.renderType === 'references' && view.property === 'schema:associatedMedia',
  ) ?? false;

/** IDs des vues « références » (bibliographies, médiagraphies…) — toujours chargés en entier. */
const collectReferenceViewResourceIds = (data: any, config: SimplifiedDetailConfig): number[] => {
  const ids: number[] = [];
  const seen = new Set<number>();
  config.views?.forEach((view) => {
    if (view.renderType === 'references' && view.property) {
      getResourceIds(data, view.property).forEach((id) => {
        if (!seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      });
    }
  });
  return ids;
};

/** Charge d'abord les refs des vues (biblio / médiagraphie), puis items liés, puis contributeurs, puis le reste. */
const collectPrioritizedLinkedResourceIds = (data: any, config: SimplifiedDetailConfig): number[] => {
  const ids: number[] = [];
  const seen = new Set<number>();
  const add = (id: number) => {
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  };

  config.views?.forEach((view) => {
    if (view.renderType === 'references' && view.property) {
      getResourceIds(data, view.property).forEach(add);
    }
  });
  config.views?.forEach((view) => {
    if (view.renderType === 'items' && view.property) {
      getResourceIds(data, view.property).forEach(add);
    }
  });

  const contributorProperties = [
    'schema:agent',
    'jdc:hasActant',
    'dcterms:contributor',
    'schema:contributor',
    'cito:credits',
    'dcterms:creator',
    ...(config.contributorButtons?.map((btn) => btn.property) ?? []),
  ];
  [...new Set(contributorProperties)].forEach((prop) => {
    getResourceIds(data, prop).forEach(add);
  });

  getResourceIds(data, 'schema:isRelatedTo').forEach(add);

  collectAllLinkedResourceIds(data).forEach(add);

  return ids.slice(0, MAX_LINKED_RESOURCES);
};

const loadLinkedResourceCache = async (
  data: any,
  config: SimplifiedDetailConfig,
  resourceCache: Record<number, any>,
): Promise<void> => {
  const prioritizedIds = collectPrioritizedLinkedResourceIds(data, config);
  await Promise.all(prioritizedIds.map((resourceId) => cacheLinkedOmekaResource(resourceId, resourceCache)));

  const missingReferenceIds = collectReferenceViewResourceIds(data, config).filter((id) => !resourceCache[id]);
  await Promise.all(missingReferenceIds.map((resourceId) => cacheLinkedOmekaResource(resourceId, resourceCache)));
};

async function loadLinkedAssociatedMediaEntries(data: any): Promise<AssociatedMediaEntry[]> {
  const linkedMediaIds = getResourceIds(data, 'schema:associatedMedia').slice(0, 10);
  const linkedMediaPromises = linkedMediaIds.map(async (itemId) => {
    try {
      const res = await fetchWithRetry(`${API_BASE}items/${itemId}`, 1, 300);
      if (!res || !res.ok) return null;
      const itemData = await res.json();
      const biboUri = itemData['bibo:uri']?.[0]?.['@id'];
      if (biboUri && (biboUri.includes('youtube.com') || biboUri.includes('youtu.be'))) {
        return biboUri;
      }
      if (itemData['o:media'] && Array.isArray(itemData['o:media'])) {
        for (const mediaRef of itemData['o:media']) {
          const mediaId = mediaRef['o:id'];
          if (mediaId) {
            const linkedUrl = await fetchOmekaMediaUrl(mediaId);
            if (linkedUrl && isOverviewMediaUrl(linkedUrl)) return linkedUrl;
          }
        }
      }
      const schemaUrl = itemData['schema:url']?.[0]?.['@id'];
      if (schemaUrl && isValidYouTubeUrl(schemaUrl)) return schemaUrl;
      if (biboUri && isValidYouTubeUrl(biboUri)) return biboUri;
            } catch (err) {
      console.error(`Erreur chargement item média ${itemId}:`, err);
          }
          return null;
        });

  const linkedMediaUrls = await Promise.all(linkedMediaPromises);
  return linkedMediaUrls.filter(Boolean).map((url) => ({ url: url as string }));
}

async function loadOverviewMediaEntries(
  data: any,
  config: SimplifiedDetailConfig,
): Promise<AssociatedMediaEntry[]> {
  const directVideoUrl = data['schema:url']?.[0]?.['@id'];

  // Conférences : vidéo via schema:url uniquement (médiagraphies → colonne de droite)
  if (config.templateId === 71 && directVideoUrl) {
    return [{ url: directVideoUrl }];
  }

  const mediaEntries: AssociatedMediaEntry[] = [];

  if (data['o:media'] && Array.isArray(data['o:media'])) {
    mediaEntries.push(...(await loadDirectOmekaMediaEntries(data['o:media'])));
  }

  if (data['schema:associatedMedia'] && !usesAssociatedMediaAsReferenceView(config)) {
    mediaEntries.push(...(await loadLinkedAssociatedMediaEntries(data)));
  }

  if (mediaEntries.length === 0 && directVideoUrl && isValidYouTubeUrl(directVideoUrl)) {
    mediaEntries.push({ url: directVideoUrl });
  }

  return mediaEntries;
}

const resolveResourceThumbnailUrl = async (resourceData: any): Promise<string | undefined> => {
  const displayThumb = pickOmekaDisplayThumbnail(resourceData['thumbnail_display_urls']);
  if (displayThumb) return displayThumb;

  const ytFromSchema = getYouTubeThumbnail(extractExternalUrlFromOmekaItem(resourceData) ?? '');
  if (ytFromSchema) return ytFromSchema;

  if (resourceData['o:thumbnail']?.['o:id']) {
              try {
                const thumbRes = await fetchWithRetry(`${API_BASE}media/${resourceData['o:thumbnail']['o:id']}`, 1, 300);
                if (thumbRes && thumbRes.ok) {
                  const thumbData = await thumbRes.json();
        return pickOmekaMediaThumbnail(thumbData);
                }
              } catch (e) {
                console.error('Erreur chargement thumbnail:', e);
              }
            }

  if (resourceData['o:media']?.[0]?.['o:id']) {
              try {
                const mediaRes = await fetchWithRetry(`${API_BASE}media/${resourceData['o:media'][0]['o:id']}`, 1, 300);
                if (mediaRes && mediaRes.ok) {
                  const mediaData = await mediaRes.json();
        return pickOmekaMediaThumbnail(mediaData);
                }
              } catch (e) {
                console.error('Erreur chargement média:', e);
              }
            }

  return undefined;
};

const resolveRecommendationActants = (item: any): any[] => {
  if (Array.isArray(item?.actants) && item.actants.length > 0) return item.actants;
  if (Array.isArray(item?.personnes) && item.personnes.length > 0) return item.personnes;
  if (Array.isArray(item?.creator) && item.creator.length > 0) {
    return item.creator
      .map((creator: any) => ({
        name: `${creator.first_name || creator.firstname || ''} ${creator.last_name || creator.lastname || ''}`.trim(),
        firstname: creator.first_name || creator.firstname,
        lastname: creator.last_name || creator.lastname,
      }))
      .filter((entry: any) => entry.name);
  }
  return [];
};

const cacheLinkedOmekaResource = async (
  resourceId: number,
  resourceCache: Record<number, any>,
): Promise<void> => {
  if (resourceCache[resourceId]) return;

  try {
    const res = await fetchWithRetry(omekaApiUrl(`${API_BASE}items/${resourceId}`), 1, 300);
    if (!res || !res.ok) return;

    const resourceData = await res.json();
    const thumbnailUrl = await resolveResourceThumbnailUrl(resourceData);
    const templateId = resourceData['o:resource_template']?.['o:id'];
    const contributorType = getContributorDisplayType(templateId);
    const resourceType = contributorType || getResourceTypeFromTemplate(templateId, resourceData);
    const firstname = readOmekaPersonFirstName(resourceData);
    const lastname = readOmekaPersonLastName(resourceData);
    const displayTitle =
      resourceData['o:title'] || `${firstname} ${lastname}`.trim() || getResourceFallbackTitle(resourceId, templateId);
    const externalUrl = extractExternalUrlFromOmekaItem(resourceData);

            resourceCache[resourceId] = {
              id: resourceId,
      title: displayTitle,
      name: displayTitle,
              firstname,
              lastname,
              picture: thumbnailUrl,
              thumbnail: thumbnailUrl,
              thumbnailUrl,
      class: templateId,
              template: templateId,
              resource_template_id: templateId,
      type: resourceType,
      creator: extractCreators(resourceData),
      date: resourceData['dcterms:date']?.[0]?.['@value'] || null,
      publisher: resourceData['dcterms:publisher']?.[0]?.['@value'] || null,
      editor: resourceData['bibo:editor']?.[0]?.['@value'] || null,
      source: resourceData['dcterms:source']?.[0]?.['@value'] || null,
      pages: resourceData['bibo:pages']?.[0]?.['@value'] || null,
      ispartof: resourceData['dcterms:isPartOf']?.[0]?.['@value'] || null,
      volume: resourceData['bibo:volume']?.[0]?.['@value'] || null,
      issue: resourceData['bibo:issue']?.[0]?.['@value'] || null,
      number: resourceData['bibo:number']?.[0]?.['@value'] || null,
      mediagraphyType: resourceData['edisem:typeMediagraphie']?.[0]?.['@value'] || null,
      url: buildCachedResourceUrl(resourceType, resourceId, resourceData),
      uri: externalUrl ?? undefined,
      externalLink: externalUrl ?? undefined,
      ownerId: resourceData['o:owner']?.['o:id'],
    };

    if (!contributorType) {
      const contributorIds = [
        ...new Set(
          (['schema:agent', 'jdc:hasActant', 'dcterms:creator'] as const).flatMap((prop) => getResourceIds(resourceData, prop)),
        ),
      ];
      if (contributorIds.length > 0) {
        await Promise.all(contributorIds.map((id) => cacheLinkedOmekaResource(id, resourceCache)));
        resourceCache[resourceId].actants = contributorIds.map((id) => resourceCache[id]).filter(Boolean);
      }
    }
          } catch (err) {
    console.error(`Erreur chargement ressource ${resourceId}:`, err);
  }
};

const applyEnrichedLinkedProperties = (enrichedData: any, data: any, resourceCache: Record<number, any>) => {
  if (data['dcterms:bibliographicCitation']) {
    const citationIds = getResourceIds(data, 'dcterms:bibliographicCitation');
    enrichedData.bibliographicCitations = citationIds.map((id) => resourceCache[id]).filter(Boolean);
  }

  if (data['dcterms:references']) {
    const referenceIds = getResourceIds(data, 'dcterms:references');
    enrichedData.references = referenceIds.map((id) => resourceCache[id]).filter(Boolean);
  }

  if (data['dcterms:source']) {
    const sourceIds = getResourceIds(data, 'dcterms:source');
    enrichedData.sources = sourceIds.map((id) => resourceCache[id]).filter(Boolean);
  }

  if (data['schema:review']) {
    const reviewIds = getResourceIds(data, 'schema:review');
    enrichedData.reviews = reviewIds.map((id) => resourceCache[id]).filter(Boolean);
  }

  if (data['schema:documentation']) {
    const docIds = getResourceIds(data, 'schema:documentation');
    enrichedData.documentations = docIds.map((id) => resourceCache[id]).filter(Boolean);
  }

  if (data['schema:associatedMedia']) {
    const mediaIds = getResourceIds(data, 'schema:associatedMedia');
    enrichedData.associatedMediaRefs = mediaIds.map((id) => resourceCache[id]).filter(Boolean);
  }

  if (data['schema:isRelatedTo']) {
    const relatedIds = getResourceIds(data, 'schema:isRelatedTo');
    enrichedData.relatedResources = relatedIds.map((id) => resourceCache[id]).filter(Boolean);
  }
};

const loadKeywordsFromData = async (data: any, config: SimplifiedDetailConfig): Promise<any[]> => {
  if (!config.showKeywords || !data['jdc:hasConcept']) return [];

        const ids = getResourceIds(data, 'jdc:hasConcept').slice(0, 15);
        const keywordPromises = ids.map(async (kidId) => {
          try {
            const res = await fetchWithRetry(`${API_BASE}items/${kidId}`, 1, 300);
            if (res && res.ok) {
              const kw = await res.json();
              return {
                id: kw['o:id'],
                title: kw['o:title'],
                short_resume: kw['dcterms:description']?.[0]?.['@value'] || '',
              };
            }
          } catch (err) {
            console.error(`Erreur chargement keyword ${kidId}:`, err);
          }
          return null;
        });

  return (await Promise.all(keywordPromises)).filter(Boolean);
};

const applyCombinedFieldProperties = (
  enrichedData: any,
  data: any,
  fieldSourceProperties: Record<string, string[]>,
) => {
      Object.entries(fieldSourceProperties).forEach(([, sourceProperties]) => {
        const allResourceIds: number[] = [];
        sourceProperties.forEach((prop: string) => {
          const ids = getResourceIds(data, prop);
          allResourceIds.push(...ids);
        });

        const uniqueIds = [...new Set(allResourceIds)];
        if (uniqueIds.length > 0) {
          const combinedValues = uniqueIds.map((id) => ({
            type: 'resource',
            value_resource_id: id,
          }));
          const mainProperty = sourceProperties[0];
          enrichedData[mainProperty] = combinedValues;
        }
      });
};

/** Micro-résumés / citations via Item Page. */
const fetchMicroResumesAndCitationsFromItemPage = async (
  id: string,
  config: SimplifiedDetailConfig,
): Promise<{ microResumes?: unknown[]; citations?: unknown[] } | null> => {
  const needsMicro = config.views?.some((v) => v.renderType === 'microresumes');
  const needsCitations = config.views?.some((v) => v.renderType === 'citations');
  if (!needsMicro && !needsCitations) return null;

  try {
    const page = await getItemPage(id);
    if (!page?.supported) return null;

    const result: { microResumes?: unknown[]; citations?: unknown[] } = {};
    (config.views ?? []).forEach((view) => {
      const fastView = page.views[view.key];
      if (view.renderType === 'microresumes' && fastView?.type === 'microresumes') {
        result.microResumes = fastView.items;
      }
      if (view.renderType === 'citations' && fastView?.type === 'citations') {
        result.citations = fastView.items;
      }
    });

    return result;
  } catch {
    return null;
  }
};

// ========================================
// Data Fetcher générique pour Omeka S (PROGRESSIF)
// ========================================

const createProgressiveOmekaDataFetcher = (config: SimplifiedDetailConfig, fields: InternalFieldConfig[]): ProgressiveDataFetcher => {
  const fieldSourceProperties = collectSourceProperties(fields);

  return async (id: string, onProgress: ProgressCallback): Promise<FetchResult> => {
    try {
      // ÉTAPE 1 : Fetch de l'item principal (avec auth pour accéder aux items privés)
      const response = await fetchWithRetry(omekaApiUrl(`${API_BASE}items/${id}`));
      if (!response || !response.ok) {
        throw new Error(`Erreur: Item ${id} non trouvé ou API indisponible`);
      }
      const data = await response.json();

      const enrichedData: any = { ...data };
      await enrichItemWithResourceOwner(enrichedData);

      // ÉTAPE 2 : Charger les médias (aperçu colonne gauche)
      const mediaEntries = await loadOverviewMediaEntries(data, config);
      applyAssociatedMediaToItem(enrichedData, mediaEntries);

      applyCombinedFieldProperties(enrichedData, data, fieldSourceProperties);

      const resourceCache: Record<number, any> = {};

      const hasMicroresumesView = config.views?.some((v) => v.renderType === 'microresumes');
      const hasCitationsView = config.views?.some((v) => v.renderType === 'citations');
      const itemPageViewsPromise =
        hasMicroresumesView || hasCitationsView
          ? fetchMicroResumesAndCitationsFromItemPage(id, config)
          : Promise.resolve(null);

      const [keywords, , itemPageViews] = await Promise.all([
        loadKeywordsFromData(data, config),
        loadLinkedResourceCache(data, config, resourceCache),
        itemPageViewsPromise,
      ]);

      applyEnrichedLinkedProperties(enrichedData, data, resourceCache);
      enrichedData.resourceCache = resourceCache;

      if (hasMicroresumesView && itemPageViews?.microResumes) enrichedData.microResumes = itemPageViews.microResumes;
      if (hasCitationsView && itemPageViews?.citations) enrichedData.citations = itemPageViews.citations;

        onProgress({
          itemDetails: enrichedData,
          viewData: { rawData: data, resourceCache },
        keywords,
        });

      return {
        itemDetails: enrichedData,
        keywords,
        recommendations: [],
        viewData: { rawData: data, resourceCache },
      };
    } catch (error) {
      console.error('Erreur lors du chargement:', error);
      throw error;
    }
  };
};

// ========================================
// Data Fetcher générique pour Omeka S (NON-PROGRESSIF)
// ========================================

const createOmekaDataFetcher = (config: SimplifiedDetailConfig, fields: InternalFieldConfig[]) => {
  const fieldSourceProperties = collectSourceProperties(fields);

  return async (id: string): Promise<FetchResult> => {
    try {
      const response = await fetchWithRetry(`${API_BASE}items/${id}`);
      if (!response || !response.ok) {
        throw new Error(`Erreur: Item ${id} non trouvé ou API indisponible`);
      }
      const data = await response.json();

      const enrichedData: any = { ...data };
      await enrichItemWithResourceOwner(enrichedData);

      // Charger les médias (aperçu colonne gauche)
      const mediaEntries = await loadOverviewMediaEntries(data, config);
      applyAssociatedMediaToItem(enrichedData, mediaEntries);

      applyCombinedFieldProperties(enrichedData, data, fieldSourceProperties);

      const resourceCache: Record<number, any> = {};

      const hasMicroresumesView = config.views?.some((v) => v.renderType === 'microresumes');
      const hasCitationsView = config.views?.some((v) => v.renderType === 'citations');
      const itemPageViewsPromise =
        hasMicroresumesView || hasCitationsView
          ? fetchMicroResumesAndCitationsFromItemPage(id, config)
          : Promise.resolve(null);

      const [keywords, , itemPageViews] = await Promise.all([
        loadKeywordsFromData(data, config),
        loadLinkedResourceCache(data, config, resourceCache),
        itemPageViewsPromise,
      ]);

      applyEnrichedLinkedProperties(enrichedData, data, resourceCache);
      enrichedData.resourceCache = resourceCache;

      if (hasMicroresumesView && itemPageViews?.microResumes) enrichedData.microResumes = itemPageViews.microResumes;
      if (hasCitationsView && itemPageViews?.citations) enrichedData.citations = itemPageViews.citations;

      return {
        itemDetails: enrichedData,
        keywords,
        recommendations: [],
        viewData: { rawData: data, resourceCache },
      };
    } catch (error) {
      console.error('Erreur lors du chargement:', error);
      throw error;
    }
  };
};

// ========================================
// Créer une ViewOption à partir d'une SimplifiedViewConfig
// ========================================

const createViewFromSimpleView = (view: SimplifiedViewConfig): ViewOption => {
  const getItemCount = (itemDetails: any, formData: any): number => {
    // formData est prioritaire (edit mode)
    if (Array.isArray(formData?.[view.key])) return formData[view.key].length;

    switch (view.renderType) {
      case 'items': {
        if (Array.isArray(itemDetails?.[view.key])) return itemDetails[view.key].length;
        return getResourceIds(itemDetails, view.property || '').length;
      }
      case 'references': {
        const enrichedPropertyMap: Record<string, string> = {
          'dcterms:bibliographicCitation': 'bibliographicCitations',
          'dcterms:references': 'references',
          'dcterms:source': 'sources',
          'schema:review': 'reviews',
          'schema:documentation': 'documentations',
          'schema:associatedMedia': 'associatedMediaRefs',
        };
        const enrichedProp = enrichedPropertyMap[view.property || ''];
        const enrichedData = enrichedProp ? itemDetails?.[enrichedProp] : null;
        if (Array.isArray(enrichedData)) return enrichedData.length;
        return getResourceIds(itemDetails, view.property || '').length;
      }
      case 'microresumes': {
        if (Array.isArray(formData?.[view.key])) return formData[view.key].length;
        return Array.isArray(itemDetails?.microResumes) ? itemDetails.microResumes.length : 0;
      }
      case 'citations': {
        if (Array.isArray(formData?.[view.key])) return formData[view.key].length;
        return Array.isArray(itemDetails?.citations) ? itemDetails.citations.length : 0;
      }
      case 'categories': {
        if (!view.categories) return 0;
        const hasContent = view.categories.some((cat) =>
          cat.subcategories.some((sub) => {
            const raw = formData?.[sub.property] ?? itemDetails?.[sub.property];
            if (!raw) return false;
            if (typeof raw === 'string') return raw.trim() !== '';
            if (Array.isArray(raw)) return raw.some((v: any) => {
              if (typeof v === 'string') return v.trim() !== '';
              if (v?.['@value']) return String(v['@value']).trim() !== '';
              return !!v;
            });
            return true;
          }),
        );
        return hasContent ? 1 : 0;
      }
      case 'text': {
        const raw = formData?.[view.property || view.key] ?? itemDetails?.[view.property || view.key];
        if (!raw) return 0;
        if (typeof raw === 'string') return raw.trim() !== '' ? 1 : 0;
        if (Array.isArray(raw)) return raw.length > 0 ? 1 : 0;
        return 0;
      }
      case 'vocabGroup': {
        if (!view.vocabFields) return 0;
        const hasContent = view.vocabFields.some((f) => {
          const raw = formData?.[f.property] ?? itemDetails?.[f.property];
          if (!raw) return false;
          if (typeof raw === 'string') return raw.trim() !== '';
          if (Array.isArray(raw)) return raw.some((v: any) => {
            if (typeof v === 'string') return v.trim() !== '';
            if (v?.['@value']) return String(v['@value']).trim() !== '';
            return !!v;
          });
          return true;
        });
        return hasContent ? 1 : 0;
      }
      default:
        return 0;
    }
  };

  const viewKind: 'resources' | 'text' =
    view.renderType === 'items' || view.renderType === 'references' || view.renderType === 'microresumes' || view.renderType === 'citations'
      ? 'resources'
      : 'text';  // vocabGroup, text, categories, custom → 'text' (pas de bouton add/link)

  return {
    key: view.key,
    title: view.title,
    editable: view.editable !== false,
    hiddenInForm: view.hiddenInForm,
    createOnly: inferViewCreateOnly(view),
    resourceLabel: view.title,
    resourceTemplateId: view.resourceTemplateId,
    resourceTemplateIds: view.resourceTemplateIds,
    itemSetIds: view.itemSetIds,
    viewKind,
    getItemCount,
    renderContent: (context) => {
      const {
        itemDetails,
        loadingViews,
        isEditing,
        onLinkExisting,
        onCreateNew,
        onRemoveItem,
        onItemsChange,
        onEditResource,
        updatedResources,
        onTimeChange,
        formData,
        userCreatedResourceIds,
        currentOmekaUserId,
        isGlobalAdminEdit,
        onOpenLinkedResource,
      } = context;
      switch (view.renderType) {
        case 'items': {
          let resourceIds = getResourceIds(itemDetails, view.property || '');
          const resourceCache = { ...(itemDetails?.resourceCache || {}) };
          const formDataItems: any[] = isEditing && Array.isArray(itemDetails[view.key]) ? itemDetails[view.key] : [];
          const viewPropertyRefs: any[] = Array.isArray(itemDetails[view.property || ''])
            ? itemDetails[view.property || '']
            : [];
          const linkedRefThumbnailById = new Map<string, string>();
          viewPropertyRefs.forEach((ref: any) => {
            const refId = ref?.value_resource_id;
            if (refId == null) return;
            const thumb =
              pickOmekaDisplayThumbnail(ref['thumbnail_display_urls']) ||
              resolveOmekaThumbnail(ref.thumbnail_url);
            if (thumb) linkedRefThumbnailById.set(String(refId), thumb);
          });

          if (isEditing && formData?.[view.key] !== undefined && Array.isArray(formData[view.key])) {
            // formData[view.key] fait autorité sur les IDs (reflète ajouts et suppressions)
            resourceIds = formData[view.key]
              .map((item: any) => getLinkedResourceId(item))
              .filter((id: string | number | undefined): id is string | number => id != null)
              .map((id: string | number) => (Number.isFinite(Number(id)) ? Number(id) : id)) as number[];
            formData[view.key].forEach((item: any) => {
              const id = getLinkedResourceId(item);
              if (id == null || resourceCache[id]) return;
              resourceCache[id] = {
                title: getLinkedResourceTitle(item, view.resourceTemplateId),
                thumbnailUrl:
                  pickOmekaDisplayThumbnail(item['thumbnail_display_urls']) ||
                  item.thumbnail ||
                  item.thumbnailUrl,
              };
            });
          } else if (isEditing && formDataItems.length > 0) {
            formDataItems.forEach((item: any) => {
              const id = getLinkedResourceId(item);
              if (id == null) return;
              if (!resourceIds.includes(Number(id)) && !resourceIds.includes(id as number)) {
                resourceIds = [...resourceIds, id as number];
              }
              if (!resourceCache[id]) {
                resourceCache[id] = {
                  title: getLinkedResourceTitle(item, view.resourceTemplateId),
                  thumbnailUrl:
                  pickOmekaDisplayThumbnail(item['thumbnail_display_urls']) ||
                  item.thumbnail ||
                  item.thumbnailUrl,
                };
              }
            });
          }

          const items = resourceIds
            .map((id) => {
            const cached = resourceCache[id];
              const update = updatedResources?.[String(id)];
              const formItem = formDataItems.find((item) => String(getLinkedResourceId(item)) === String(id));

              if (loadingViews && !cached && !update && !formItem) {
                return null;
              }

              const cachedTemplateId = cached?.resource_template_id || cached?.template || cached?.class || view.resourceTemplateId;
              const cachedTitle = cached?.title?.startsWith('Item #') ? undefined : cached?.title;
            return {
              id,
                title:
                  update?.title ||
                  (formItem ? getLinkedResourceTitle(formItem, view.resourceTemplateId) : undefined) ||
                  cachedTitle ||
                  getResourceFallbackTitle(id, cachedTemplateId),
                thumbnail:
                  update?.thumbnail ||
                  cached?.thumbnailUrl ||
                  cached?.thumbnail ||
                  linkedRefThumbnailById.get(String(id)) ||
                  formItem?.thumbnail ||
                  formItem?.thumbnailUrl,
                url: cached?.url,
                ownerId: getResourceOwnerId(cached) ?? getResourceOwnerId(formItem),
              };
            })
            .filter(Boolean) as { id: string | number; title: string; thumbnail?: string; url?: string }[];

          // Extraire aussi les URIs (liens externes) de la propriété
          const propData = itemDetails[view.property || ''];
          const uriItems = Array.isArray(propData)
            ? propData
                .filter((v: any) => v.type === 'uri' && v['@id'])
                .map((v: any, i: number) => ({
                  id: `uri-${i}`,
                  title: v['o:label'] || v['@id'],
                  url: v['@id'],
                }))
            : [];

          const allItems = [...items, ...uriItems];

          const mapUrl = view.urlPattern ? (item: any) => view.urlPattern!.replace(':id', item.id) : undefined;

          const viewCreateOnly = inferViewCreateOnly(view);
          const viewTemplateId = resolveViewTemplateId(view);
          const useLinkedResourcePopup =
            !isEditing && Boolean(onOpenLinkedResource) && shouldOpenInLinkedResourcePopup(view);

          return (
            <ItemsList
              items={allItems}
              mapUrl={useLinkedResourcePopup ? undefined : mapUrl}
              loading={loadingViews}
              isEditing={isEditing}
              resourceLabel={view.title}
              userCreatedResourceIds={userCreatedResourceIds}
              currentOmekaUserId={currentOmekaUserId}
              isGlobalAdminEdit={isGlobalAdminEdit}
              onItemOpen={
                useLinkedResourcePopup
                  ? (id) => onOpenLinkedResource!(id, view.key)
                  : undefined
              }
              onAdd={
                isEditing
                  ? viewCreateOnly
                    ? () => {
                        if (onCreateNew) onCreateNew(view.key);
                        else onLinkExisting?.(view.key);
                      }
                    : onLinkExisting
                      ? () => onLinkExisting(view.key)
                      : undefined
                  : undefined
              }
              onRemoveItem={onRemoveItem ? (id: string | number) => onRemoveItem(view.key, id) : undefined}
              resourceTemplateId={viewTemplateId}
              onEdit={
                onEditResource
                  ? (id: string | number) => onEditResource(view.key, id, viewTemplateId)
                  : undefined
              }
            />
          );
        }

        case 'text': {
          let text: string;
          if (isEditing && typeof itemDetails[view.property || ''] === 'string') {
            text = itemDetails[view.property || ''];
          } else {
            const omekaValue = getOmekaValue(itemDetails, view.property || '');
            text = typeof omekaValue === 'string' ? omekaValue : '';
          }

          if (isEditing && view.editable !== false) {
            return (
              <div className='w-full'>
                <AutoResizingField
                  textareaProps={getAutoResizeTextareaProps()}
                  value={text || ''}
                  onChange={(e) => onItemsChange?.(view.key, [{ value: e.target.value, dataPath: view.property }])}
                  placeholder={view.emptyMessage || 'Saisissez du contenu...'}
                  isReadOnly={false}
                />
              </div>
            );
          }

          if (!text || text.trim() === '') {
            return null;
          }
          return <SimpleTextBlock content={text} />;
        }

        case 'references': {
          const enrichedPropertyMap: Record<string, string> = {
            'dcterms:bibliographicCitation': 'bibliographicCitations',
            'dcterms:references': 'references',
            'dcterms:source': 'sources',
            'schema:review': 'reviews',
            'schema:documentation': 'documentations',
            'schema:associatedMedia': 'associatedMediaRefs',
          };

          const enrichedProperty = enrichedPropertyMap[view.property || ''];
          const resourceCache = itemDetails?.resourceCache || {};
          const rawRefs: any[] = Array.isArray(itemDetails?.[view.property || ''])
            ? itemDetails[view.property || '']
            : [];
          const expectedRefCount = getResourceIds(itemDetails, view.property || '').length;

          const enrichedById = new Map<string, any>();
          if (enrichedProperty && Array.isArray(itemDetails?.[enrichedProperty])) {
            itemDetails[enrichedProperty].forEach((ref: any) => {
              const refId = getReferenceResourceId(ref);
              if (refId != null) enrichedById.set(String(refId), ref);
            });
          }

          const resolveRawReference = (ref: any) => {
            const refId = getReferenceResourceId(ref);
            const enriched = refId != null ? enrichedById.get(String(refId)) : null;
            return resolveReferenceFromCache(enriched || ref, resourceCache);
          };

          let refs: any[];
          if (isEditing && formData?.[view.key] && Array.isArray(formData[view.key])) {
            const formIds = new Set(
              formData[view.key].map((item: any) => String(item.id || item['o:id'] || item.value_resource_id)),
            );
            const kept = rawRefs
              .filter((ref: any) => formIds.has(String(getReferenceResourceId(ref) ?? ref.value_resource_id)))
              .map(resolveRawReference)
              .filter(Boolean);
            const keptIds = new Set(kept.map((r: any) => String(r.id || r['o:id'])));
            const added = formData[view.key]
              .filter((item: any) => {
                const itemId = String(item.id || item['o:id'] || item.value_resource_id);
                return !keptIds.has(itemId);
              })
              .map((item: any) => resolveReferenceFromCache(item, resourceCache) || item);
            refs = [...kept, ...added];
          } else {
            refs = rawRefs.map(resolveRawReference).filter(Boolean);
          }

          const pendingRefCount = Math.max(0, expectedRefCount - refs.length);
          const isLoadingRefs = loadingViews && pendingRefCount > 0;

          const mediagraphies = refs.filter((ref: any) => ref?.type === 'mediagraphie' || ref?.mediagraphyType);
          const bibliographies = refs.filter((ref: any) => {
            if (mediagraphies.includes(ref)) return false;
            if (ref?.type === 'bibliographie' || ref?.template || ref?.class || ref?.resource_template_id) return true;
            if ((ref?.['o:id'] || ref?.id) && (ref?.['o:title'] || ref?.title)) return true;
            return false;
          });

          const hasContent = mediagraphies.length > 0 || bibliographies.length > 0 || isLoadingRefs;
          const canEdit = isEditing && view.editable !== false;

          if (!hasContent && !canEdit) {
            return null;
          }

          const refTemplateId = resolveViewTemplateId(view);

          return (
            <div className='space-y-6'>
              {isLoadingRefs && !canEdit && (
                <ReferenceLoadingSkeleton count={pendingRefCount} />
              )}
              {mediagraphies.length > 0 && (
                <div>
                  <h3 className='text-lg text-c5 font-semibold mb-4'>Médias</h3>
                  {canEdit ? (
                    <ItemsList
                      items={mediagraphies.map((ref: any) => mapReferenceToToolItem(ref, updatedResources))}
                      isEditing={canEdit}
                      userCreatedResourceIds={userCreatedResourceIds}
                      currentOmekaUserId={currentOmekaUserId}
                      isGlobalAdminEdit={isGlobalAdminEdit}
                      resourceTemplateId={refTemplateId}
                      onEdit={(id) => onEditResource?.(view.key, id, refTemplateId)}
                      onRemoveItem={onRemoveItem ? (id) => onRemoveItem(view.key, id) : undefined}
                    />
                  ) : (
                    <Mediagraphies items={mediagraphies} notitle />
                  )}
                </div>
              )}
              {bibliographies.length > 0 && (
                <div>
                  <h3 className='text-lg text-c5 font-semibold mb-4'>Bibliographies</h3>
                  {canEdit ? (
                    <ItemsList
                      items={bibliographies.map((ref: any) => mapReferenceToToolItem(ref, updatedResources))}
                      isEditing={canEdit}
                      userCreatedResourceIds={userCreatedResourceIds}
                      currentOmekaUserId={currentOmekaUserId}
                      isGlobalAdminEdit={isGlobalAdminEdit}
                      resourceTemplateId={refTemplateId}
                      onEdit={(id) => onEditResource?.(view.key, id, refTemplateId)}
                      onRemoveItem={onRemoveItem ? (id) => onRemoveItem(view.key, id) : undefined}
                    />
                  ) : (
                    <Bibliographies sections={[{ title: 'Bibliographies', bibliographies }]} notitle />
                  )}
                </div>
              )}
              {canEdit && (
                <ReferenceAddButtons
                  viewKey={view.key}
                  templateIds={view.resourceTemplateIds}
                  onLinkExisting={onLinkExisting}
                />
              )}
            </div>
          );
        }

        case 'categories': {
          if (!view.categories || view.categories.length === 0) {
            return null;
          }

          const canEdit = isEditing && view.editable !== false;

          if (!canEdit) {
            const hasAnyContent = view.categories.some((category) =>
              category.subcategories.some((sub) => {
                const values = getAllOmekaValues(itemDetails, sub.property);
                return values.length > 0 && values.some((v) => v.trim() !== '');
              }),
            );

            if (!hasAnyContent) {
              return null;
            }
          }

          const showCategoryTitle = view.categories.length > 1;

          return (
            <div className='flex flex-col gap-6'>
              {view.categories.map((category) => {
                if (!canEdit) {
                  const categoryHasContent = category.subcategories.some((sub) => {
                    const values = getAllOmekaValues(itemDetails, sub.property);
                    return values.length > 0 && values.some((v) => v.trim() !== '');
                  });
                  if (!categoryHasContent) return null;
                }

                return (
                  <div key={category.key} className='flex flex-col gap-4'>
                    {showCategoryTitle && <h2 className='text-xl font-semibold text-c6'>{category.title}</h2>}
                    <div className='flex flex-col gap-5'>
                      {category.subcategories.map((subcategory) => {
                        const allValues = getAllOmekaValues(itemDetails, subcategory.property);

                        const rawEditSource =
                          canEdit && formData?.[subcategory.property] !== undefined
                            ? formData[subcategory.property]
                            : itemDetails[subcategory.property];

                        let editValues: string[] = allValues;
                        if (canEdit && rawEditSource !== undefined) {
                          if (Array.isArray(rawEditSource)) {
                            editValues = rawEditSource.map((v: any) =>
                              typeof v === 'string' ? v : (v['@value'] ?? v['@id'] ?? ''),
                            );
                          } else if (typeof rawEditSource === 'string') {
                            editValues = [rawEditSource];
                          }
                        }

                        if (canEdit) {
                          const allowMultiple = subcategory.allowMultipleInputs !== false;
                          const displayValues = allowMultiple
                            ? editValues.length > 0
                              ? editValues
                              : ['']
                            : [editValues[0] ?? ''];

                          return (
                            <div key={subcategory.key} className='flex flex-col gap-2.5'>
                              <h3 className='text-c6 font-semibold text-base'>{subcategory.label}</h3>

                              {displayValues.map((value, index) => (
                                <div key={index} className='flex gap-2 items-center'>
                                  <div className='flex-1 min-w-0'>
                                  <AutoResizingField
                                      textareaProps={getAutoResizeTextareaProps({ size: 'sm' })}
                                    value={value}
                                    onChange={(e) => {
                                        if (allowMultiple) {
                                      const newValues = [...displayValues];
                                      newValues[index] = e.target.value;
                                      onItemsChange?.(subcategory.property, newValues);
                                        } else {
                                          onItemsChange?.(subcategory.property, [e.target.value]);
                                        }
                                    }}
                                    placeholder={`Saisissez ${subcategory.label.toLowerCase()}...`}
                                    isReadOnly={false}
                                  />
                                  </div>
                                  {allowMultiple && (displayValues.length > 1 || value.trim() !== '') && (
                                    <button
                                      type='button'
                                      className={inlineRemoveButtonClass}
                                      aria-label={`Retirer ${subcategory.label}`}
                                      onClick={() => {
                                        const newValues = displayValues.filter((_, i) => i !== index);
                                        onItemsChange?.(subcategory.property, newValues.length > 0 ? newValues : ['']);
                                      }}>
                                      <ModalCloseIcon />
                                    </button>
                                  )}
                                </div>
                              ))}

                              {allowMultiple && (
                                <button
                                  type='button'
                                  className={`w-fit ${outlineButtonClass}`}
                                  onClick={() => {
                                  onItemsChange?.(subcategory.property, [...displayValues, '']);
                                }}>
                                  <AddIcon size={14} className='text-c4' />
                                  {formatEditAddButtonLabel(subcategory.label)}
                                </button>
                              )}
                            </div>
                          );
                        }

                        if (allValues.length === 0 || allValues.every((v) => v.trim() === '')) {
                          return null;
                        }

                        const isUri = isUriProperty(itemDetails, subcategory.property);

                        return (
                          <div key={subcategory.key} className='flex flex-col gap-2.5'>
                            <h3 className='text-c6 font-semibold text-base'>{subcategory.label}</h3>
                            {allValues.map(
                              (val, i) =>
                                val.trim() !== '' && (
                                  <div key={i} className='bg-c2 rounded-xl p-6 border-2 border-c3'>
                                    {isUri ? (
                                      <a href={val} target='_blank' rel='noopener noreferrer' className='text-action text-sm leading-snug hover:underline break-all'>
                                        {val}
                                      </a>
                                    ) : (
                                      <p className='text-c5 text-sm leading-snug whitespace-pre-line'>{val}</p>
                                    )}
                                  </div>
                                ),
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        }

        case 'citations': {
          const citations = itemDetails?.citations || [];
          const canEditCitations = isEditing && view.editable !== false;
          const editItems = (formData?.[view.key] as any[]) ?? [];
          if (canEditCitations && onItemsChange) {
            return (
              <InlineCitationForm
                items={editItems}
                onChange={(items) => onItemsChange(view.key, items)}
              />
            );
          }
          return (
            <Citations
              citations={citations}
              loading={false}
              onTimeChange={onTimeChange ?? (() => {})}
            />
          );
        }

        case 'microresumes': {
          const microresumes = itemDetails?.microResumes || [];
          const canEditMicroresumes = isEditing && view.editable !== false;
          const editItems = (formData?.[view.key] as any[]) ?? [];
          if (canEditMicroresumes && onItemsChange) {
            return (
              <InlineMicroresumeForm
                items={editItems}
                onChange={(items) => onItemsChange(view.key, items)}
              />
            );
          }
          return (
            <Microresumes
              microresumes={microresumes}
              loading={false}
              onTimeChange={onTimeChange ?? (() => {})}
            />
          );
        }

        case 'custom': {
          if (!view.customRender) return null;
          return view.customRender(context);
        }

        case 'vocabGroup': {
          if (!view.vocabFields || view.vocabFields.length === 0) return null;
          return (
            <VocabGroupRenderer
              fields={view.vocabFields}
              itemDetails={itemDetails}
              formData={formData}
              isEditing={isEditing ?? false}
              onFieldChange={(property, value) => onItemsChange?.(property, Array.isArray(value) ? value : [value])}
            />
          );
        }

        default:
          return null;
      }
    },
  };
};

// ========================================
// Créer les ViewOptions à partir de la config
// ========================================

const createViewOptions = (views?: SimplifiedViewConfig[]): ViewOption[] => {
  if (!views) return [];
  return views.map((view) => createViewFromSimpleView(view));
};

// ========================================
// Fonction principale: Convertir SimplifiedDetailConfig en GenericDetailPageConfig
// ========================================

export const convertToGenericConfig = (config: SimplifiedDetailConfig): GenericDetailPageConfig => {
  // 1. Extraire les fields depuis la config
  const fields = extractFieldsFromConfig(config.fields);

  // 2. Créer les formFields pour le mode édition
  const formFields = config.formEnabled ? fields.filter((f) => f.editable !== false).map(fieldToFormField) : undefined;

  // 3. Créer les data fetchers (custom > Item Page engine > Omeka S N+1)
  const slowFetcher = createOmekaDataFetcher(config, fields);
  const slowProgressiveFetcher = createProgressiveOmekaDataFetcher(config, fields);
  const dataFetcher = config.customDataFetcher
    ?? (config.useItemPageEngine
      ? createItemPageDataFetcher(config, fields, slowFetcher)
      : slowFetcher);
  const progressiveDataFetcher = config.customDataFetcher
    ? undefined
    : config.useItemPageEngine
      ? createProgressiveItemPageDataFetcher(config, fields, slowProgressiveFetcher)
      : slowProgressiveFetcher;

  // 4. Créer les viewOptions
  const viewOptions = createViewOptions(config.views);

  return {
    // Data fetching
    dataFetcher,
    progressiveDataFetcher,

    // Smart recommendations (schema:isRelatedTo uniquement)
    smartRecommendations: config.smartRecommendations,

    // Composants (utiliser les custom si fournis)
    overviewComponent: config.customOverviewComponent ?? ((props: any) => {
      const onFieldChange = (property: string, value: any) => {
        const titleField = fields.find((f) => f.type === 'title');
        const urlField = fields.find((f) => f.type === 'url');

        if (property === titleField?.property && props.onTitleChange) {
          props.onTitleChange(value);
        } else if (property === urlField?.property && props.onLinkChange) {
          props.onLinkChange(value);
        }
      };

      const onAddResource = props.onAddPerson;
      const onResourcesSelected = props.onResourcesSelected;
      const contributorProperties = config.contributorButtons?.length
        ? [...new Set(config.contributorButtons.map((btn) => btn.property))]
        : undefined;

      return (
        <SimpleOverviewCard
          {...props}
          fields={fields}
          resourceType={config.resourceType}
          contributorProperties={contributorProperties}
          onFieldChange={onFieldChange}
          onAddResource={onAddResource}
          onResourcesSelected={onResourcesSelected}
        />
      );
    }),
    detailsComponent: config.customDetailsComponent ?? ((props: any) => {
      const onFieldChange = (property: string, value: any) => {
        const dateField = fields.find((f) => f.type === 'date');
        const descField = fields.find((f) => f.type === 'textarea');
        const percentField = fields.find((f) => f.type === 'percentage' || f.type === 'slider');
        const statusField = fields.find((f) => f.type === 'status');
        const urlField = fields.find((f) => f.type === 'url');

        if (property === dateField?.property && props.onDateChange) {
          props.onDateChange(value);
        } else if (property === descField?.property && props.onDescriptionChange) {
          props.onDescriptionChange(value);
        } else if (property === percentField?.property && props.onPercentageChange) {
          props.onPercentageChange(value);
        } else if (property === statusField?.property && props.onStatusChange) {
          props.onStatusChange(value);
        } else if (property === urlField?.property && props.onLinkChange) {
          props.onLinkChange(value);
        }
      };

      const onAddResource = props.onAddActant;

      return <SimpleDetailsCard {...props} fields={fields} resourceType={config.resourceType} onFieldChange={onFieldChange} onAddResource={onAddResource} />;
    }),
    overviewSkeleton: config.customOverviewSkeleton ?? SimpleOverviewSkeleton,
    detailsSkeleton: config.customDetailsSkeleton ?? SimpleDetailsSkeleton,

    // Mappers de props (utiliser les custom si fournis)
    mapOverviewProps: config.customMapOverviewProps ?? ((itemDetails: any, currentVideoTime: number) => ({
      itemDetails,
      currentVideoTime,
      type: config.resourceType,
    })),

    mapDetailsProps: config.customMapDetailsProps ?? ((itemDetails: any) => ({
      itemDetails,
    })),

    // Mapper pour les recommandations (carousel "similaires")
    mapRecommendationProps: config.customMapRecommendationProps ?? (config.recommendationType
      ? (item: any) => {
          const actants = resolveRecommendationActants(item);
          const thumbnail =
            getResourceThumbnail(item) ||
            item.thumbnail ||
            item.thumbnailUrl ||
            item.picture ||
            null;
          return {
          id: item.id || item['o:id'],
            title: item.title || item.name || item['o:title'] || item['dcterms:title']?.[0]?.['@value'],
            type: item.type || config.recommendationType,
            url: item.url ?? item.externalLink ?? item.uri ?? null,
            thumbnail,
            actants,
            personnes: actants,
          };
        }
      : undefined),

    // Fetcher de recommandations custom
    fetchRecommendations: config.customRecommendationsFetcher,

    // Options de vue
    viewOptions,
    defaultView: config.defaultView,

    // Sections optionnelles
    showKeywords: Boolean(config.showKeywords),
    showRecommendations: Boolean(config.showRecommendations),
    showComments: Boolean(config.showComments),
    recommendationsTitle: config.recommendationsTitle,

    // Type
    type: config.resourceType,
    resourceType: config.resourceType,
    resourceLabel: config.resourceLabel,
    formOnly: isFormOnlyResourceType(config.resourceType),

    // Formulaire
    formEnabled: config.formEnabled ?? false,
    editSingleColumn: config.editSingleColumn ?? false,
    mediaUploadMode: config.mediaUploadMode ?? 'gallery',
    resourcePickerDisplay: config.resourcePickerDisplay ?? 'grid',
    contributorButtons: config.contributorButtons,
    resourceTemplateId: config.templateId,
    formFields,

    // Mapping viewKey → propriété Omeka S (hors citations / micro-résumés inline)
    viewKeyToProperty: config.views?.reduce((map, view) => {
      if (
        view.key &&
        view.property &&
        view.renderType !== 'citations' &&
        view.renderType !== 'microresumes'
      ) {
        map[view.key] = view.property;
      }
      return map;
    }, {} as Record<string, string>),

    inlineChildViews: buildInlineChildViewsFromConfig(config.views),

    // property_id des champs vocabGroup (Imaginaire de l'IA…) pour la sauvegarde via GenericEditPage
    vocabPropertyIds: config.views?.reduce((map, view) => {
      view.vocabFields?.forEach((f) => {
        if (f.propertyId) map[f.property] = f.propertyId;
      });
      return map;
    }, {} as Record<string, number>),

    pdfExport: isRecitPdfResourceType(config.resourceType)
      ? { fields, views: config.views ?? [] }
      : undefined,
  };
};

// ========================================
// Composant SimpleDetailPage
// ========================================

interface SimpleDetailPageProps {
  config: SimplifiedDetailConfig;
  itemId?: string;
}

// ========================================
// Résolution property_id Omeka (template + fallback API)
// ========================================

const omekaPropertyIdCache: Record<string, number> = {};

async function fetchOmekaPropertyId(term: string): Promise<number | null> {
  if (omekaPropertyIdCache[term]) return omekaPropertyIdCache[term];
  try {
    const res = await fetch(omekaApiUrl(`${API_BASE}properties?term=${encodeURIComponent(term)}`));
    if (!res.ok) return null;
    const props = await res.json();
    if (!Array.isArray(props)) return null;
    const match = props.find((p: { 'o:term'?: string }) => p['o:term'] === term) ?? props[0];
    const id = match?.['o:id'];
    if (typeof id === 'number') {
      omekaPropertyIdCache[term] = id;
      return id;
    }
  } catch (err) {
    console.warn('[resolveOmekaPropertyId] fetch failed for', term, err);
  }
  return null;
}

/** Select lié à des ressources Omeka (picker / item set), pas un choix statique (options + custom vocab). */
export function isLinkedResourceFormField(field: {
  type?: string;
  selectionConfig?: { templateId?: number; templateIds?: number[]; itemSetId?: number };
}): boolean {
  if (field.type !== 'selection' && field.type !== 'multiselection') return false;
  const sc = field.selectionConfig;
  return Boolean(sc?.templateId || sc?.templateIds?.length || sc?.itemSetId);
}

export async function resolveOmekaPropertyId(
  term: string,
  propMap: Record<string, number>,
  item: Record<string, unknown>,
): Promise<number | null> {
  if (propMap[term]) return propMap[term];
  const localName = term.split(':')[1];
  if (localName && propMap[localName]) return propMap[localName];
  const existing = item[term];
  if (Array.isArray(existing) && existing[0]?.property_id) return existing[0].property_id as number;
  if (OMEKA_PROPERTY_IDS[term]) return OMEKA_PROPERTY_IDS[term];
  return fetchOmekaPropertyId(term);
}

function normalizeResourceItems(value: unknown): { id?: number; 'o:id'?: number; value_resource_id?: number }[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'number') return [{ id: value }];
  return [];
}

function buildOmekaResourceLinks(items: { id?: number; 'o:id'?: number; value_resource_id?: number }[], propertyId: number) {
  return items
    .map((item) => item?.id ?? item?.['o:id'] ?? item?.value_resource_id)
    .filter((id): id is number => id != null)
    .map((resourceId) => ({
      type: 'resource' as const,
      property_id: propertyId,
      value_resource_id: Number(resourceId),
      is_public: true,
    }));
}

const URL_OMEKA_PROPERTIES = new Set(['bibo:uri', 'schema:url', 'DOAP:homepage', 'DOAP:repository', 'DOAP:bug-database']);

const LINKED_RESOURCE_RENDER_TYPES = new Set(['items', 'references', 'microresumes', 'citations']);

/**
 * Propage les valeurs saisies dans les vues « categories » (clés Omeka brutes, ex. DOAP:os)
 * vers les clés formulaire alias (ex. externalLink ← DOAP:homepage) avant sauvegarde.
 */
export function syncCategoryValuesToFormFields(
  data: Record<string, unknown>,
  formFields?: { key: string; type?: string; dataPath?: string }[],
): void {
  formFields?.forEach((field) => {
    const omekaProp = field.dataPath?.split('.')[0];
    if (!omekaProp || !omekaProp.includes(':')) return;
    const raw = data[omekaProp];
    if (!Array.isArray(raw)) return;
    const strings = raw
      .map((v: unknown) => {
        if (typeof v === 'string') return v;
        if (typeof v === 'object' && v != null) {
          const entry = v as { '@value'?: string; '@id'?: string };
          return entry['@id'] ?? entry['@value'] ?? '';
        }
        return '';
      })
      .map((s) => s.trim())
      .filter(Boolean);
    if (strings.length === 0) return;
    if (field.type === 'url') {
      data[field.key] = strings[0];
    } else if (field.type === 'text' || field.type === 'textarea') {
      data[field.key] = strings.join('\n');
    }
  });
}

export function isUrlOmekaProperty(
  omekaProperty: string,
  formKey?: string,
  fieldType?: string,
): boolean {
  return (
    URL_OMEKA_PROPERTIES.has(omekaProperty) ||
    fieldType === 'url' ||
    formKey === 'fullUrl' ||
    formKey === 'externalLink' ||
    formKey === 'url'
  );
}

/** Vues dont la propriété Omeka référence d'autres items (pas un champ texte / vocab). */
function isLinkedResourceView(view: { renderType?: string }): boolean {
  return LINKED_RESOURCE_RENDER_TYPES.has(view.renderType ?? '');
}

function buildLinkedResourceViewMaps(views?: { key?: string; property?: string; renderType?: string }[]) {
  const viewKeyToPropertyMap: Record<string, string> = {};
  views?.forEach((view) => {
    if (view.key && view.property && isLinkedResourceView(view)) {
      viewKeyToPropertyMap[view.key] = view.property;
    }
  });
  return {
    viewKeyToPropertyMap,
    linkedViewKeys: new Set(Object.keys(viewKeyToPropertyMap)),
    linkedOmekaProperties: new Set(Object.values(viewKeyToPropertyMap)),
  };
}

function isOmekaValueObjectArray(value: unknown[]): boolean {
  if (value.length === 0) return true;
  const first = value[0];
  if (typeof first === 'string') return false;
  if (typeof first !== 'object' || first == null) return false;
  const entry = first as Record<string, unknown>;
  return (
    entry['@value'] !== undefined &&
    entry.value_resource_id == null &&
    entry.id == null &&
    entry['o:id'] == null
  );
}

function buildOmekaValueEntries(
  value: unknown[],
  propertyId: number,
  omekaProperty: string,
  customVocabByProperty: Record<string, number>,
) {
  const vocabId = customVocabByProperty[omekaProperty];
  return (value as any[])
    .map((v: any) => {
      if (typeof v === 'object' && v?.property_id && v?.type && v?.['@value'] !== undefined) return v;
      const str = typeof v === 'string' ? v : String(v?.['@value'] ?? v?.value ?? '');
      if (!str.trim()) return null;
      return {
        type: v?.type ?? (vocabId ? `customvocab:${vocabId}` : 'literal'),
        property_id: v?.property_id ?? propertyId,
        '@value': str,
        is_public: v?.is_public ?? true,
      };
    })
    .filter(Boolean);
}

function isUrlOmekaField(
  formKey: string,
  omekaProperty: string,
  fieldTypeByKey: Record<string, FieldType>,
): boolean {
  return isUrlOmekaProperty(omekaProperty, formKey, fieldTypeByKey[formKey]);
}

// ========================================
// Fonction helper pour créer le handler de sauvegarde
// ========================================

/**
 * Crée un gestionnaire de sauvegarde compatible avec GenericDetailPage
 * qui gère la logique complexe de mapping des SimplifiedDetailConfig
 */
export const createHandleSave = (config: SimplifiedDetailConfig) => {
  const fields = extractFieldsFromConfig(config.fields);
  // Index: omekaProperty → customVocabId (for fields that store custom-vocab terms)
  const customVocabByProperty: Record<string, number> = {};
  fields.forEach((f) => {
    if (f.customVocabId) customVocabByProperty[f.property] = f.customVocabId;
  });
  const fieldTypeByKey: Record<string, FieldType> = {};
  fields.forEach((f) => {
    fieldTypeByKey[f.key] = f.type;
  });
  config.views?.forEach((view) => {
    view.vocabFields?.forEach((f) => {
      if (f.type === 'customVocab' && f.vocabId) {
        customVocabByProperty[f.property] = f.vocabId;
      }
    });
  });
  const vocabPropertyIds: Record<string, number> = {};
  config.views?.forEach((view) => {
    view.vocabFields?.forEach((f) => {
      if (f.propertyId) vocabPropertyIds[f.property] = f.propertyId;
    });
  });

  return async (data: any, itemId?: string | number): Promise<void> => {
    if (!itemId) {
      throw new Error('itemId est requis pour la sauvegarde');
    }

    try {
      // 1. Récupérer l'item existant (auth requise en dev local — cf. omekaApiUrl)
      const response = await fetch(omekaApiUrl(`${API_BASE}items/${itemId}`));
      if (!response.ok) {
        throw new Error(omekaAuthErrorMessage(response.status) || `Erreur ${response.status}: Item non trouvé`);
      }
      const itemData = await response.json();

      // 2. Récupérer le mapping des propriétés pour ce template (dynamique)
      const propMap = await getTemplatePropertiesMap(config.templateId);

      // 3. Construire le mapping clé → propriété Omeka S
      const keyToProperty: Record<string, string> = {
        title: 'dcterms:title',
        description: 'dcterms:description',
        date: 'dcterms:date',
        fullUrl: 'schema:url',
        keywords: 'jdc:hasConcept',
        percentage: 'schema:ratingValue',
      };

      // Ajouter les mappings depuis les fields de la config
      fields.forEach((field) => {
        keyToProperty[field.key] = field.property;
        if (
          !config.contributorButtons?.length &&
          field.type === 'resource' &&
          field.pickerVariant !== 'related' &&
          field.property !== 'schema:isRelatedTo'
        ) {
          keyToProperty['personnes'] = field.property;
          keyToProperty['actants'] = field.property;
        }
      });

      if (config.contributorButtons?.length) {
        const contributorProperty = [...new Set(config.contributorButtons.map((btn) => btn.property))][0];
        keyToProperty['personnes'] = contributorProperty;
        keyToProperty['actants'] = contributorProperty;
        config.contributorButtons.forEach((btn) => {
          keyToProperty[btn.property] = btn.property;
        });
      }

      // Ajouter les mappings depuis les vues (pour les categories et items)
      if (config.views) {
        config.views.forEach((view) => {
          if (view.key && view.property) {
            keyToProperty[view.key] = view.property;
          }
          // Pour les categories, mapper chaque subcategory
          if (view.categories) {
            view.categories.forEach((cat) => {
              cat.subcategories.forEach((sub) => {
                keyToProperty[sub.property] = sub.property;
                // Important: Mapper aussi la clé de la sous-catégorie vers la propriété
                if (sub.key) {
                  keyToProperty[sub.key] = sub.property;
                }
              });
            });
          }
          view.vocabFields?.forEach((f) => {
            keyToProperty[f.property] = f.property;
          });
        });
      }

      // 4. Préparer l'item mis à jour
      const updatedItem = { ...itemData };

      // Visibilité choisie dans la barre de sauvegarde ; à défaut, une sauvegarde explicite publie l'item.
      if (typeof data.__isPublic === 'boolean') {
        updatedItem['o:is_public'] = data.__isPublic;
      } else if (!data.__isAutoSave) {
        updatedItem['o:is_public'] = true;
      }

      // Sauvegarder les champs système
      const systemFields = ['o:media', 'o:site', 'o:item_set', 'o:owner', 'o:primary_media'];
      const originalSystemFields: Record<string, any> = {};
      systemFields.forEach((key) => {
        if (itemData[key] !== undefined) {
          originalSystemFields[key] = itemData[key];
        }
      });

      // Clés à ignorer (y compris vues inline citations / micro-résumés)
      const ignoredKeys = new Set([
        'mediaFiles',
        'mediaToDelete',
        'newMediaFiles',
        'resourceCache',
        'o:media',
        'o:site',
        'o:item_set',
        'o:owner',
        'o:id',
        'o:is_public',
        'o:resource_class',
        'o:resource_template',
        'o:thumbnail',
        'o:title',
        'o:created',
        'o:modified',
        'o:primary_media',
        '@context',
        '@id',
        '@type',
        'thumbnail_display_urls',
      ]);
      buildInlineChildViewsFromConfig(config.views).forEach((v) => ignoredKeys.add(v.viewKey));

      // Mapping viewKey → propriété Omeka (uniquement vues « ressources liées »)
      const { linkedViewKeys, linkedOmekaProperties } = buildLinkedResourceViewMaps(config.views);
      const writtenOmekaProperties = new Set<string>();

      // Propriété Omeka → clé formulaire préférée (keywords, genre, domaine…)
      const propertyToFormKey: Record<string, string> = {};
      Object.entries(keyToProperty).forEach(([formKey, property]) => {
        if (formKey.includes(':')) return;
        if (!propertyToFormKey[property]) {
          propertyToFormKey[property] = formKey;
        }
      });

      // 5a. Itemset + ressources liées (genre, domaine, mots-clés…) via clés formulaire
      for (const field of fields) {
        if (field.type !== 'itemset' && field.type !== 'resource') continue;
        const raw = data[field.key];
        if (raw === undefined || raw === null) continue;

        const omekaProperty = field.property;
        if (writtenOmekaProperties.has(omekaProperty)) continue;

        const items = normalizeResourceItems(raw);
        const propertyId =
          vocabPropertyIds[omekaProperty] ??
          (await resolveOmekaPropertyId(omekaProperty, propMap, updatedItem));
        if (!propertyId) {
          console.warn(`[handleSave] Property ID non trouvé pour: ${omekaProperty} (clé: ${field.key})`);
          continue;
        }

        updatedItem[omekaProperty] = items.length === 0 ? [] : buildOmekaResourceLinks(items, propertyId);
        writtenOmekaProperties.add(omekaProperty);
      }

      syncCategoryValuesToFormFields(data, fields.map((f) => ({ key: f.key, type: f.type, dataPath: f.property })));

      // 5b. Autres champs
      for (const [key, value] of Object.entries(data)) {
        if (ignoredKeys.has(key) || key.startsWith('__') || value === undefined || value === null) {
          continue;
        }

        // Ne pas réappliquer une propriété Omeka brute si la clé formulaire porte la valeur à jour
        if (key.includes(':')) {
          const preferredKey = propertyToFormKey[key];
          if (preferredKey && preferredKey !== key && data[preferredKey] !== undefined) {
            continue;
          }
        }

        // Trouver la propriété Omeka S correspondante
        const omekaProperty = keyToProperty[key] || key;

        const isFormResourceKey = !key.includes(':') && Boolean(keyToProperty[key]) && keyToProperty[key] !== key;
        const isLinkedResourceArray =
          Array.isArray(value) &&
          (linkedViewKeys.has(key) ||
            linkedOmekaProperties.has(key) ||
            isFormResourceKey ||
            (value.length > 0 &&
              (value[0].id || value[0]['o:id'] || value[0].value_resource_id)));

        if (isLinkedResourceArray) {
          if (writtenOmekaProperties.has(omekaProperty)) {
            continue;
          }

          const propertyId =
          vocabPropertyIds[omekaProperty] ??
          (await resolveOmekaPropertyId(omekaProperty, propMap, updatedItem));
        if (!propertyId) {
          console.warn(`[handleSave] Property ID non trouvé pour: ${omekaProperty} (clé: ${key})`);
            continue;
          }

          updatedItem[omekaProperty] =
            value.length === 0
              ? []
              : buildOmekaResourceLinks(value, propertyId);
          writtenOmekaProperties.add(omekaProperty);
          continue;
        }

        const propertyId =
          vocabPropertyIds[omekaProperty] ??
          (await resolveOmekaPropertyId(omekaProperty, propMap, updatedItem));

        if (!propertyId) {
          console.warn(`[handleSave] Property ID non trouvé pour: ${omekaProperty} (clé: ${key})`);
          continue;
        }

        // Traiter selon le type de valeur
        if (typeof value === 'string' || typeof value === 'number') {
          const strValue = String(value).trim();

          if (isUrlOmekaField(key, omekaProperty, fieldTypeByKey)) {
            updatedItem[omekaProperty] =
              strValue === ''
                ? []
                : [
                    {
                      type: 'uri',
                      property_id: propertyId,
                      '@id': strValue,
                      is_public: true,
                    },
                  ];
            writtenOmekaProperties.add(omekaProperty);
            continue;
          }

          const vocabId = customVocabByProperty[omekaProperty];
          updatedItem[omekaProperty] = [
            {
              type: vocabId ? `customvocab:${vocabId}` : 'literal',
              property_id: propertyId,
              '@value': strValue,
              is_public: true,
            },
          ];
        } else if (Array.isArray(value)) {
          if (value.length === 0) {
            updatedItem[omekaProperty] = [];
            writtenOmekaProperties.add(omekaProperty);
          } else if (typeof value[0] === 'string') {
            // Tableau de strings (categories)
            const nonEmptyValues = value.filter((v: string) => v && v.trim() !== '');
            const isUrlField = isUrlOmekaField(key, omekaProperty, fieldTypeByKey);
            if (nonEmptyValues.length > 0) {
              updatedItem[omekaProperty] = nonEmptyValues.map((v: string) =>
                isUrlField
                  ? { type: 'uri', property_id: propertyId, '@id': v.trim(), is_public: true }
                  : { type: 'literal', property_id: propertyId, '@value': v, is_public: true },
              );
            } else {
              updatedItem[omekaProperty] = [];
            }
            writtenOmekaProperties.add(omekaProperty);
          } else if (value[0].id || value[0]['o:id'] || value[0].value_resource_id) {
            // Tableau de ressources liées (personnes, projets, etc.)
            // Supporte les formats: {id}, {o:id}, {value_resource_id} (format Omeka brut)
            const resourceIds = value.map((item: any) => item.id || item['o:id'] || item.value_resource_id);
            updatedItem[omekaProperty] = resourceIds.filter(Boolean).map((resourceId: number) => ({
              type: 'resource',
              property_id: propertyId,
              value_resource_id: resourceId,
              is_public: true,
            }));
            writtenOmekaProperties.add(omekaProperty);
          } else if (isOmekaValueObjectArray(value)) {
            updatedItem[omekaProperty] = buildOmekaValueEntries(value, propertyId, omekaProperty, customVocabByProperty);
            writtenOmekaProperties.add(omekaProperty);
          }
        }
      }

      // 6. Restaurer les champs système
      Object.entries(originalSystemFields).forEach(([key, value]) => {
        updatedItem[key] = value;
      });

      const contributorProperty = config.contributorButtons?.[0]?.property;
      if (contributorProperty === 'dcterms:creator' && writtenOmekaProperties.has('dcterms:creator')) {
        updatedItem['schema:agent'] = [];
      }

      // 7. Sauvegarder
      const url = omekaApiUrl(`${API_BASE}items/${itemId}`);
      const saveResponse = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedItem),
      });

      if (!saveResponse.ok) {
        const errorData = await saveResponse.json();
        throw new Error(errorData.errors?.[0]?.message || 'Erreur lors de la sauvegarde');
      }

      await saveResponse.json();

      // 8. Gérer les médias (ordre, upload, suppression)
      if (data.mediaOrder && Array.isArray(data.mediaOrder)) {
        const mediaErrors = await persistMediaGallery(itemId, {
          mediaToDelete: Array.isArray(data.mediaToDelete) ? data.mediaToDelete : [],
          mediaOrder: data.mediaOrder,
          mediaFiles: [],
          youtubeUrls: [],
        });
        if (mediaErrors.length > 0) {
          console.warn('[handleSave] Erreurs médias:', mediaErrors);
        }
      } else {
      const mediaErrors: string[] = [];

      if (data.mediaToDelete && Array.isArray(data.mediaToDelete)) {
        for (const mediaId of data.mediaToDelete) {
          const deleted = await deleteMedia(mediaId);
          if (!deleted) {
            mediaErrors.push(`Erreur suppression média #${mediaId}`);
          }
        }
      }

      const mediaFilesToUpload = data.mediaFiles || data.newMediaFiles || [];
      if (Array.isArray(mediaFilesToUpload) && mediaFilesToUpload.length > 0) {
        for (const file of mediaFilesToUpload) {
          const actualFile = file.file || file;
          if (actualFile instanceof File) {
            const uploaded = await uploadMedia(actualFile, String(itemId));
            if (!uploaded) {
              mediaErrors.push(`Erreur upload ${actualFile.name}`);
            }
          }
        }
      }

        const youtubeUrlsToCreate: string[] = data.youtubeUrls || [];
        for (const ytUrl of youtubeUrlsToCreate) {
          const youtubeId = await createYoutubeMediaReturningId(ytUrl, itemId);
          if (!youtubeId) {
            mediaErrors.push(`Erreur ajout YouTube ${ytUrl}`);
          }
        }

      if (mediaErrors.length > 0) {
        console.warn('[handleSave] Erreurs médias:', mediaErrors);
      }
      }

      const inlineViews = buildInlineChildViewsFromConfig(config.views);
      if (inlineViews.length > 0) {
        await persistInlineChildViews(itemId, config.templateId, inlineViews, data);
      }

      invalidateItemPageCache(itemId);
    } catch (err) {
      console.error('[handleSave] Erreur:', err);
      throw err;
    }
  };
};

export const SimpleDetailPage: React.FC<SimpleDetailPageProps> = ({ config, itemId }) => {
  const fullConfig = React.useMemo(() => convertToGenericConfig(config), [config]);
  const handleSave = React.useMemo(() => createHandleSave(config), [config]);

  // Adapter la signature de handleSave pour qu'elle corresponde à celle attendue par GenericDetailPage
  // GenericDetailPage passe (data) mais createHandleSave retourne une fonction qui attend (data, itemId)
  // Cependant, dans SimpleDetailPage, itemId est dans les props.
  const handleSaveAdapter = async (data: any) => {
    if (itemId) {
      await handleSave(data, itemId);
    }
  };

  return <GenericDetailPage config={fullConfig} itemId={itemId} onSave={handleSaveAdapter} />;
};

export default SimpleDetailPage;
