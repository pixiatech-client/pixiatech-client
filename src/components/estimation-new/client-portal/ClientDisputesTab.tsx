'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Plus,
  Send,
} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import type {Estimation} from '@/lib/estimation-new/types/estimation';
import {formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {getDisplayPrimaryRef} from '@/lib/estimation-new/shared/orderRules';
import {Modal} from '../Modal';
import {
  DISPUTE_CATEGORY_LABELS,
  DISPUTE_STATUS_LABELS,
  type ClientDispute,
  type ClientLocale,
} from './types';

interface ClientDisputesTabProps {
  disputes: ClientDispute[];
  locale: ClientLocale;
  onOpenNewDispute: () => void;
}

export function ClientDisputesTab({
  disputes,
  locale,
  onOpenNewDispute,
}: ClientDisputesTabProps) {
  const tr3 = (fr: string, en: string, zh: string) =>
    locale === 'zh' ? zh : locale === 'en' ? en : fr;
  const totalCount = disputes.length;
  const inProgressCount = disputes.filter((d) => d.status !== 'resolu').length;
  const resolvedCount = disputes.filter((d) => d.status === 'resolu').length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
              {tr3('Litiges & Réclamations', 'Disputes & Claims', '争议与理赔')}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              {tr3(
                'Suivez vos dossiers de SAV, retards de livraison ou demandes de vérification.',
                'Track your after-sales claims, delivery issues, or billing inquiries.',
                '跟踪您的售后申请、交付异常或账单核验记录。',
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNewDispute}
          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
        >
          <Plus className="h-3.5 w-3.5" />
          {tr3('Ouvrir une nouvelle réclamation', 'Open new claim', '提交新申诉')}
        </button>
      </section>

      {/* 3 KPI Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Total Réclamations', 'Total Claims', '申诉总数')}
            </span>
            <FileWarning className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {totalCount}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Dossiers en traitement', 'In Progress', '处理中')}
            </span>
            <Clock className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {inProgressCount}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Litiges résolus', 'Resolved', '已解决')}
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {resolvedCount}
          </p>
        </div>
      </section>

      {/* Disputes list */}
      <section className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
        {disputes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line-strong)] px-4 py-12 text-center">
            <AlertTriangle className="h-8 w-8 text-[var(--muted)] opacity-60" />
            <p className="mt-3 text-sm font-medium text-[var(--ink)]">
              {tr3('Aucun litige en cours', 'No open disputes', '当前无争议记录')}
            </p>
            <p className="mt-1 max-w-sm text-xs text-[var(--muted)]">
              {tr3(
                'En cas d’anomalie sur une livraison, un écran LED ou une facture, ouvrez un dossier ici.',
                'If you encounter an issue with a delivery, LED screen, or invoice, submit a claim here.',
                '如遇交付、LED 屏幕或发票异常，可在此提交申诉。',
              )}
            </p>
          </div>
        ) : (
          disputes.map((dispute) => (
            <article
              key={dispute.id}
              className="rounded-xl border border-[var(--line)] bg-slate-900/[0.015] p-4 text-xs dark:bg-white/[0.02]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--ink)]">
                      {dispute.reference}
                    </span>
                    <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-soft)]">
                      {dispute.orderRef}
                    </span>
                    <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] text-[var(--muted)]">
                      {DISPUTE_CATEGORY_LABELS[dispute.category]}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">{dispute.subject}</h3>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                    dispute.status === 'resolu'
                      ? 'border border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : dispute.status === 'en_cours'
                        ? 'border border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                        : 'border border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {DISPUTE_STATUS_LABELS[dispute.status]}
                </span>
              </div>
              <p className="mt-2 leading-relaxed text-[var(--ink-soft)]">{dispute.description}</p>
              <p className="mt-2 text-[10.5px] text-[var(--muted)]">
                {tr3('Ouvert le', 'Opened on', '发起于')} {formatDateTime(dispute.createdAt)}
              </p>
            </article>
          ))
        )}
      </section>
    </div>
  );
}

