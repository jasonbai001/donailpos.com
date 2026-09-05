import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, CreditCard, ExternalLink, Eye, EyeOff, LoaderCircle, LockKeyhole, MailCheck, RefreshCw, ShieldCheck, Sparkles, Store } from 'lucide-react';
import { Brand, Photo } from './ui';
import { LanguageSwitcher, useI18n } from './I18n';
import './account.css';

export interface Session {
  user: { id: string; name: string; email: string; emailVerified: boolean };
  tenant: { id: string; name: string; role?: 'owner'; maxLocations?: 3; locationCount: number };
  subscription: { status: string; trialEndsAt: string | null; access: boolean; price: 99; unitAmount: 99; quantity: number; monthlyTotal: number; canChangeLocations: boolean; currency: 'USD'; interval: 'month' };
  billingConfigured?: boolean;
}
type Verification = { delivery: 'email' | 'local_outbox' | 'already_verified'; message: string };
type AuthResponse = Session & { verification?: Verification };
type AuthMode = 'login' | 'register' | 'verify';
interface AccountGateProps {
  onAuthenticated: (session: Session) => void;
  onDemo: () => void;
  initialMode?: AuthMode;
  verificationToken?: string;
  initialSession?: Session;
  initialStudioName?: string;
  initialEmail?: string;
}

class AccountError extends Error {
  code: string;
  constructor(message: string, code = 'request_failed') { super(message); this.code = code; }
}

async function accountRequest<T>(path: string, body?: Record<string, unknown>, expectedTenantId?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(expectedTenantId ? { 'X-Workspace-ID': expectedTenantId } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch { throw new AccountError('We could not reach the server. Check your connection and try again.', 'network_error'); }
  let result: unknown;
  try { result = await response.json(); } catch { throw new AccountError('The server returned an unexpected response. Please try again.'); }
  if (!response.ok) {
    const error = result as { error?: { code?: string; message?: string } };
    throw new AccountError(error.error?.message || 'This request could not be completed. Please try again.', error.error?.code);
  }
  return result as T;
}

function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Please try again.'; }
function readableDate(value: string | null, locale: string) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Not started';
  return new Date(value).toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' });
}

