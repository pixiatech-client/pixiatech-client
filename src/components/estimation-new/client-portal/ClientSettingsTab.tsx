'use client';

import {
  Building2,
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  Upload,
  User,
  UserCog,
} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import type {Customer} from '@/lib/estimation-new/types/estimation';
import {formatDateLongFr} from '@/lib/estimation-new/utils/leadTime';
import type {ClientLocale} from './types';

interface ClientSettingsTabProps {
  customer: Customer;
  locale: ClientLocale;
  isServerAuthenticated: boolean;
  onUpdateCustomer: (patch: Partial<Pick<Customer, 'phone' | 'avatarUrl'>>) => void;
  onOpenLoginModal: () => void;
  onLogout: () => void;
}

type SettingsSection = 'profile' | 'security' | 'account';

function ReadOnlyField({label, value, badge}: {label: string; value: string; badge?: string}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--ink-soft)]">{label}</span>
        <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          {badge || 'READ ONLY'}
        </span>
      </div>
      <div className="flex min-h-[38px] items-center rounded-xl border border-[var(--line)] bg-slate-900/[0.03] px-3.5 py-2 text-xs text-[var(--ink)] dark:bg-white/[0.035]">
        {value ? (
          <span className="truncate font-medium">{value}</span>
        ) : (
          <span className="text-[var(--muted)]">—</span>
        )}
      </div>
    </div>
  );
}

