'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  Save,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCms } from '@/lib/site-web/cms-context';
import { heroSlideStore, useStoreValue } from './editor-ui-store';
import {
  resolveFramerHeroConfig,
  type HeroFramerSlide,
  type HeroSlideButton,
  type HeroTransitionType,
} from '@/web/pixiatech/sections/hero-framer-types';

interface HeroFramerManagerDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const HeroFramerManagerDrawer: React.FC<HeroFramerManagerDrawerProps> = ({ open, onClose }) => {
  const { isAdmin, pages, currentLang, updateSectionField, saveCurrentPage, uploadMedia } = useCms();
  const cmsHero = (pages['home']?.sections?.hero || {}) as Record<string, unknown>;
  const activeIndex = useStoreValue(heroSlideStore);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadTarget = useRef<{ slideIndex: number; field: 'bgImage' | 'bgImageMobile' | 'cardImage' | 'cardImageMobile' } | null>(null);

  const config = useMemo(() => resolveFramerHeroConfig(cmsHero), [cmsHero]);
  const slides = config.slides;
  const safeIndex = slides.length > 0 ? Math.min(Math.max(0, activeIndex), slides.length - 1) : 0;
  const activeSlide = slides[safeIndex];

  if (!open || !isAdmin) return null;

  const commitSlides = (nextSlides: HeroFramerSlide[]) => {
    updateSectionField('hero', 'slides', nextSlides);
  };

  const updateSlideAt = (idx: number, patch: Partial<HeroFramerSlide>) => {
    const targetSlide = slides[idx];
    const next = slides.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    commitSlides(next);

    if (targetSlide && (patch.bgImage !== undefined || patch.bgImageMobile !== undefined || patch.cardImage !== undefined || patch.cardImageMobile !== undefined)) {
      const prevEls = (cmsHero._elements as Record<string, Record<string, unknown>> | undefined) || {};
      const nextEls = { ...prevEls };
      let changed = false;
      if (patch.bgImage !== undefined || patch.bgImageMobile !== undefined) {
        const k = `slide_${targetSlide.id}_bgImage`;
        if (nextEls[k]?.src) {
          const rest = { ...nextEls[k] };
          delete rest.src;
          nextEls[k] = rest;
          changed = true;
        }
      }
      if (patch.cardImage !== undefined || patch.cardImageMobile !== undefined) {
        const k = `slide_${targetSlide.id}_cardImage`;
        if (nextEls[k]?.src) {
          const rest = { ...nextEls[k] };
          delete rest.src;
          nextEls[k] = rest;
          changed = true;
        }
      }
      if (changed) {
        updateSectionField('hero', '_elements', nextEls);
      }
    }
  };

  const handleAddSlide = () => {
    const newId = `slide-${Date.now().toString(36)}`;
    const newSlide: HeroFramerSlide = {
      id: newId,
      variant: 'split-card',
      eyebrow: `0${slides.length + 1} / PIXIATECH`,
      title: 'Nouvelle présentation LED',
      subtitle: 'Description courte du projet ou de la solution.',
      bgImage: activeSlide?.bgImage || '',
      cardImage: activeSlide?.cardImage || activeSlide?.bgImage || '',
      bgPosition: '50% 50%',
      bgFit: 'cover',
      cardImagePosition: '50% 50%',
      cardImageFit: 'cover',
      overlayOpacity: 35,
      cardRadius: 28,
      buttons: [{ id: `btn-${Date.now().toString(36)}`, label: 'Découvrir', href: '/web/products', target: '_self' }],
    };
    const next = [...slides, newSlide];
    commitSlides(next);
    heroSlideStore.set(next.length - 1);
  };

  const handleDuplicateSlide = (idx: number) => {
    const src = slides[idx];
    if (!src) return;
    const copy: HeroFramerSlide = {
      ...JSON.parse(JSON.stringify(src)),
      id: `slide-${Date.now().toString(36)}`,
      title: `${src.title} (copie)`,
    };
    const next = [...slides.slice(0, idx + 1), copy, ...slides.slice(idx + 1)];
    commitSlides(next);
    heroSlideStore.set(idx + 1);
  };