export default function AccountGate({ onAuthenticated, onDemo, initialMode = 'register', verificationToken, initialSession, initialStudioName = '', initialEmail = '' }: AccountGateProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [studioName, setStudioName] = useState(initialStudioName);
  const [locationCount, setLocationCount] = useState(initialSession?.tenant.locationCount ?? 1);
  const [email, setEmail] = useState(initialSession?.user.email ?? initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [session, setSession] = useState<Session | undefined>(initialSession);
  const [verification, setVerification] = useState<Verification | undefined>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const triedTokens = useRef(new Set<string>());
  const submitGuard = useRef(false);
  const authenticatedCallback = useRef(onAuthenticated);
  authenticatedCallback.current = onAuthenticated;

  function acceptSession(next: AuthResponse) {
    if (!next.user || !next.tenant || !next.subscription) throw new AccountError('The server did not return an account. Please sign in again.');
    setSession(next);
    setEmail(next.user.email);
    setLocationCount(next.tenant.locationCount ?? 1);
    setPassword('');
    if (next.verification) setVerification(next.verification);
    if (next.user.emailVerified) authenticatedCallback.current(next);
    else setMode('verify');
  }

  useEffect(() => {
    if (!verificationToken || triedTokens.current.has(verificationToken)) return;
    triedTokens.current.add(verificationToken);
    setMode('verify');
    setBusy('verify');
    setError('');
    setNotice('Checking your verification link…');
    accountRequest<AuthResponse>('/api/auth/verify-email', { token: verificationToken }).then((next) => {
      setNotice('Email verified. Opening your workspace…');
      acceptSession(next);
    }).catch((cause) => { setError(errorMessage(cause)); setNotice(''); }).finally(() => setBusy(''));
  }, [verificationToken]);

  useEffect(() => {
    if (mode !== 'verify' || session || verificationToken) return;
    let current = true;
    accountRequest<AuthResponse>('/api/auth/me').then((next) => {
      if (!current) return;
      setSession(next);
      setEmail(next.user.email);
    }).catch(() => { /* A verification link can be opened without an existing session. */ });
    return () => { current = false; };
  }, [mode, session, verificationToken]);

  function changeMode(next: AuthMode) {
    if (busy) return;
    setMode(next);
    setError('');
    setNotice('');
    setPassword('');
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current || busy) return;
    if (!email.trim() || !password || (mode === 'register' && (!name.trim() || !studioName.trim()))) {
      setError('Complete each field to continue.'); return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    if (mode === 'register' && (password.length < 10 || password.length > 256)) {
      setError('Choose a password between 10 and 256 characters.'); return;
    }
    submitGuard.current = true;
    setBusy(mode);
    setError('');
    setNotice('');
    try {
      const next = await accountRequest<AuthResponse>(`/api/auth/${mode}`, mode === 'register' ? { name: name.trim(), studioName: studioName.trim(), email: email.trim(), password, locationCount } : { email: email.trim(), password });
      acceptSession(next);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(''); submitGuard.current = false; }
  }

  async function checkVerification() {
    setBusy('check'); setError(''); setNotice('');
    try {
      const next = await accountRequest<AuthResponse>('/api/auth/me');
      if (next.user.emailVerified) acceptSession(next);
      else { setSession(next); setNotice('Your email is not verified yet. Open the verification link, then check again.'); }
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(''); }
  }

  async function resendVerification() {
    setBusy('resend'); setError(''); setNotice('');
    try {
      const next = await accountRequest<{ verification: Verification }>('/api/auth/resend-verification', {}, session?.tenant.id);
      if (next.verification.delivery === 'already_verified') { acceptSession(await accountRequest<AuthResponse>('/api/auth/me')); return; }
      setVerification(next.verification);
      setNotice(next.verification.delivery === 'email' ? 'A new verification email has been sent.' : 'A new verification link is available in the local development outbox.');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(''); }
  }

  async function useAnotherAccount() {
    setBusy('logout'); setError('');
    try {
      await accountRequest('/api/auth/logout', {});
      setSession(undefined); setVerification(undefined); setMode('login'); setNotice(''); setPassword('');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(''); }
  }

  const verifiedLocationCount = session?.tenant.locationCount ?? locationCount;
  const locationLabel = (count: number) => t(count === 1 ? '{count} location' : '{count} locations', { count });
  return <main className="acct-page">
    <section className="acct-story" aria-label={t('About True Elegance OS')}>
      <Brand />
      <div className="acct-story-copy"><p className="acct-eyebrow">{t('FOR INDEPENDENT NAIL STUDIOS')}</p><h1>{t('Your art.')}<br />{t('Your clients.')}<br /><em>{t('Your next chapter.')}</em></h1><p>{t('Turn your nail looks into campaigns, appointment requests, and visits you can track.')}</p></div>
      <div className="acct-photo-composition"><Photo image={0} className="acct-photo-primary" label={t('Illustrative cherry manicure design')} /><Photo image={1} className="acct-photo-secondary" label={t('Illustrative French manicure design')} /><span className="acct-photo-caption">{t('Illustrative AI design samples')}</span><div className="acct-photo-note"><Sparkles size={18} /><div><strong>{t('Beautiful work deserves to be seen.')}</strong><span>{t('A little help with what comes next.')}</span></div></div></div>
      <div className="acct-journey"><span>{t('A look')}</span><ArrowRight size={14} /><span>{t('A request')}</span><ArrowRight size={14} /><span>{t('A verified visit')}</span></div>
    </section>
    <section className="acct-form-side" aria-label={t('Your account')}>
      <div className="acct-language-switcher"><LanguageSwitcher /></div>
      <div className="acct-mobile-brand"><Brand /></div>
      <div className="acct-form-wrap">
        {mode === 'verify' ? <>
          <div className="acct-mail-icon">{busy === 'verify' ? <LoaderCircle size={28} className="acct-spin" /> : <MailCheck size={28} />}</div>
          <p className="acct-eyebrow">{t('ONE MORE THING')}</p><h2>{t('Verify your email.')}</h2>
          <p className="acct-intro">{session ? t('Confirm {email} to open your private studio workspace and start your 7-day trial.', { email: session.user.email }) : t('Open the link from your verification email to activate your account.')}</p>
          {verification ? <div className={`acct-delivery ${verification.delivery === 'local_outbox' ? 'acct-delivery-local' : ''}`}><MailCheck size={20} /><div><strong>{t(verification.delivery === 'email' ? 'Verification email sent' : 'Local email delivery')}</strong><p>{t(verification.delivery === 'local_outbox' ? 'Email delivery is not configured on this server. Your verification link was saved to the private development outbox; no email was sent.' : 'Open the verification link in your inbox. Check your spam folder if it is missing.')}</p><p className="acct-server-message">{t(verification.message)}</p></div></div> : !busy ? <p className="acct-help">{t("If this is a local installation, the verification link may be in the server's private development outbox. Your administrator can help you retrieve it.")}</p> : null}
          {error && <p className="acct-error" role="alert">{t(error)}</p>}
          {notice && <p className="acct-notice" role="status">{t(notice)}</p>}
          {session ? <div className="acct-verify-actions"><button className="btn btn-primary" type="button" onClick={checkVerification} disabled={!!busy}>{busy === 'check' ? <LoaderCircle className="acct-spin" size={17} /> : <CheckCircle2 size={17} />}{t("I've verified my email")}</button><button className="btn btn-secondary" type="button" onClick={resendVerification} disabled={!!busy}>{busy === 'resend' ? <LoaderCircle className="acct-spin" size={17} /> : <RefreshCw size={16} />}{t('Request a new verification link')}</button><button className="acct-text-button" type="button" onClick={useAnotherAccount} disabled={!!busy}><ArrowLeft size={15} />{t('Use a different account')}</button></div> : <button className="btn btn-primary acct-wide" type="button" onClick={() => changeMode('login')} disabled={!!busy}>{t('Sign in to request another link')}<ArrowRight size={17} /></button>}
          <p className="acct-verification-plan">{t('7 days free from email verification, then $99 USD per location/month.')}<br />{t('{locations} · ${total} USD/month total. No card required to start.', { locations: locationLabel(verifiedLocationCount), total: verifiedLocationCount * 99 })}</p>
        </> : <>
          <div className="acct-tabs" role="tablist" aria-label={t('Account access')}><button type="button" role="tab" id="acct-register-tab" aria-controls="acct-access-panel" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} disabled={!!busy} onClick={() => changeMode('register')}>{t('Start free trial')}</button><button type="button" role="tab" id="acct-login-tab" aria-controls="acct-access-panel" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-active' : ''} disabled={!!busy} onClick={() => changeMode('login')}>{t('Sign in')}</button></div>
          <div role="tabpanel" id="acct-access-panel" aria-labelledby={mode === 'register' ? 'acct-register-tab' : 'acct-login-tab'}>
            <p className="acct-eyebrow">{t(mode === 'register' ? 'A LITTLE SPACE TO GROW' : 'WELCOME BACK')}</p><h2>{t(mode === 'register' ? 'Your studio starts here.' : 'Make yourself at home.')}</h2><p className="acct-intro">{t(mode === 'register' ? 'Create your workspace and start building the next chapter of your studio.' : 'Sign in to your studio workspace to pick up where you left off.')}</p>
            {mode === 'register' && <div className="acct-trial-offer"><span><Clock3 size={18} />{t('7 days free')}</span><strong>{t('Then ${total}', { total: locationCount * 99 })}<small>{t('USD / month total')}</small></strong><p>{t('$99 USD per location/month · {locations} · No card required', { locations: locationLabel(locationCount) })}</p></div>}
            <form onSubmit={authenticate} className="acct-form" noValidate>
              {mode === 'register' && <div className="acct-form-row"><label>{t('Your name')}<input name="name" autoComplete="name" placeholder={t('Your full name')} value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required disabled={!!busy} /></label><label>{t('Studio name')}<input name="studioName" autoComplete="organization" placeholder={t('Your nail studio')} value={studioName} onChange={(event) => setStudioName(event.target.value)} maxLength={100} required disabled={!!busy} /></label></div>}
              {mode === 'register' && <label>{t('Number of locations')}<select name="locationCount" value={locationCount} onChange={(event) => setLocationCount(Number(event.target.value))} disabled={!!busy} aria-describedby="acct-locations-help">{[1, 2, 3].map((count) => <option key={count} value={count}>{t('{locations} · ${total} USD/month after trial', { locations: locationLabel(count), total: count * 99 })}</option>)}</select><span className="acct-field-help" id="acct-locations-help">{t('One workspace supports up to 3 locations, each billed at $99/month.')}</span></label>}
              <label>{t('Email address')}<input name="email" type="email" autoComplete="email" placeholder={t('you@yourstudio.com')} value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required disabled={!!busy} /></label>
              <label>{t('Password')}<div className="acct-password"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder={t(mode === 'register' ? 'At least 10 characters' : 'Your password')} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'register' ? 10 : undefined} maxLength={256} required disabled={!!busy} aria-describedby={mode === 'register' ? 'acct-password-help' : undefined} /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={t(showPassword ? 'Hide password' : 'Show password')} disabled={!!busy}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
              {mode === 'register' && <p className="acct-field-help" id="acct-password-help">{t('Use a unique password with at least 10 characters.')}</p>}
              {error && <p className="acct-error" role="alert">{t(error)}</p>}
              <button className="btn btn-primary acct-wide acct-submit" type="submit" disabled={!!busy}>{busy ? <LoaderCircle className="acct-spin" size={17} /> : null}{t(busy ? mode === 'register' ? 'Creating your account…' : 'Signing in…' : mode === 'register' ? 'Create account & start free trial' : 'Sign in to your workspace')}{!busy && <ArrowRight size={17} />}</button>
            </form>
            {mode === 'register' ? <p className="acct-form-footnote">{t('Your trial starts after email verification. After 7 days, {locations} cost ${total} USD/month total ($99 per location). Subscribe when the trial ends to continue. Creating an account does not charge you.', { locations: locationLabel(locationCount), total: locationCount * 99 })}</p> : <p className="acct-form-footnote"><LockKeyhole size={13} />{t("Your studio's information stays in its own private workspace.")}</p>}
          </div>
        </>}
        <div className="acct-diagnostic-entry"><Sparkles size={19} /><div><a href="#/diagnostics">{t('Get a free Belu AI studio checkup')}<ArrowRight size={15} /></a><p>{t('See your website and booking basics before creating an account.')}</p></div></div>
        <div className="acct-demo-divider"><span>{t('Take a look first')}</span></div><button className="acct-demo-button" type="button" onClick={onDemo} disabled={!!busy}>{t('Explore interactive demo')}<ArrowRight size={16} /></button><p className="acct-demo-note">{t('No account needed. Sample data saved only in this browser.')}</p>
      </div>
      <div className="acct-form-footer"><ShieldCheck size={14} /><span>{t('Your account. Your studio. Your space.')}</span></div>
    </section>
  </main>;
}