export function ClientSettingsTab({
  customer,
  locale,
  isServerAuthenticated,
  onUpdateCustomer,
  onOpenLoginModal,
  onLogout,
}: ClientSettingsTabProps) {
  const tr3 = (fr: string, en: string, zh: string) =>
    locale === 'zh' ? zh : locale === 'en' ? en : fr;
  const readOnlyBadge = tr3('LECTURE SEULE', 'READ ONLY', '只读');
  const [section, setSection] = useState<SettingsSection>('profile');
  const [phone, setPhone] = useState(customer.phone || '');
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{tone: 'ok' | 'err'; text: string} | null>(
    null,
  );
  const [savingPwd, setSavingPwd] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPhone(customer.phone || '');
    setPhoneSaved(false);
  }, [customer.id, customer.phone]);

  const initial = (customer.name || customer.company || 'C').trim().slice(0, 1).toUpperCase();

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateCustomer({avatarUrl: reader.result});
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleSavePhone = (event: FormEvent) => {
    event.preventDefault();
    onUpdateCustomer({phone: phone.trim()});
    setPhoneSaved(true);
    window.setTimeout(() => setPhoneSaved(false), 3000);
  };

  const handlePasswordSave = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordStatus(null);
    if (newPassword.length < 8) {
      setPasswordStatus({
        tone: 'err',
        text: tr3(
          'Le mot de passe doit contenir au moins 8 caractères.',
          'Password must be at least 8 characters.',
          '密码至少需要 8 个字符。',
        ),
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        tone: 'err',
        text: tr3(
          'Les deux mots de passe ne correspondent pas.',
          'Passwords do not match.',
          '两次输入的密码不一致。',
        ),
      });
      return;
    }
    setSavingPwd(true);
    try {
      const response = await fetch('/api/boutique/set-password', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        credentials: 'same-origin',
        body: JSON.stringify({password: newPassword}),
      });
      const data = (await response.json().catch(() => null)) as
        | {ok?: boolean; error?: string}
        | null;
      if (!response.ok || !data?.ok) {
        setPasswordStatus({
          tone: 'err',
          text:
            data?.error ||
            tr3(
              'Connectez-vous via « Connexion directe » pour définir un mot de passe serveur.',
              'Sign in with direct login to update your server password.',
              '请先通过“直接登录”以设置服务器密码。',
            ),
        });
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({
        tone: 'ok',
        text: tr3(
          'Mot de passe mis à jour avec succès.',
          'Password updated successfully.',
          '密码已成功更新。',
        ),
      });
    } catch {
      setPasswordStatus({
        tone: 'err',
        text: tr3(
          'Impossible de joindre le serveur.',
          'Unable to reach the server.',
          '无法连接服务器。',
        ),
      });
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Card with Segmented Tabs */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300">
            <UserCog className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
              {tr3('Paramètres du Compte', 'Account Settings', '账户设置')}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              {tr3(
                'Gestion de votre profil, sécurité, coordonnées de contact et informations certifiées.',
                'Manage your profile, security, contact details, and certified business data.',
                '管理您的个人资料、安全、联系方式及认证企业信息。',
              )}
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--line)] bg-slate-900/[0.03] p-1 dark:bg-white/[0.04]">
          {(
            [
              {
                id: 'profile' as const,
                label: tr3('Profil & Coordonnées', 'Profile & Contact', '资料与联系'),
              },
              {
                id: 'security' as const,
                label: tr3('Sécurité & Accès', 'Security & Access', '安全与权限'),
              },
              {
                id: 'account' as const,
                label: tr3('Compte', 'Account', '账户'),
              },
            ]
          ).map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border border-amber-500/45 bg-amber-500/15 text-[var(--ink)]'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {active && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {section === 'profile' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Photo de profil */}
          <aside className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5 lg:col-span-4 lg:self-start">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {tr3('Photo de profil', 'Profile photo', '头像')}
            </p>
            <div className="mt-6 flex flex-col items-center text-center">
              <div className="relative">
                <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-slate-900/[0.04] text-4xl font-bold text-[var(--ink-soft)] dark:bg-white/[0.05]">
                  {customer.avatarUrl ? (
                    <img
                      src={customer.avatarUrl}
                      alt={customer.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initial
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={tr3('Changer la photo', 'Change photo', '更换头像')}
                  className="absolute -bottom-2 -right-2 flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/40 bg-[#141419] text-amber-400 shadow-lg transition hover:bg-amber-500 hover:text-slate-950"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-5 text-sm font-semibold text-[var(--ink)]">{customer.name}</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">{customer.email}</p>
              {customer.company && (
                <span className="mt-2.5 inline-flex items-center rounded-full border border-[var(--line)] bg-slate-900/[0.04] px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-soft)] dark:bg-white/[0.06]">
                  {customer.company}
                </span>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--line-strong)] bg-slate-900/[0.03] px-4 py-2.5 text-xs font-medium text-[var(--ink)] transition hover:border-amber-500/45 hover:bg-amber-500/10 dark:bg-white/[0.04]"
              >
                <Upload className="h-3.5 w-3.5" />
                {tr3('Remplacer ma photo', 'Replace photo', '替换头像')}
              </button>
            </div>
          </aside>

          {/* Right stacked cards */}
          <div className="space-y-4 lg:col-span-8">
            {/* Informations du Client */}
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
              <div className="mb-4 flex items-start gap-2.5">
                <User className="mt-0.5 h-4 w-4 text-amber-500" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">
                    {tr3('Informations du Client', 'Client Information', '客户信息')}
                  </h3>
                  <p className="text-[11.5px] text-[var(--muted)]">
                    {tr3(
                      'Informations certifiées conformes pour vos achats et factures.',
                      'Certified information used for your orders and invoices.',
                      '用于订单与发票的经认证信息。',
                    )}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <ReadOnlyField
                  label={tr3('Nom & Prénom', 'Full name', '姓名')}
                  value={customer.name}
                  badge={readOnlyBadge}
                />
                <ReadOnlyField
                  label={tr3('Adresse personnelle', 'Personal address', '个人地址')}
                  value={customer.personalAddress || ''}
                  badge={readOnlyBadge}
                />
              </div>
            </section>

            {/* Entreprise & SIRET */}
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Building2 className="mt-0.5 h-4 w-4 text-amber-500" />
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      {tr3(
                        'Entreprise & SIRET (Facturation Professionnelle)',
                        'Company & SIRET (B2B Invoicing)',
                        '企业与 SIRET（B2B 开票）',
                      )}
                    </h3>
                    <p className="text-[11.5px] text-[var(--muted)]">
                      {tr3(
                        'Système de vérification officielle INSEE pour les factures adressées à une entreprise.',
                        'Official INSEE verification for business invoices.',
                        '用于企业发票的 INSEE 官方认证系统。',
                      )}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <Lock className="h-3 w-3" />
                  {tr3('Verrouillé Définitivement', 'Permanently Locked', '已永久锁定')}
                </span>
              </div>

              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] p-3.5 text-[11.5px] text-emerald-800 dark:text-emerald-200">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold">
                    {tr3(
                      'SIRET validé et définitivement associé au compte',
                      'SIRET verified and permanently linked to this account',
                      'SIRET 已认证并永久绑定到此账户',
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-90">
                    {tr3(
                      'Conformément à la réglementation fiscale, vos factures professionnelles sont rattachées de manière immuable à cette entité juridique. Aucune modification manuelle n’est autorisée.',
                      'In accordance with tax regulations, business invoices are permanently linked to this legal entity.',
                      '依据税务法规，企业发票永久归属于该法律实体，不允许手动修改。',
                    )}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <ReadOnlyField
                  label={tr3('Raison Sociale', 'Company name', '公司名称')}
                  value={customer.company}
                  badge={readOnlyBadge}
                />
                <ReadOnlyField
                  label={tr3('Numéro SIRET (14 chiffres)', 'SIRET (14 digits)', 'SIRET 编号（14 位）')}
                  value={customer.siret || ''}
                  badge={readOnlyBadge}
                />
                <ReadOnlyField
                  label={tr3('TVA Intracommunautaire', 'VAT Number', '欧盟增值税号')}
                  value={customer.vatNumber || ''}
                  badge={readOnlyBadge}
                />
                <ReadOnlyField
                  label={tr3('Forme juridique', 'Legal form', '法律形式')}
                  value={customer.legalForm || ''}
                  badge={readOnlyBadge}
                />
                <div className="sm:col-span-2">
                  <ReadOnlyField
                    label={tr3(
                      'Adresse officielle du siège social',
                      'Official headquarters address',
                      '公司注册地址',
                    )}
                    value={customer.headquartersAddress || customer.billingAddress}
                    badge={readOnlyBadge}
                  />
                </div>
              </div>
            </section>

            {/* Coordonnées de Contact */}
            <form
              onSubmit={handleSavePhone}
              className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5"
            >
              <div className="mb-4 flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 text-amber-500" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">
                    {tr3('Coordonnées de Contact', 'Contact Details', '联系方式')}
                  </h3>
                  <p className="text-[11.5px] text-[var(--muted)]">
                    {tr3(
                      'Votre téléphone est modifiable pour le suivi de livraison. L’e-mail est verrouillé.',
                      'Your phone number can be updated for delivery coordination. E-mail is locked.',
                      '电话号码可随时修改以便配送联系；邮箱已锁定。',
                    )}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <ReadOnlyField
                  label={tr3(
                    'Adresse e-mail (Identifiant & Factures)',
                    'E-mail address (Login & Invoices)',
                    '电子邮箱（登录与发票）',
                  )}
                  value={customer.email}
                  badge={tr3('NON MODIFIABLE', 'LOCKED', '已锁定')}
                />
                <div>
                  <label
                    htmlFor="client-settings-phone"
                    className="mb-1.5 block text-[11px] font-medium text-[var(--ink-soft)]"
                  >
                    {tr3('Numéro de téléphone (Contact)', 'Phone number (Contact)', '联系电话')}
                  </label>
                  <input
                    id="client-settings-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+33 6 00 00 00 00"
                    className="obs-input w-full rounded-xl px-3.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                {phoneSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {tr3('Numéro enregistré', 'Phone number saved', '号码已保存')}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="inline-flex items-center justify-center rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                >
                  {tr3('Enregistrer le numéro', 'Save phone number', '保存电话号码')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {section === 'security' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 h-4 w-4 text-amber-500" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  {tr3('Vérification de l’adresse e-mail', 'E-mail verification', '电子邮箱验证')}
                </h3>
                <p className="mt-1 text-xs text-[var(--muted)]">{customer.email}</p>
              </div>
            </div>
            <div
              className={`mt-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
                customer.emailVerified
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {customer.emailVerified
                ? tr3('Adresse vérifiée', 'Verified address', '邮箱已验证')
                : tr3('En attente de confirmation', 'Pending confirmation', '待确认')}
            </div>
            <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--muted)]">
              {tr3(
                'Les connexions directes par mot de passe et lien magique utilisent des cookies sécurisés HttpOnly.',
                'Direct password and magic-link logins use secure HttpOnly cookies.',
                '密码与免密链接直接登录均使用安全的 HttpOnly Cookie。',
              )}
            </p>
            <button
              type="button"
              onClick={onOpenLoginModal}
              className="mt-4 obs-btn rounded-full px-4 py-2 text-xs font-medium"
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-500" />
              {tr3('Tester la connexion directe', 'Open direct sign-in', '打开直接登录')}
            </button>
          </section>

          <form
            onSubmit={handlePasswordSave}
            className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5"
          >
            <div className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 h-4 w-4 text-amber-500" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  {tr3('Définir / modifier le mot de passe', 'Set / update password', '设置 / 修改密码')}
                </h3>
                <p className="text-[11.5px] text-[var(--muted)]">
                  {isServerAuthenticated
                    ? tr3(
                        'Session serveur authentifiée active.',
                        'Authenticated server session active.',
                        '服务器认证会话已激活。',
                      )
                    : tr3(
                        'Requiert une session authentifiée via « Connexion directe ».',
                        'Requires an authenticated session via Direct Sign-in.',
                        '需要先通过“直接登录”完成身份认证。',
                      )}
                </p>
              </div>
            </div>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={tr3(
                'Nouveau mot de passe (min. 8 car.)',
                'New password (min. 8 chars)',
                '新密码（至少 8 位）',
              )}
              className="obs-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={tr3('Confirmer le mot de passe', 'Confirm password', '确认密码')}
              className="obs-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
            {passwordStatus && (
              <p
                className={`text-xs font-medium ${
                  passwordStatus.tone === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {passwordStatus.text}
              </p>
            )}
            <button
              type="submit"
              disabled={savingPwd}
              className="inline-flex items-center justify-center rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {tr3('Mettre à jour le mot de passe', 'Update password', '更新密码')}
            </button>
          </form>
        </div>
      )}

      {section === 'account' && (
        <section className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--row-card-bg)] p-5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <ReadOnlyField
              label={tr3('Statut du compte', 'Account status', '账户状态')}
              value={
                customer.accessStatus === 'active'
                  ? tr3('Compte permanent actif', 'Active permanent account', '正式激活账户')
                  : customer.accessStatus === 'provisional'
                    ? tr3('Accès provisoire', 'Provisional access', '临时访问权限')
                    : tr3('Accès expiré', 'Expired access', '访问已过期')
              }
              badge={tr3('STATUT', 'STATUS', '状态')}
            />
            <ReadOnlyField
              label={tr3('Client depuis', 'Member since', '注册日期')}
              value={formatDateLongFr(customer.createdAt.slice(0, 10))}
              badge={tr3('HISTORIQUE', 'HISTORY', '历史')}
            />
            <ReadOnlyField
              label={tr3('Session boutique', 'Store session', '商城会话')}
              value={
                isServerAuthenticated
                  ? tr3('Cookie sécurisé actif', 'Secure cookie active', '安全 Cookie 已激活')
                  : tr3('Aperçu espace membre', 'Member portal preview', '会员门户预览')
              }
              badge={tr3('SESSION', 'SESSION', '会话')}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
            <p className="text-xs text-[var(--muted)]">
              {tr3(
                'Pour toute demande de modification de raison sociale ou de suppression RGPD, contactez contact@pixiatech.fr.',
                'For company name changes or GDPR requests, contact contact@pixiatech.fr.',
                '如需修改公司名称或提交 GDPR 数据删除请求，请联系 contact@pixiatech.fr。',
              )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenLoginModal}
                className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
              >
                <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                {tr3('Connexion directe', 'Direct sign-in', '直接登录')}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-[#ffb3bc]"
              >
                <LogOut className="h-3.5 w-3.5" />
                {tr3('Déconnexion', 'Sign out', '退出登录')}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