interface OpenDisputeModalProps {
  open: boolean;
  onClose: () => void;
  allRecords: Estimation[];
  initialEstimation?: Estimation | null;
  locale: ClientLocale;
  onCreate: (payload: {
    estimation?: Estimation;
    orderRef: string;
    category: ClientDispute['category'];
    subject: string;
    description: string;
  }) => void;
}

export function OpenDisputeModal({
  open,
  onClose,
  allRecords,
  initialEstimation,
  locale,
  onCreate,
}: OpenDisputeModalProps) {
  const tr3 = (fr: string, en: string, zh: string) =>
    locale === 'zh' ? zh : locale === 'en' ? en : fr;
  const [selectedEstId, setSelectedEstId] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [category, setCategory] = useState<ClientDispute['category']>('livraison');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialEstimation) {
      setSelectedEstId(initialEstimation.id);
      setManualRef(getDisplayPrimaryRef(initialEstimation));
    } else if (allRecords[0]) {
      setSelectedEstId(allRecords[0].id);
      setManualRef(getDisplayPrimaryRef(allRecords[0]));
    } else {
      setSelectedEstId('');
      setManualRef('');
    }
    setCategory('livraison');
    setSubject('');
    setDescription('');
  }, [open, initialEstimation, allRecords]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const matched = allRecords.find((e) => e.id === selectedEstId);
    const orderRef = matched ? getDisplayPrimaryRef(matched) : manualRef.trim() || 'Dossier général';
    if (!subject.trim() || !description.trim()) return;
    onCreate({
      estimation: matched,
      orderRef,
      category,
      subject: subject.trim(),
      description: description.trim(),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr3('Ouvrir un litige / une réclamation', 'Open a dispute / claim', '发起争议 / 申诉')}
      subtitle={tr3(
        'Notre équipe support & SAV est notifiée immédiatement.',
        'Our support team is notified immediately.',
        '我们的售后支持团队将立即收到通知。',
      )}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
          >
            {tr3('Annuler', 'Cancel', '取消')}
          </button>
          <button
            type="submit"
            form="client-dispute-form"
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            <Send className="h-3.5 w-3.5" />
            {tr3('Transmettre la réclamation', 'Submit claim', '提交申诉')}
          </button>
        </>
      }
    >
      <form id="client-dispute-form" onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
            {tr3('Commande ou estimation concernée', 'Related order or quote', '相关订单或报价单')}
          </label>
          {allRecords.length > 0 ? (
            <select
              value={selectedEstId}
              onChange={(e) => setSelectedEstId(e.target.value)}
              className="obs-input w-full rounded-xl px-3 py-2 text-xs"
            >
              {allRecords.map((est) => (
                <option key={est.id} value={est.id}>
                  {getDisplayPrimaryRef(est)} ·{' '}
                  {est.mode === 'vente'
                    ? tr3('Vente', 'Sale', '销售')
                    : tr3('Location', 'Rental', '租赁')}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={manualRef}
              onChange={(e) => setManualRef(e.target.value)}
              placeholder="Ex. CMD-2026-0154"
              className="obs-input w-full rounded-xl px-3 py-2 text-xs"
            />
          )}
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
            {tr3('Catégorie', 'Category', '类别')}
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ClientDispute['category'])}
            className="obs-input w-full rounded-xl px-3 py-2 text-xs"
          >
            {(Object.keys(DISPUTE_CATEGORY_LABELS) as ClientDispute['category'][]).map((cat) => (
              <option key={cat} value={cat}>
                {DISPUTE_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
            {tr3('Objet', 'Subject', '主题')}
          </label>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={tr3(
              'Ex. Carton endommagé à la livraison',
              'E.g. Damaged parcel on delivery',
              '例：到货外箱破损',
            )}
            className="obs-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-[var(--muted)]">
            {tr3('Description détaillée', 'Detailed description', '详细说明')}
          </label>
          <textarea
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr3(
              'Expliquez le problème rencontré afin que nous puissions intervenir rapidement.',
              'Describe the issue so our team can resolve it quickly.',
              '请描述您遇到的问题，以便我们尽快处理。',
            )}
            className="obs-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>
      </form>
    </Modal>
  );
}
