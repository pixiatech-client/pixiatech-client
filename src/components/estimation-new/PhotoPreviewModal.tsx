'use client';

import {ImageOff} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {SiteAttachment} from '@/lib/estimation-new/types/estimation';
import {Modal} from './Modal';

interface PhotoPreviewModalProps {
  preview: {
    attachment: SiteAttachment;
    dossierNumber: string;
    clientLabel: string;
  } | null;
  headingPrefix?: string;
  onClose: () => void;
}

export function PhotoPreviewModal({
  preview,
  headingPrefix = 'Photo du site',
  onClose,
}: PhotoPreviewModalProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [preview?.attachment.url]);

  if (!preview) return null;

  return (
    <Modal
      open={Boolean(preview)}
      onClose={onClose}
      title={`${headingPrefix} — ${preview.dossierNumber}`}
      subtitle={`${preview.clientLabel} · ${preview.attachment.fileName}`}
      size="lg"
    >
      <div className="space-y-3">
        <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-slate-100 dark:bg-black/50">
          {failed ? (
            <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 text-[var(--muted)]">
              <ImageOff className="h-8 w-8" />
              <p className="text-sm font-medium text-[var(--ink)]">Aperçu indisponible</p>
              <p className="text-xs">{preview.attachment.fileName}</p>
            </div>
          ) : (
            <img
              src={preview.attachment.url}
              alt={preview.attachment.caption || `Photo du site ${preview.dossierNumber}`}
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
              className="max-h-[65vh] w-full object-contain"
            />
          )}
        </div>
        {preview.attachment.caption && (
          <p className="text-sm text-[var(--ink-soft)]">{preview.attachment.caption}</p>
        )}
      </div>
    </Modal>
  );
}
