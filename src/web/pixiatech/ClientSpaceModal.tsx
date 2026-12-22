'use client';

import React, { useState, useEffect } from 'react';
import { X, Mail, Lock, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';

export interface ClientSessionStatus {
  loggedIn: boolean;
  email?: string;
  displayName?: string;
  avatarUrl?: string;
  companyName?: string;
}

interface ClientSpaceModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'FR' | 'EN';
}

export const ClientSpaceModal: React.FC<ClientSpaceModalProps> = ({ open, onClose, lang }) => {
  const [authTab, setAuthTab] = useState<'magic' | 'password'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setError('');
      setMagicSent(false);
      setSending(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isEn = lang === 'EN';

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/boutique/send-magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMagicSent(true);
      } else {
        setError(data?.error || (isEn ? 'Unable to send magic link.' : "Impossible d'envoyer le lien."));
      }
    } catch {
      setError(isEn ? 'Network error. Please try again.' : 'Erreur réseau. Veuillez réessayer.');
    } finally {
      setSending(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/boutique/login-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        window.location.href = '/mon-compte/tableau-de-bord';
      } else {
        setError(data?.error || (isEn ? 'Invalid credentials.' : 'Identifiants invalides.'));
      }
    } catch {
      setError(isEn ? 'Network error. Please try again.' : 'Erreur réseau. Veuillez réessayer.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Client Space Login' : 'Connexion Espace Client'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        backgroundColor: 'rgba(10, 10, 12, 0.72)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          borderRadius: 20,
          backgroundColor: '#FFFFFF',
          color: '#111110',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
          border: '1px solid rgba(17, 17, 16, 0.08)',
          overflow: 'hidden',
          position: 'relative',
          padding: '28px 26px 24px',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close' : 'Fermer'}
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: '1px solid rgba(17, 17, 16, 0.1)',
            backgroundColor: '#F5F5F4',
            color: '#111110',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={16} />
        </button>

        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#6B7280',
              marginBottom: 6,
            }}
          >
            PIXIATECH
          </div>
          <h2
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: '#111110',
            }}
          >
            {isEn ? 'Client Space' : 'Espace client'}
          </h2>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: 13.5,
              color: '#57534E',
            }}
          >
            {isEn
              ? 'Sign in directly to access your dashboard and quotes.'
              : 'Connectez-vous directement pour accéder à votre tableau de bord.'}
          </p>
        </div>

        {/* Auth tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            padding: 4,
            borderRadius: 12,
            backgroundColor: '#F4F4F5',
            marginBottom: 18,
          }}
        >
          <button
            type="button"
            onClick={() => {
              setAuthTab('password');
              setError('');
              setMagicSent(false);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 9,
              border: 'none',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
              backgroundColor: authTab === 'password' ? '#111110' : 'transparent',
              color: authTab === 'password' ? '#FFFFFF' : '#52525B',
              transition: 'all 0.15s ease',
            }}
          >
            <Lock size={14} />
            <span>{isEn ? 'Password' : 'Mot de passe'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('magic');
              setError('');
              setMagicSent(false);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 10px',
              borderRadius: 9,
              border: 'none',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
              backgroundColor: authTab === 'magic' ? '#111110' : 'transparent',
              color: authTab === 'magic' ? '#FFFFFF' : '#52525B',
              transition: 'all 0.15s ease',
            }}
          >
            <Mail size={14} />
            <span>{isEn ? 'Magic link' : 'Lien magique'}</span>
          </button>
        </div>

        {error && (
          <div
            style={{
              marginBottom: 14,
              padding: '10px 12px',
              borderRadius: 10,
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              color: '#B91C1C',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {error}
          </div>
        )}

        {authTab === 'password' ? (
          <form onSubmit={handlePasswordLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label
                htmlFor="pixia-client-email-pw"
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#57534E',
                  marginBottom: 6,
                }}
              >
                {isEn ? 'Email address' : 'Adresse email'}
              </label>
              <input
                id="pixia-client-email-pw"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.com"
                autoComplete="email"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '11px 13px',
                  borderRadius: 10,
                  border: '1px solid #E4E4E7',
                  backgroundColor: '#FAFAFA',
                  color: '#111110',
                  fontSize: 14,
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="pixia-client-password"
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#57534E',
                  marginBottom: 6,
                }}
              >
                {isEn ? 'Password' : 'Mot de passe'}
              </label>
              <input
                id="pixia-client-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '11px 13px',
                  borderRadius: 10,
                  border: '1px solid #E4E4E7',
                  backgroundColor: '#FAFAFA',
                  color: '#111110',
                  fontSize: 14,
                  outline: 'none',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              style={{
                marginTop: 4,
                width: '100%',
                padding: '12px 16px',
                borderRadius: 12,
                border: 'none',
                backgroundColor: '#111110',
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                cursor: sending ? 'not-allowed' : 'pointer',
                opacity: sending ? 0.7 : 1,
              }}
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
              <span>{sending ? (isEn ? 'Signing in...' : 'Connexion...') : isEn ? 'Sign in' : 'Se connecter'}</span>
            </button>
          </form>
        ) : magicSent ? (
          <div
            style={{
              padding: '18px 16px',
              borderRadius: 14,
              backgroundColor: '#F0FDF4',
              border: '1px solid #BBF7D0',
              textAlign: 'center',
            }}
          >
            <CheckCircle2 size={28} color="#16A34A" style={{ margin: '0 auto 8px' }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#14532D', marginBottom: 4 }}>
              {isEn ? 'Link sent!' : 'Lien envoyé !'}
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#166534' }}>
              {isEn
                ? `Check ${email} to open your client space.`
                : `Vérifiez votre boîte mail (${email}) pour accéder à votre espace.`}
            </p>
          </div>
        ) : (
          <form onSubmit={handleMagicLink} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label
                htmlFor="pixia-client-email-magic"
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#57534E',
                  marginBottom: 6,
                }}
              >
                {isEn ? 'Email address' : 'Adresse email'}
              </label>
              <input
                id="pixia-client-email-magic"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.com"
                autoComplete="email"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '11px 13px',
                  borderRadius: 10,
                  border: '1px solid #E4E4E7',
                  backgroundColor: '#FAFAFA',
                  color: '#111110',
                  fontSize: 14,
                  outline: 'none',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              style={{
                marginTop: 4,
                width: '100%',
                padding: '12px 16px',
                borderRadius: 12,
                border: 'none',
                backgroundColor: '#111110',
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                cursor: sending ? 'not-allowed' : 'pointer',
                opacity: sending ? 0.7 : 1,
              }}
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
              <span>
                {sending
                  ? isEn
                    ? 'Sending...'
                    : 'Envoi en cours...'
                  : isEn
                    ? 'Send login link'
                    : 'Envoyer le lien'}
              </span>
            </button>
            <p style={{ margin: 0, textAlign: 'center', fontSize: 12, color: '#71717A' }}>
              {isEn ? 'No password required. Link expires in 15 minutes.' : 'Aucun mot de passe requis. Le lien expire après 15 minutes.'}
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
