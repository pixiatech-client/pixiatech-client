'use client';

import {AlertTriangle, CheckCircle2, KeyRound, Send} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import {useRef, useState} from 'react';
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
  const [phase, setPhase] = useState<'idle' | 'checking' | 'approved' | 'error'>('idle');
  const [codeInput, setCodeInput] = useState('');
  const [focused, setFocused] = useState(false);
  const [isCascadePaste, setIsCascadePaste] = useState(false);
  const [clearingRight, setClearingRight] = useState(false);
  const [feedback, setFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const verifyingRef = useRef(false);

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
      setFeedback({
        ok: true,
        text: tr3(
          `Code envoyé par e-mail (${formatChannelListFr(res.sentChannels)}).`,
          `Code sent by email (${formatChannelListFr(res.sentChannels)}).`,
          `验证码已发送至您的邮箱（${formatChannelListFr(res.sentChannels)}）。`,
        ),
      });
      onOrderUpdated?.(res.order);
      inputRef.current?.focus();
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

  const handleVerifyCode = async (overrideCode?: string) => {
    if (verifyingRef.current) return;
    const clean = (overrideCode ?? codeInput).replace(/\D/g, '').slice(0, 6);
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
    verifyingRef.current = true;
    setBusy('verify');
    setPhase('checking');
    setClearingRight(false);
    setFeedback(null);
    try {
      await ensureClientSession();
      const res = await verifyDeliveryCodeOnServer(estimation.id, {
        code: clean,
        method: 'client_code',
      });
      if (res.ok) {
        setPhase('approved');
        setFeedback({
          ok: true,
          text: tr3('Code validé ! Vous pouvez confirmer la réception.', 'Code approved! You can confirm delivery.', '验证码已通过，您可以确认收货。'),
        });
        window.setTimeout(() => {
          setCodeInput('');
          setIsCascadePaste(false);
          verifyingRef.current = false;
          onOrderUpdated?.(res.order);
        }, 1400);
      } else {
        verifyingRef.current = false;
        onOrderUpdated?.(res.order);
        setPhase('error');
        setClearingRight(true);
        window.setTimeout(() => {
          setCodeInput('');
          setClearingRight(false);
          setIsCascadePaste(false);
          setPhase('idle');
          inputRef.current?.focus();
        }, 950);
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
      verifyingRef.current = false;
      setPhase('error');
      setClearingRight(true);
      window.setTimeout(() => {
        setCodeInput('');
        setClearingRight(false);
        setIsCascadePaste(false);
        setPhase('idle');
        inputRef.current?.focus();
      }, 950);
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

  const handleOtpInputChange = (raw: string, fromPaste = false) => {
    if (busy === 'verify' || phase === 'checking' || phase === 'approved' || isConfirmed || isLocked) return;
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    setIsCascadePaste(fromPaste || digits.length - codeInput.length > 1);
    setCodeInput(digits);
    if (digits.length === 6) {
      void handleVerifyCode(digits);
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
            <div className="mt-2.5 space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-emerald-700 dark:text-[#4fdc9f]">
                  {tr3(
                    'Commande validée, vous pouvez récupérer votre colis en toute sécurité.',
                    'Order validated — you can safely collect your parcel.',
                    '订单已验证，您可以安全领取您的包裹。',
                  )}
                </p>
                <p className="text-[11px] text-[var(--muted)]">
                  {proof?.verifiedAt
                    ? `${tr3('Validé le', 'Validated on', '验证时间：')} ${formatDateTime(proof.verifiedAt)} · `
                    : ''}
                  {tr3(
                    'Présentez ce code au livreur ou recopiez-le sur le bon de livraison. Votre commercial finalisera l’archivage après vérification.',
                    'Show this code to the courier or copy it onto the delivery slip. Your sales rep will archive after verification.',
                    '请向配送员出示此验证码或将其抄写在签收单上。您的销售代表将在核实后归档订单。',
                  )}
                </p>
              </div>
              {proof?.verifiedCode && (
                <div className="flex flex-wrap items-center gap-1.5" aria-label={`Code validé ${proof.verifiedCode}`}>
                  {proof.verifiedCode
                    .replace(/\D/g, '')
                    .split('')
                    .map((digit, i) => (
                      <span
                        key={i}
                        className={`inline-flex h-10 w-8 items-center justify-center rounded-lg border border-emerald-500/45 bg-emerald-500/15 font-mono text-lg font-bold tabular-nums text-emerald-800 dark:text-[#4fdc9f] ${
                          i === 3 ? 'ml-1.5' : ''
                        }`}
                      >
                        {digit}
                      </span>
                    ))}
                </div>
              )}
            </div>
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

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy === 'request'}
                  onClick={() => void handleRequestCode()}
                  className="obs-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-semibold"
                >
                  <Send className="h-3 w-3 text-[var(--accent)]" />
                  {busy === 'request'
                    ? tr3('Envoi…', 'Sending…', '发送中…')
                    : tr3('Recevoir mon code', 'Get my code', '获取验证码')}
                </button>

                {/* Pixia Robot style 6-cell Falling-Digit OTP + Green Zip-Shut Approval Pill */}
                <div
                  onClick={() => inputRef.current?.focus()}
                  className="relative h-[50px] w-[282px] cursor-text"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={codeInput}
                    disabled={busy === 'verify' || phase === 'checking' || phase === 'approved' || isConfirmed || isLocked}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onPaste={(e) => {
                      e.stopPropagation();
                      const pasted = e.clipboardData.getData('text');
                      if (pasted) {
                        e.preventDefault();
                        handleOtpInputChange(pasted, true);
                      }
                    }}
                    onChange={(e) => handleOtpInputChange(e.target.value, false)}
                    aria-label={tr3('Code à 6 chiffres', '6-digit code', '6 位验证码')}
                    className="absolute inset-0 z-20 h-full w-full cursor-text opacity-0 text-[16px]"
                  />
                  <motion.div
                    animate={phase === 'error' ? {x: [0, -11, 10, -7, 6, -3, 0]} : {x: 0}}
                    transition={phase === 'error' ? {duration: 0.55, ease: 'easeOut'} : {duration: 0.2}}
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center gap-[5px]"
                  >
                    {[0, 1, 2, 3, 4, 5].map((idx) => {
                      const char = codeInput[idx] ?? '';
                      const isChecking = phase === 'checking' || busy === 'verify';
                      const isApproved = phase === 'approved';
                      const isError = phase === 'error';
                      const isActive =
                        focused && !isChecking && !isApproved && idx === Math.min(codeInput.length, 5);
                      const centerOffset = (2.5 - idx) * 28;
                      const reverseDelay = clearingRight ? (5 - idx) * 0.065 : 0;

                      return (
                        <div
                          key={idx}
                          className={`flex h-full min-w-0 flex-1 ${idx === 3 ? 'ml-1.5' : ''}`}
                        >
                          <motion.span
                            animate={
                              isApproved
                                ? {x: centerOffset, scaleX: 0.35, opacity: 0}
                                : {x: 0, scaleX: 1, opacity: 1}
                            }
                            transition={
                              isApproved
                                ? {
                                    duration: 0.42,
                                    ease: 'easeIn',
                                    delay: Math.abs(idx - 2.5) * 0.04,
                                  }
                                : {duration: 0.25}
                            }
                            className="relative flex h-full w-full items-center justify-center rounded-[12px] transition-shadow duration-200"
                            style={{
                              background: 'linear-gradient(180deg, #15161a, #101114)',
                              boxShadow: isError
                                ? 'inset 0 0 0 1px rgba(255, 93, 93, 0.78), 0 0 0 4px rgba(255, 93, 93, 0.10)'
                                : isApproved
                                  ? 'inset 0 0 0 1px rgba(43, 214, 131, 0.75)'
                                  : isActive
                                    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 4px rgba(255, 255, 255, 0.045)'
                                    : 'inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 1px 0 rgba(0, 0, 0, 0.7)',
                            }}
                          >
                            {isChecking && (
                              <svg
                                viewBox="0 0 44 52"
                                preserveAspectRatio="none"
                                className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                              >
                                <rect
                                  x="0.8"
                                  y="0.8"
                                  width="42.4"
                                  height="50.4"
                                  rx="11.2"
                                  fill="none"
                                  pathLength={100}
                                  stroke="#9ff5cf"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeDasharray="30 70"
                                  style={{
                                    animation: 'otpEdgeSweep 1.15s linear infinite',
                                    animationDelay: `${idx * 0.1}s`,
                                  }}
                                />
                              </svg>
                            )}

                            <AnimatePresence mode="popLayout">
                              {char && (
                                <motion.span
                                  key={`${idx}-${char}`}
                                  initial={{opacity: 0, y: -22}}
                                  animate={
                                    clearingRight
                                      ? {
                                          opacity: 0,
                                          y: 12,
                                          transition: {duration: 0.18, delay: reverseDelay},
                                        }
                                      : {
                                          opacity: 1,
                                          y: [-22, 2, 0],
                                          transition: {
                                            duration: 0.34,
                                            ease: [0.22, 1, 0.36, 1],
                                            delay: isCascadePaste ? idx * 0.065 : 0,
                                          },
                                        }
                                  }
                                  exit={{opacity: 0, y: 10, transition: {duration: 0.14}}}
                                  className="font-mono text-[18px] font-semibold tabular-nums text-[#f1f2f4]"
                                >
                                  {char}
                                </motion.span>
                              )}
                            </AnimatePresence>

                            {!char && isActive && (
                              <span
                                className="h-5 w-[1.5px] rounded-full bg-white/80"
                                style={{animation: 'otpCaretBlink 1s steps(1) infinite'}}
                              />
                            )}
                          </motion.span>
                        </div>
                      );
                    })}
                  </motion.div>

                  <AnimatePresence>
                    {phase === 'approved' && (
                      <motion.div
                        initial={{opacity: 0, scaleX: 0.3, scaleY: 0.86}}
                        animate={{opacity: 1, scaleX: 1, scaleY: 1}}
                        transition={{
                          duration: 0.45,
                          delay: 0.25,
                          type: 'spring',
                          stiffness: 260,
                          damping: 20,
                        }}
                        className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-full px-4 text-[#042313]"
                        style={{
                          background: 'linear-gradient(180deg, #2bd683, #13a865)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 10px 28px -6px rgba(43, 214, 131, 0.48)',
                        }}
                      >
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/15">
                          <svg
                            viewBox="0 0 24 24"
                            className="h-4 w-4 fill-none stroke-white stroke-[2.4]"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <motion.path
                              d="M6 12.6l4 4L18.2 8"
                              initial={{pathLength: 0}}
                              animate={{pathLength: 1}}
                              transition={{duration: 0.38, delay: 0.42, ease: 'easeOut'}}
                            />
                          </svg>
                        </span>
                        <span className="text-[13px] font-semibold tracking-tight text-white">
                          {tr3('Code validé', 'Code approved', '验证码已通过')}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  disabled={codeInput.length !== 6 || busy === 'verify'}
                  onClick={() => void handleVerifyCode()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-2 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40 dark:bg-[#4fdc9f] dark:text-[#08120d]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {busy === 'verify'
                    ? tr3('Vérification…', 'Verifying…', '验证中…')
                    : tr3('Valider la livraison', 'Confirm delivery', '确认收货')}
                </button>
              </div>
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
