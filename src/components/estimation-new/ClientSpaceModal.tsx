'use client';

import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {createPortal} from 'react-dom';

export interface BoutiqueClientSession {
  loggedIn: true;
  customerId: string;
  email: string;
  displayName: string;
  companyName?: string;
  avatarUrl?: string;
}

interface ClientSpaceModalProps {
  open: boolean;
  onClose: () => void;
  locale?: 'fr' | 'en' | 'zh';
  initialEmail?: string;
  onSuccess?: (session: BoutiqueClientSession) => void;
}

const COPY = {
  fr: {
    badge: 'Espace Client PixiaTech',
    title: 'Connexion directe',
    subtitle: 'Accédez à vos commandes, factures certifiées et paramètres de compte.',
    tabPassword: 'Mot de passe',
    tabMagic: 'Lien magique',
    emailLabel: 'Adresse e-mail professionnelle',
    emailPlaceholder: 'nom@entreprise.fr',
    passwordLabel: 'Mot de passe',
    passwordPlaceholder: '••••••••',
    submitPassword: 'Se connecter',
    submittingPassword: 'Connexion en cours…',
    submitMagic: 'Envoyer un lien magique',
    submittingMagic: 'Envoi en cours…',
    magicHint:
      'Recevez un lien sécurisé à usage unique valable 15 minutes dans votre boîte de réception.',
    securityNote: 'Session chiffrée TLS 1.3 · Cookie HttpOnly sécurisé',
    invalidResponse: 'Réponse serveur invalide. Veuillez réessayer.',
    networkError: 'Impossible de contacter le serveur. Vérifiez votre connexion.',
    showPassword: 'Afficher le mot de passe',
    hidePassword: 'Masquer le mot de passe',
    close: 'Fermer',
  },
  en: {
    badge: 'PixiaTech Client Portal',
    title: 'Direct sign-in',
    subtitle: 'Access your orders, certified invoices, and account settings.',
    tabPassword: 'Password',
    tabMagic: 'Magic link',
    emailLabel: 'Work e-mail address',
    emailPlaceholder: 'name@company.com',
    passwordLabel: 'Password',
    passwordPlaceholder: '••••••••',
    submitPassword: 'Sign in',
    submittingPassword: 'Signing in…',
    submitMagic: 'Send magic link',
    submittingMagic: 'Sending…',
    magicHint: 'Receive a one-time secure sign-in link valid for 15 minutes in your inbox.',
    securityNote: 'TLS 1.3 encrypted session · Secure HttpOnly cookie',
    invalidResponse: 'Unexpected server response. Please try again.',
    networkError: 'Unable to reach the server. Please check your connection.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    close: 'Close',
  },
  zh: {
    badge: 'PixiaTech 客户中心',
    title: '直接登录',
    subtitle: '查看您的订单、正式发票及账户设置。',
    tabPassword: '密码登录',
    tabMagic: '魔法链接',
    emailLabel: '企业电子邮箱',
    emailPlaceholder: 'name@company.com',
    passwordLabel: '密码',
    passwordPlaceholder: '••••••••',
    submitPassword: '登录',
    submittingPassword: '正在登录…',
    submitMagic: '发送登录链接',
    submittingMagic: '正在发送…',
    magicHint: '在邮箱中接收 15 分钟内有效的一次性安全登录链接。',
    securityNote: 'TLS 1.3 加密会话 · 安全 HttpOnly Cookie',
    invalidResponse: '服务器响应异常，请重试。',
    networkError: '无法连接服务器，请检查网络连接。',
    showPassword: '显示密码',
    hidePassword: '隐藏密码',
    close: '关闭',
  },
} as const;

export function ClientSpaceModal({
  open,
  onClose,
  locale = 'fr',
  initialEmail = '',
  onSuccess,
}: ClientSpaceModalProps) {
  const [mode, setMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const t = COPY[locale];

  useEffect(() => {
    if (!open) return;
    setEmail(initialEmail);
    setPassword('');
    setError(null);
    setSuccessMessage(null);
    setShowPassword(false);
  }, [open, initialEmail]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handlePasswordLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const response = await fetch('/api/boutique/login-password', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        credentials: 'same-origin',
        body: JSON.stringify({email: email.trim(), password}),
      });
      const data = (await response.json().catch(() => null)) as
        | {ok?: boolean; error?: string; session?: BoutiqueClientSession}
        | null;
      if (!response.ok || !data?.ok || !data.session) {
        setError(data?.error || t.invalidResponse);
        return;
      }
      onSuccess?.(data.session);
      onClose();
    } catch {
      setError(t.networkError);
    } finally {
      setLoading(false);
    }
  };

  const handleMagicLink = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const response = await fetch('/api/boutique/send-magic-link', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        credentials: 'same-origin',
        body: JSON.stringify({email: email.trim()}),
      });
      const data = (await response.json().catch(() => null)) as
        | {ok?: boolean; error?: string; message?: string}
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error || t.invalidResponse);
        return;
      }
      setSuccessMessage(
        data.message ||
          (locale === 'fr'
            ? 'Si un compte actif correspond à cette adresse, un lien de connexion vient d’être envoyé.'
            : 'If an active account matches this e-mail, a sign-in link has been sent.'),
      );
    } catch {
      setError(t.networkError);
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div
      data-surface="amber"
      className="estimation-new-root dark fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm dark:bg-black/75 text-[var(--ink)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-space-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="obs-panel relative w-full max-w-md overflow-hidden rounded-[22px] border border-[var(--line-strong)] bg-[var(--panel-top)] p-6 text-[var(--ink)] shadow-2xl sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5 pr-8">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <ShieldCheck className="h-3 w-3" />
            {t.badge}
          </div>
          <h2
            id="client-space-modal-title"
            className="mt-3 text-xl font-semibold tracking-tight text-[var(--ink)]"
          >
            {t.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{t.subtitle}</p>
        </div>

        {/* Method switcher */}
        <div
          role="tablist"
          aria-label="Méthode de connexion"
          className="mb-5 grid grid-cols-2 gap-1 rounded-full border border-[var(--line)] bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'password'}
            onClick={() => {
              setMode('password');
              setError(null);
              setSuccessMessage(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'password'
                ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {t.tabPassword}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'magic'}
            onClick={() => {
              setMode('magic');
              setError(null);
              setSuccessMessage(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'magic'
                ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.tabMagic}
          </button>
        </div>

        <form
          onSubmit={mode === 'password' ? handlePasswordLogin : handleMagicLink}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="client-login-email"
              className="mb-1.5 block text-[11px] font-medium text-[var(--ink-soft)]"
            >
              {t.emailLabel}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                id="client-login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                className="obs-input w-full rounded-xl py-2.5 pl-10 pr-3.5 text-xs"
              />
            </div>
          </div>

          {mode === 'password' ? (
            <div>
              <label
                htmlFor="client-login-password"
                className="mb-1.5 block text-[11px] font-medium text-[var(--ink-soft)]"
              >
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="client-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="obs-input w-full rounded-xl py-2.5 pl-10 pr-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                  className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
              {t.magicHint}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-[11.5px] text-rose-700 dark:text-[#ffb3bc]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-[11.5px] text-emerald-700 dark:text-[#6ee7b7]"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:opacity-55"
          >
            {mode === 'password'
              ? loading
                ? t.submittingPassword
                : t.submitPassword
              : loading
                ? t.submittingMagic
                : t.submitMagic}
          </button>
        </form>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[10.5px] text-[var(--muted)]">
          <Lock className="h-3 w-3 text-emerald-500" />
          <span>{t.securityNote}</span>
        </p>
      </div>
    </div>,
    document.body,
  );
}