export function BillingPanel({ session, onRefresh }: { session: Session; onRefresh: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedLocations, setSelectedLocations] = useState(session.tenant.locationCount ?? 1);
  const { subscription } = session;
  const isTrial = subscription.status === 'trialing' && subscription.access;
  const active = subscription.status === 'active';
  const pendingVerification = !session.user.emailVerified;
  const daysRemaining = subscription.trialEndsAt ? Math.max(0, Math.ceil((new Date(subscription.trialEndsAt).getTime() - Date.now()) / 86_400_000)) : 0;
  const statusLabels: Record<string, string> = { pending_verify: 'Verify email', trialing: 'Free trial', trial_expired: 'Trial ended', active: 'Active', past_due: 'Payment overdue', unpaid: 'Payment required', canceled: 'Canceled', incomplete: 'Checkout incomplete', incomplete_expired: 'Checkout expired', paused: 'Subscription paused' };
  const billingUnconfigured = session.billingConfigured === false;
  const usesPortal = ['active', 'past_due', 'unpaid', 'incomplete', 'paused'].includes(subscription.status);
  const quantity = subscription.quantity ?? session.tenant.locationCount ?? 1;
  const monthlyTotal = subscription.monthlyTotal ?? quantity * 99;
  const canChangeLocations = !pendingVerification && subscription.canChangeLocations;
  useEffect(() => { setSelectedLocations(session.tenant.locationCount ?? 1); }, [session.tenant.locationCount]);

  async function saveLocations() {
    if (busy || !canChangeLocations || selectedLocations === quantity) return;
    setBusy('locations'); setError(''); setNotice('');
    try {
      await accountRequest<AuthResponse>('/api/billing/locations', { locationCount: selectedLocations }, session.tenant.id);
      await onRefresh();
      setNotice('Location count updated. Your monthly total has been refreshed from the server.');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(''); }
  }

  async function refresh() {
    setBusy('refresh'); setError(''); setNotice('');
    try { await onRefresh(); setNotice('Subscription status refreshed from the server.'); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(''); }
  }

  async function openBilling(kind: 'checkout' | 'portal') {
    if (busy) return;
    setBusy(kind); setError(''); setNotice('');
    try {
      const result = await accountRequest<{ url: string }>(`/api/billing/${kind}`, {}, session.tenant.id);
      const url = new URL(result.url);
      const expectedHost = kind === 'checkout' ? 'checkout.stripe.com' : 'billing.stripe.com';
      if (url.protocol !== 'https:' || url.hostname !== expectedHost || url.username || url.password || (url.port && url.port !== '443')) throw new AccountError('The billing server returned an unexpected checkout address. Please try again or contact your workspace administrator.');
      window.location.assign(url.toString());
    } catch (cause) { setError(errorMessage(cause)); setBusy(''); }
  }

  const locationLabel = (count: number) => t(count === 1 ? '{count} location' : '{count} locations', { count });
  return <section className="acct-billing" aria-label={t('Workspace subscription')}>
    <div className="acct-billing-heading"><div><p className="acct-eyebrow">{t('YOUR WORKSPACE PLAN')}</p><h2>{t('A little room to grow.')}</h2><p>{session.tenant.name}</p></div><span className={`acct-plan-status ${active || isTrial ? 'acct-status-positive' : ''}`}>{active || isTrial ? <CheckCircle2 size={14} /> : <Clock3 size={14} />}{t(statusLabels[subscription.status] ?? 'Payment required')}</span></div>
    <div className="acct-billing-grid"><div className="acct-plan-price"><span>{t('Studio plan · $99 per location/month')}</span><strong>${monthlyTotal}<small>{t('USD / month total')}</small></strong><p>{t('{locations} × $99 USD. Up to 3 locations in one workspace.', { locations: locationLabel(quantity) })}</p><ul><li><Check size={16} />{t('A private workspace for your studio')}</li><li><Check size={16} />{t('Designs, campaigns, and client records')}</li><li><Check size={16} />{t('An integrated Belu AI workspace')}</li></ul></div><div className="acct-subscription-detail">
      <div><span><MailCheck size={16} />{t('Email')}</span><strong>{t(session.user.emailVerified ? 'Verified' : 'Verification required')}</strong></div><div><span><Store size={16} />{t('Selected locations')}</span><strong>{t('{count} × $99/month', { count: quantity })}</strong></div><div><span><Clock3 size={16} />{t(isTrial ? 'Trial ends' : 'Trial end date')}</span><strong>{t(readableDate(subscription.trialEndsAt, locale))}</strong></div><div><span><LockKeyhole size={16} />{t('Workspace access')}</span><strong>{t(subscription.access ? 'Available' : pendingVerification ? 'Verify your email' : 'Subscription required')}</strong></div>
      {isTrial ? <p className="acct-trial-message">{t(daysRemaining === 1 ? '{days} day left in your free trial. No payment is collected during the trial. After it ends, subscribe for ${total} USD/month for {locations}.' : '{days} days left in your free trial. No payment is collected during the trial. After it ends, subscribe for ${total} USD/month for {locations}.', { days: daysRemaining, total: monthlyTotal, locations: locationLabel(quantity) })}</p> : active ? <p className="acct-trial-message">{t('Your paid subscription is active at ${total} USD/month. Manage your payment details and cancellation through the billing portal.', { total: monthlyTotal })}</p> : pendingVerification ? <p className="acct-trial-message">{t('Verify your email to start your 7-day free trial. No card is needed.')}</p> : usesPortal ? <p className="acct-trial-message">{t('Your subscription needs attention. Open the billing portal to review payment details. {locations} cost ${total} USD/month total.', { locations: locationLabel(quantity), total: monthlyTotal })}</p> : <p className="acct-trial-message">{t('Subscribe for ${total} USD/month total to continue using {locations}. Each location is $99 USD/month. Payment is completed through secure checkout.', { total: monthlyTotal, locations: locationLabel(quantity) })}</p>}
    </div></div>
    {canChangeLocations ? <div className="acct-location-editor"><div><label htmlFor="acct-billing-locations">{t('Number of locations')}</label><p>{t('Choose your locations before subscribing. Each is $99 USD/month.')}</p></div><div className="acct-location-controls"><select id="acct-billing-locations" value={selectedLocations} onChange={(event) => setSelectedLocations(Number(event.target.value))} disabled={!!busy}>{[1, 2, 3].map((count) => <option key={count} value={count}>{t('{locations} · ${total}/month', { locations: locationLabel(count), total: count * 99 })}</option>)}</select><button className="btn btn-secondary" type="button" onClick={saveLocations} disabled={!!busy || selectedLocations === quantity}>{busy === 'locations' ? <LoaderCircle className="acct-spin" size={16} /> : <Check size={16} />}{t('Save locations')}</button></div>{selectedLocations !== quantity && <p className="acct-location-preview" role="status">{t('Proposed total: ${total} USD/month for {locations}. Save to apply this quantity.', { total: selectedLocations * 99, locations: locationLabel(selectedLocations) })}</p>}</div> : !pendingVerification ? <p className="acct-location-managed">{t(usesPortal ? 'Locations stay fixed during an existing subscription. To choose another quantity, cancel through billing and update the location count after the subscription ends.' : 'Location quantity is locked while checkout is in progress. Continue your existing checkout, or try again after it expires.')}</p> : null}
    {billingUnconfigured && <div className="acct-billing-unavailable"><CreditCard size={19} /><div><strong>{t('Payments are not connected yet.')}</strong><p>{t('This installation has not configured live billing. No checkout or subscription purchase is available until the administrator connects Stripe.')}</p></div></div>}
    {error && <p className="acct-error" role="alert">{t(error)}</p>}{notice && <p className="acct-notice" role="status">{t(notice)}</p>}
    <div className="acct-billing-actions"><button className="btn btn-primary" type="button" disabled={!!busy || billingUnconfigured || pendingVerification || isTrial || (canChangeLocations && selectedLocations !== quantity)} onClick={() => openBilling(usesPortal ? 'portal' : 'checkout')}>{busy === 'checkout' || busy === 'portal' ? <LoaderCircle size={16} className="acct-spin" /> : <CreditCard size={16} />}{usesPortal ? t('Manage billing') : isTrial ? t('Subscribe after your trial') : t('Subscribe for ${total}/month', { total: monthlyTotal })}{!isTrial && <ExternalLink size={15} />}</button><button className="btn btn-secondary" type="button" onClick={refresh} disabled={!!busy}>{busy === 'refresh' ? <LoaderCircle size={16} className="acct-spin" /> : <RefreshCw size={16} />}{t('Refresh status')}</button></div>
    <p className="acct-billing-footnote">{t('Subscription access is confirmed by the server after payment verification. Opening or returning from checkout does not activate a plan.')}</p>
  </section>;
}
