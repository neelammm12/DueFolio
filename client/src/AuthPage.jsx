import React, { useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, LayoutDashboard, LockKeyhole, ReceiptText } from 'lucide-react'
import ThemeToggle from './ThemeToggle.jsx'
import './auth.css'

export function AuthPage({ mode, onSubmit, onMode, onDemo, onHome, reason }) {
  const signup = mode === 'signup'
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await onSubmit(mode, { email: email.trim(), password: fields.get('password') })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="auth-page">
    <main className="auth-main">
      <div className="auth-top">
        <button type="button" className="auth-brand" onClick={onHome}>
          <img className="brand-mark" src={import.meta.env.BASE_URL + 'duefolio.svg'} width="36" height="36" alt="" /> Duefolio
        </button>
        <div className="auth-top-actions">
          <ThemeToggle />
          <button type="button" className="auth-back" onClick={onHome}><ArrowLeft size={16} aria-hidden="true" /> Home</button>
        </div>
      </div>
      <div className="auth-form-wrap">
        <h1>{signup ? 'Create your account' : 'Log in to Duefolio'}</h1>
        <p>{signup ? 'Set up a private workspace for your invoices, quotes, and clients.' : 'Open your workspace and pick up where you left off.'}</p>
        {reason && <p className="auth-reason" role="status">{reason}</p>}
        <form className="auth-form" onSubmit={submit}>
          <label>Email address
            <input name="email" type="email" autoComplete="username" maxLength={254} placeholder="you@example.com" value={email} onChange={event => setEmail(event.target.value)} required />
          </label>
          <label>Password
            <span className="auth-password">
              <input name="password" type={visible ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 12 : undefined} maxLength={128} required aria-describedby={signup ? 'signup-password-hint' : undefined} />
            <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(value => !value)}>
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {signup && <small id="signup-password-hint">Use at least 12 characters.</small>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary auth-submit" disabled={busy}>
            {busy ? (signup ? 'Creating account…' : 'Logging in…') : (signup ? 'Create account' : 'Log in')} <ArrowRight size={16} />
          </button>
        </form>
        <div className="auth-options">
          <p>{signup ? 'Already have an account?' : 'New to Duefolio?'} <button type="button" onClick={() => onMode(signup ? 'login' : 'signup')}>{signup ? 'Log in' : 'Create an account'}</button></p>
          <button type="button" className="auth-demo" onClick={onDemo}>
            <LayoutDashboard size={18} aria-hidden="true" /> Explore the demo <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </main>
    <aside className="auth-aside">
      <div className="auth-aside-content">
        <div className="auth-aside-icon"><LockKeyhole size={22} strokeWidth={1.7} aria-hidden="true" /> Private workspace</div>
        <h2>From draft to paid.</h2>
        <p>Issue the invoice, record payments, and see what’s still owed.</p>
        <div className="auth-invoice-preview" aria-label="Example invoice">
          <div><ReceiptText size={19} aria-hidden="true" /><strong>Invoice overview</strong><span>Sample</span></div>
          <div><span>Issued</span><strong>$4,800.00</strong></div>
          <div><span>Collected</span><strong>$3,200.00</strong></div>
          <div><span>Outstanding</span><strong>$1,600.00</strong></div>
        </div>
      </div>
    </aside>
  </div>
}

export function AccountSecurity({ email, onChangePassword }) {
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    if (fields.get('newPassword') !== fields.get('confirmPassword')) {
      setFeedback({ error: true, message: 'The new passwords do not match.' })
      return
    }
    setSaving(true)
    setFeedback(null)
    try {
      await onChangePassword({
        currentPassword: fields.get('currentPassword'), newPassword: fields.get('newPassword'),
      })
      form.reset()
      setFeedback({ message: 'Password updated. Other sessions have been signed out.' })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    } finally {
      setSaving(false)
    }
  }

  return <section className="panel account-security">
    <div className="panel-heading"><div><h2>Account security</h2><p>{email}</p></div><LockKeyhole size={19} /></div>
    <form className="auth-form" onSubmit={submit}>
      <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required /></label>
      <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      {feedback && <p className={feedback.error ? 'auth-error' : 'auth-success'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
      <button type="submit" className="button button-secondary" disabled={saving}>{saving ? 'Updating…' : 'Change password'}</button>
    </form>
  </section>
}
