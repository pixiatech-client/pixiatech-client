'use client';

import {AlertTriangle, CheckCircle2, KeyRound, Send} from 'lucide-react';
import {useState} from 'react';
import type {Customer, Estimation} from '@/lib/estimation-new/types/estimation';
import {
  DELIVERY_CODE_MAX_ATTEMPTS,
  buildArrivalIssueClientMessage,
  formatChannelListFr,
} from '@/lib/estimation-new/shared/warehouseRules';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';
import {
  ensureServerSession,
  requestClientDeliveryCodeOnServer,
  verifyDeliveryCodeOnServer,
} from '@/lib/estimation-new/utils/permissionsApi';
import {formatDateTime} from '@/lib/estimation-new/utils/calculations';

interface ClientDeliveryCodePanelProps {
  estimation: Estimation;
  customer: Customer;
  onOrderUpdated?: (updatedOrder: Estimation) => void;
}

export function ClientDeliveryCodePanel({
  estimation,
  customer,
  onOrderUpdated,
}: ClientDeliveryCodePanelProps) {
  const {lang} = useAppLang();
  const tr3 = (fr: string, en: string, zh: string) =>
    lang === 'zh' ? zh : lang === 'en' ? en : fr;
  const [busy, setBusy] = useState<'request' | 'verify' | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [receivedCodePreview, setReceivedCodePreview] = useState<string | null>(null);
  const [sentChannelsLabel, setSentChannelsLabel] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ok: boolean; text: string} | null>(null);

  const proof = estimation.deliveryProof;
  const isConfirmed = Boolean(proof?.verified || proof?.status === 'confirmed');
  const isLocked = Boolean(proof?.locked || (proof?.attempts ?? 0) >= DELIVERY_CODE_MAX_ATTEMPTS);
  const maxAttempts = proof?.maxAttempts ?? DELIVERY_CODE_MAX_ATTEMPTS;
  const attemptsUsed = proof?.attempts ?? 0;

  const ensureClientSession = async () => {
    await ensureServerSession({
      id: customer.id,
      name: customer.name || customer.company || 'Client',
      role: 'client',
      roleLabel: 'Client',
      phone: customer.phone || '',
      email: customer.email || '',
      initials: (customer.name || 'CL').slice(0, 2).toUpperCase(),
      customerId: customer.id,
    });
  };

  const handleRequestCode = async () => {
    setBusy('request');
    setFeedback(null);
    try {
      await ensureClientSession();
      const res = await requestClientDeliveryCodeOnServer(estimation.id);
      setReceivedCodePreview(res.clientCode);
      setSentChannelsLabel(formatChannelListFr(res.sentChannels));
      setFeedback({
        ok: true,
        text: tr3(
          `Code envoyé sur vos canaux actifs (${formatChannelListFr(res.sentChannels)}).`,
          `Code sent to your active channels (${formatChannelListFr(res.sentChannels)}).`,
          `验证码已发送至您的有效渠道（${formatChannelListFr(res.sentChannels)}）。`,
        ),
      });
      onOrderUpdated?.(res.order);
    } catch (err) {
      setFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr3(
                'Impossible de demander votre code de livraison.',
                'Unable to request your delivery code.',
                '无法请求您的收货验证码。',
              ),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyCode = async () => {
    const clean = codeInput.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setFeedback({
        ok: false,
        text: tr3(
          'Saisissez un code à 6 chiffres.',
          'Enter a 6-digit code.',
          '请输入 6 位数字验证码。',
        ),
      });
      return;
    }
    setBusy('verify');
    setFeedback(null);
    try {
      await ensureClientSession();
      const res = await verifyDeliveryCodeOnServer(estimation.id, {
        code: clean,
        method: 'client_code',
      });
      onOrderUpdated?.(res.order);
      if (res.ok) {
        setCodeInput('');
        setReceivedCodePreview(null);
        setFeedback({
          ok: true,
          text: tr3('Livraison confirmée. Merci !', 'Delivery confirmed. Thank you!', '收货已确认，感谢您！'),
        });
      } else {
        setFeedback({
          ok: false,
          text:
            res.error ||
            tr3(
              `Code incorrect. Il vous reste ${res.attemptsRemaining ?? 0} essai(s).`,
              `Incorrect code. ${res.attemptsRemaining ?? 0} attempt(s) remaining.`,
              `验证码错误，还剩 ${res.attemptsRemaining ?? 0} 次尝试机会。`,
            ),
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr3('Vérification impossible.', 'Verification failed.', '验证失败。'),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Arrival issue banner shown to client if active */}
      {estimation.arrivalIssue?.active && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs text-rose-800 dark:text-[#ffb3bc]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                {tr3(
                  'Anomalie détectée sur votre commande',
                  'Issue detected on your order',
                  '您的订单检测到异常',
                )}
              </p>
              <p className="mt-0.5 text-[11px] opacity-90">
                {buildArrivalIssueClientMessage({
                  orderRef: estimation.orderNumber || estimation.number,
                  reason: estimation.arrivalIssue.reason || 'Anomalie constatée à l’arrivée',
                  solutions: estimation.arrivalIssue.offeredSolutions ?? [],
                })}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 6-digit delivery code confirmation box */}
      {(estimation.status === 'livraison_client' ||
        estimation.status === 'en_livraison' ||
        estimation.status === 'livre' ||
        estimation.status === 'reception_confirmee' ||
        isConfirmed ||
        isLocked) && (
        <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-3.5 text-xs dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
              <KeyRound className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              {tr3(
                'Confirmation de livraison par code (6 chiffres)',
                'Delivery confirmation by 6-digit code',
                '6 位验证码确认收货',
              )}
            </div>
            {isConfirmed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-[#4fdc9f]">
                <CheckCircle2 className="h-3 w-3" />
                {tr3('Livraison confirmée', 'Delivery confirmed', '已确认收货')}
              </span>
            ) : isLocked ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:text-[#f7c894]">
                {tr3(
                  `À vérifier (bloqué après ${maxAttempts} essais)`,
                  `To verify (locked after ${maxAttempts} attempts)`,
                  `待核验（尝试 ${maxAttempts} 次后已锁定）`,
                )}
              </span>
            ) : null}
          </div>

          {isConfirmed ? (
            <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-[#4fdc9f]">
              {tr3('Votre réception a été confirmée', 'Your delivery was confirmed', '您的收货已于以下时间确认')}
              {proof?.verifiedAt ? ` ${tr3('le', 'on', '：')} ${formatDateTime(proof.verifiedAt)}` : ''}.
            </p>
          ) : isLocked ? (
            <p className="mt-1.5 text-[11px] text-amber-800 dark:text-[#f7c894]">
              {tr3(
                'Trop de tentatives infructueuses. Notre équipe va vérifier votre livraison manuellement.',
                'Too many failed attempts. Our team will verify your delivery manually.',
                '失败次数过多，我们的团队将人工核验您的收货。',
              )}
            </p>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              <p className="text-[11px] text-[var(--muted)]">
                {tr3(
                  'Ce code est strictement personnel et n’est jamais visible par nos équipes.',
                  'This code is strictly personal and never visible to our team.',
                  '此验证码仅限您本人使用，我们的团队无法查看。',
                )}
                {attemptsUsed > 0
                  ? tr3(
                      ` Essais utilisés : ${attemptsUsed}/${maxAttempts}.`,
                      ` Attempts used: ${attemptsUsed}/${maxAttempts}.`,
                      ` 已用次数：${attemptsUsed}/${maxAttempts}。`,
                    )
                  : ''}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy === 'request'}
                  onClick={() => void handleRequestCode()}
                  className="obs-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold"
                >
                  <Send className="h-3 w-3 text-[var(--accent)]" />
                  {busy === 'request'
                    ? tr3('Envoi…', 'Sending…', '发送中…')
                    : tr3('Recevoir mon code', 'Get my code', '获取验证码')}
                </button>

                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={tr3('Code 6 chiffres', '6-digit code', '6 位验证码')}
                  className="obs-input w-32 rounded-xl px-3 py-1.5 text-center font-mono text-xs tracking-widest"
                />

                <button
                  type="button"
                  disabled={codeInput.length !== 6 || busy === 'verify'}
                  onClick={() => void handleVerifyCode()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {busy === 'verify'
                    ? tr3('Vérification…', 'Verifying…', '验证中…')
                    : tr3('Valider la livraison', 'Confirm delivery', '确认收货')}
                </button>
              </div>

              {receivedCodePreview && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-[#f7c894]">
                  {tr3('Votre code reçu', 'Your received code', '您收到的验证码')}
                  {sentChannelsLabel ? ` (${sentChannelsLabel})` : ''} :{' '}
                  <span className="font-mono text-sm font-bold tracking-widest">
                    {receivedCodePreview}
                  </span>
                </div>
              )}
            </div>
          )}

          {feedback && (
            <p
              className={`mt-2 text-[11px] font-medium ${
                feedback.ok
                  ? 'text-emerald-700 dark:text-[#4fdc9f]'
                  : 'text-rose-700 dark:text-[#ffb3bc]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