  const handleDeleteSlide = (idx: number) => {
    if (slides.length <= 1) return;
    if (!window.confirm('Êtes-vous sûr de vouloir supprimer ce slide ?')) return;
    const next = slides.filter((_, i) => i !== idx);
    commitSlides(next);
    heroSlideStore.set(Math.max(0, Math.min(safeIndex, next.length - 1)));
  };

  const handleMoveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitSlides(next);
    heroSlideStore.set(target);
  };

  const handleAddButton = (slideIdx: number) => {
    const slide = slides[slideIdx];
    if (!slide) return;
    const nextBtns: HeroSlideButton[] = [
      ...(slide.buttons || []),
      { id: `btn-${Date.now().toString(36)}`, label: 'Nouveau bouton', href: '/web/contact', target: '_self' },
    ];
    updateSlideAt(slideIdx, { buttons: nextBtns });
  };

  const handleUpdateButton = (slideIdx: number, btnIdx: number, patch: Partial<HeroSlideButton>) => {
    const slide = slides[slideIdx];
    if (!slide) return;
    const nextBtns = (slide.buttons || []).map((b, i) => (i === btnIdx ? { ...b, ...patch } : b));
    updateSlideAt(slideIdx, { buttons: nextBtns });
  };

  const handleDeleteButton = (slideIdx: number, btnIdx: number) => {
    const slide = slides[slideIdx];
    if (!slide) return;
    if (!window.confirm('Êtes-vous sûr de vouloir supprimer ce bouton ?')) return;
    const nextBtns = (slide.buttons || []).filter((_, i) => i !== btnIdx);
    updateSlideAt(slideIdx, { buttons: nextBtns });
  };

  const triggerUpload = (slideIndex: number, field: 'bgImage' | 'bgImageMobile' | 'cardImage' | 'cardImageMobile') => {
    pendingUploadTarget.current = { slideIndex, field };
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = pendingUploadTarget.current;
    e.target.value = '';
    if (!file || !target) return;
    setUploadingField(`${target.slideIndex}:${target.field}`);
    try {
      const url = await uploadMedia(file);
      if (url) updateSlideAt(target.slideIndex, { [target.field]: url });
    } finally {
      setUploadingField(null);
      pendingUploadTarget.current = null;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveCurrentPage();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-cms-ui="true"
      style={{
        position: 'fixed',
        top: 52,
        right: 12,
        bottom: 12,
        width: 'min(440px, calc(100vw - 24px))',
        zIndex: 99990,
        backgroundColor: '#111110',
        color: '#f5f4f0',
        border: '1px solid #2b2b28',
        borderRadius: 16,
        boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <input ref={fileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleFileChange} />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#2b2b28] bg-[#161614]">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#ff9900]" />
          <span className="text-xs font-bold uppercase tracking-wider">Gestion Hero & Slides</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ff9900] text-[#080808] text-[11px] font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9a9a94] hover:text-white hover:bg-[#232320] cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* Global Hero settings */}
        <div className="p-3 rounded-xl bg-[#181816] border border-[#2b2b28] space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9a9a94]">
            Apparence & Navigation générale
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-[#9a9a94]">Transition</span>
              <select
                value={config.transitionType}
                onChange={(e) => updateSectionField('hero', 'transitionType', e.target.value as HeroTransitionType)}
                className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
              >
                <option value="slide">Glissement (Slide)</option>
                <option value="fade">Fondu (Fade)</option>
                <option value="zoom">Zoom doux</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-[#9a9a94]">Durée (ms)</span>
              <input
                type="number"
                min={150}
                max={2000}
                step={50}
                value={config.transitionDuration}
                onChange={(e) => updateSectionField('hero', 'transitionDuration', Number(e.target.value) || 550)}
                className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
              />
            </label>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoplay}
                onChange={(e) => updateSectionField('hero', 'autoplay', e.target.checked)}
              />
              <span>Défilement automatique</span>
            </label>
            {config.autoplay && (
              <input
                type="number"
                min={1500}
                max={20000}
                step={500}
                value={config.autoplayDelay}
                onChange={(e) => updateSectionField('hero', 'autoplayDelay', Number(e.target.value) || 6000)}
                className="w-24 bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1 text-white text-right"
                title="Délai (ms)"
              />
            )}
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-[#9a9a94]">Dégradé de fond Hero (optionnel, CSS)</span>
            <input
              type="text"
              placeholder="ex: linear-gradient(135deg, #080808, #1c1917)"
              value={typeof cmsHero.bgGradient === 'string' ? cmsHero.bgGradient : ''}
              onChange={(e) => updateSectionField('hero', 'bgGradient', e.target.value)}
              className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
            />
          </label>
        </div>

        {/* Slides list */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#9a9a94]">
              Slides ({slides.length})
            </span>
            <button
              type="button"
              onClick={handleAddSlide}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#232320] hover:bg-[#2f2f2b] text-white text-[11px] font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajouter un slide</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {slides.map((s, idx) => {
              const isSelected = idx === safeIndex;
              return (
                <div
                  key={s.id}
                  onClick={() => heroSlideStore.set(idx)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#211d15] border-[#ff9900]/70 text-white'
                      : 'bg-[#181816] border-[#2b2b28] text-[#c7c7c0] hover:border-[#444]'
                  }`}
                >
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0e0e0d]">
                      0{idx + 1}
                    </span>
                    <span className="truncate font-medium">{s.title || 'Sans titre'}</span>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleMoveSlide(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded hover:bg-[#2b2b28] disabled:opacity-30 cursor-pointer"
                      title="Monter"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveSlide(idx, 1)}
                      disabled={idx === slides.length - 1}
                      className="p-1 rounded hover:bg-[#2b2b28] disabled:opacity-30 cursor-pointer"
                      title="Descendre"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSlideAt(idx, { hidden: !s.hidden })}
                      className="p-1 rounded hover:bg-[#2b2b28] cursor-pointer"
                      title={s.hidden ? 'Afficher' : 'Masquer'}
                    >
                      {s.hidden ? <EyeOff className="w-3 h-3 text-amber-400" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateSlide(idx)}
                      className="p-1 rounded hover:bg-[#2b2b28] cursor-pointer"
                      title="Dupliquer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSlide(idx)}
                      disabled={slides.length <= 1}
                      className="p-1 rounded hover:bg-red-900/40 text-red-400 disabled:opacity-30 cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Slide Editor */}
        {activeSlide && (
          <div className="p-3 rounded-xl bg-[#181816] border border-[#2b2b28] space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#ff9900]">
              Édition du slide 0{safeIndex + 1}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] text-[#9a9a94]">Style de carte</span>
                <select
                  value={activeSlide.variant || 'split-card'}
                  onChange={(e) => updateSlideAt(safeIndex, { variant: e.target.value as 'split-card' | 'editorial' })}
                  className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
                >
                  <option value="split-card">Visuel + Cartouche</option>
                  <option value="editorial">Éditorial minimaliste</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] text-[#9a9a94]">Arrondi carte (px)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={activeSlide.cardRadius ?? 28}
                  onChange={(e) => updateSlideAt(safeIndex, { cardRadius: Number(e.target.value) || 0 })}
                  className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-[#9a9a94]">Sur-titre / Badge</span>
              <input
                type="text"
                value={activeSlide.eyebrow || ''}
                onChange={(e) => updateSlideAt(safeIndex, { eyebrow: e.target.value })}
                className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-[#9a9a94]">Titre</span>
              <textarea
                rows={2}
                value={activeSlide.title || ''}
                onChange={(e) => updateSlideAt(safeIndex, { title: e.target.value })}
                className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-[#9a9a94]">Sous-titre</span>
              <input
                type="text"
                value={activeSlide.subtitle || ''}
                onChange={(e) => updateSlideAt(safeIndex, { subtitle: e.target.value })}
                className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1.5 text-white"
              />
            </label>

            {/* Background Image Desktop + Mobile */}
            <div className="pt-2 border-t border-[#2b2b28] space-y-2">
              <div className="text-[10px] font-bold uppercase text-[#9a9a94] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Arrière-plan (Desktop & Mobile)</span>
              </div>
              {(['bgImage', 'bgImageMobile'] as const).map((field) => (
                <div key={field} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder={field === 'bgImage' ? 'URL image fond Desktop' : 'URL image fond Mobile (optionnel)'}
                    value={activeSlide[field] || ''}
                    onChange={(e) => updateSlideAt(safeIndex, { [field]: e.target.value })}
                    className="flex-1 bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1 text-white"
                  />
                  <button
                    type="button"
                    onClick={() => triggerUpload(safeIndex, field)}
                    className="px-2 py-1 rounded bg-[#232320] hover:bg-[#333] text-white cursor-pointer"
                    title="Téléverser"
                  >
                    <Upload className="w-3.5 h-3.5" />
                  </button>
                  {activeSlide[field] && (
                    <button
                      type="button"
                      onClick={() => updateSlideAt(safeIndex, { [field]: '' })}
                      className="px-2 py-1 rounded bg-[#232320] hover:bg-red-900/40 text-red-400 cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#9a9a94]">Point focal</span>
                  <input
                    type="text"
                    value={activeSlide.bgPosition || '50% 50%'}
                    onChange={(e) => updateSlideAt(safeIndex, { bgPosition: e.target.value })}
                    className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1 text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#9a9a94]">Recadrage</span>
                  <select
                    value={activeSlide.bgFit || 'cover'}
                    onChange={(e) => updateSlideAt(safeIndex, { bgFit: e.target.value as 'cover' | 'contain' })}
                    className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1 text-white"
                  >
                    <option value="cover">Cover</option>
                    <option value="contain">Contain</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#9a9a94]">Voile (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={activeSlide.overlayOpacity ?? 35}
                    onChange={(e) => updateSlideAt(safeIndex, { overlayOpacity: Number(e.target.value) || 0 })}
                    className="bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1 text-white"
                  />
                </label>
              </div>
            </div>

            {/* Card Image Desktop + Mobile */}
            <div className="pt-2 border-t border-[#2b2b28] space-y-2">
              <div className="text-[10px] font-bold uppercase text-[#9a9a94]">Visuel de la carte (Desktop & Mobile)</div>
              {(['cardImage', 'cardImageMobile'] as const).map((field) => (
                <div key={field} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder={field === 'cardImage' ? 'URL image carte Desktop' : 'URL image carte Mobile (optionnel)'}
                    value={activeSlide[field] || ''}
                    onChange={(e) => updateSlideAt(safeIndex, { [field]: e.target.value })}
                    className="flex-1 bg-[#0e0e0d] border border-[#2b2b28] rounded px-2 py-1 text-white"
                  />
                  <button
                    type="button"
                    onClick={() => triggerUpload(safeIndex, field)}
                    className="px-2 py-1 rounded bg-[#232320] hover:bg-[#333] text-white cursor-pointer"
                    title="Téléverser"
                  >
                    <Upload className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {uploadingField && <div className="text-[10px] text-[#ff9900]">Téléversement en cours…</div>}
            </div>

            {/* Slide Buttons */}
            <div className="pt-2 border-t border-[#2b2b28] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-[#9a9a94]">Boutons ({(activeSlide.buttons || []).length})</span>
                <button
                  type="button"
                  onClick={() => handleAddButton(safeIndex)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#232320] hover:bg-[#333] text-white text-[10px] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Ajouter</span>
                </button>
              </div>
              {(activeSlide.buttons || []).map((b, bIdx) => (
                <div key={b.id} className="p-2 rounded bg-[#0e0e0d] border border-[#2b2b28] space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={b.label}
                      onChange={(e) => handleUpdateButton(safeIndex, bIdx, { label: e.target.value })}
                      placeholder="Libellé"
                      className="flex-1 bg-[#181816] border border-[#2b2b28] rounded px-2 py-1 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateButton(safeIndex, bIdx, { hidden: !b.hidden })}
                      className="p-1 rounded hover:bg-[#232320] cursor-pointer"
                      title={b.hidden ? 'Afficher' : 'Masquer'}
                    >
                      {b.hidden ? <EyeOff className="w-3 h-3 text-amber-400" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteButton(safeIndex, bIdx)}
                      className="p-1 rounded hover:bg-red-900/40 text-red-400 cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={b.href}
                      onChange={(e) => handleUpdateButton(safeIndex, bIdx, { href: e.target.value })}
                      placeholder="URL (ex: /web/products ou #markets)"
                      className="flex-1 bg-[#181816] border border-[#2b2b28] rounded px-2 py-1 text-white"
                    />
                    <select
                      value={b.target || '_self'}
                      onChange={(e) => handleUpdateButton(safeIndex, bIdx, { target: e.target.value as '_self' | '_blank' })}
                      className="bg-[#181816] border border-[#2b2b28] rounded px-1.5 py-1 text-white"
                    >
                      <option value="_self">Même onglet</option>
                      <option value="_blank">Nouvel onglet</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
