'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Lock, Zap } from 'lucide-react';
import { DEMO_ADMIN, getAdminSession, loginAdmin } from '@/lib/adminAuth';
import { useContent } from '@/components/ContentContext';

export function AdminLoginClient() {
  const router = useRouter();
  const { content } = useContent();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (getAdminSession()) {
      router.replace('/console');
      return;
    }
    setChecking(false);
  }, [router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await loginAdmin(email, password);
      if (result.ok) {
        router.replace('/console');
      } else {
        setError(result.error || 'Login failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="cms-auth-screen">
        <p className="cms-auth-loading">Checking admin session…</p>
      </div>
    );
  }

  return (
    <div className="cms-auth-screen">
      <div className="cms-auth-card">
        <div className="cms-auth-brand">
          <span className="logo-frame">
            <img
              src={content.siteInfo.logoSrc || '/college-logo.png'}
              alt="Madras Christian College crest logo"
              width={54}
              height={54}
            />
          </span>
          <div>
            <p className="cms-auth-brand__name">{content.siteInfo.journalName}</p>
            <p className="cms-auth-brand__sub">{content.siteInfo.collegeName}</p>
          </div>
        </div>

        <div className="cms-auth-heading">
          <h1>Content Management Login</h1>
          <p>Sign in with administrator credentials to edit website content.</p>
        </div>

        {error && (
          <div className="cms-alert cms-alert--error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="cms-auth-form">
          <label className="form-field">
            <span>Admin Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@mcc.edu.in"
              autoComplete="username"
              required
            />
          </label>

          <label className="form-field">
            <span>Password</span>
            <div className="cms-password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="cms-password-toggle"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>

          <button type="submit" className="btn btn--gold btn--full" disabled={submitting}>
            <Lock size={16} />
            {submitting ? 'Signing In…' : 'Sign In to CMS'}
          </button>
        </form>

        <div className="cms-demo-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
            <p className="cms-demo-box__title" style={{ marginBottom: 0 }}>
              Demo Preview Credentials
            </p>
            <button
              type="button"
              className="btn btn--outline-blue btn--sm"
              onClick={() => {
                setEmail(DEMO_ADMIN.email);
                setPassword(DEMO_ADMIN.password);
                setError(null);
              }}
            >
              <Zap size={13} />
              Quick Fill
            </button>
          </div>
          <p className="cms-demo-box__row">
            Email: <code>{DEMO_ADMIN.email}</code>
          </p>
          <p className="cms-demo-box__row">
            Password: <code>{DEMO_ADMIN.password}</code>
          </p>
        </div>

        <Link href="/" className="cms-auth-back">
          <ArrowLeft size={15} />
          Back to Website
        </Link>
      </div>
    </div>
  );
}
