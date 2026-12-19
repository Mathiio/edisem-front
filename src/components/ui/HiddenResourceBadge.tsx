import React from 'react';
import { EyeSlashIcon } from '@/components/ui/icons';

/** Badge pour un item masqué du site (o:is_public = false), visible seulement des éditeurs connectés. */
export const HiddenResourceBadge: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    title='Masqué du site, visible seulement en mode édition'
    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-c3 bg-c2 text-xs font-medium text-c5 ${className}`}>
    <EyeSlashIcon size={12} />
    Masqué
  </span>
);
