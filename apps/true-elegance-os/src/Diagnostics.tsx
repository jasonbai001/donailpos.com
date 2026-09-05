import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, AlertCircle, CheckCircle2, ChevronDown, CircleHelp, Download, Globe2, LoaderCircle, MapPin, Search, ShieldCheck, Smartphone, Sparkles, X } from 'lucide-react';
import { Brand, Photo } from './ui';
import { LanguageSwitcher, useI18n } from './I18n';
import { pilotStudio } from './pilot';
import './diagnostics.css';

export interface DiagnosticInput {
  studioName: string;
  city: string;
  website: string;
  phone: string;
  address: string;
  googleProfileUrl: string;
  bookingUrl: string;
  instagramUrl: string;
}
type CheckStatus = 'pass' | 'attention' | 'unknown';
interface DiagnosticCheck { id: string; titleKey: string; status: CheckStatus; evidence: string; evidenceSource: 'website' | 'owner_input' | 'unavailable'; evidenceKey?: string; evidenceParams?: Record<string, string | number>; actionKey: string; weight: number; }
interface DiagnosticCategory { id: string; nameKey: string; score: number | null; maxScore: number; checks: DiagnosticCheck[]; }
export interface DiagnosticReport { id: string; createdAt: string; studio: Partial<DiagnosticInput>; coverage: { checked: number; total: number }; score: number | null; scoreLabel: 'preliminary'; categories: DiagnosticCategory[]; limitations: string[]; }
const draftKey = 'true-elegance-diagnostic-draft';
const reportKey = 'true-elegance-diagnostic-report';
const inputKeys: (keyof DiagnosticInput)[] = ['studioName', 'city', 'website', 'phone', 'address', 'googleProfileUrl', 'bookingUrl', 'instagramUrl'];
const priorityTitles = ['Secure website access', 'Booking link', 'Tap-to-call link', 'Google Business Profile link', 'Service price information', 'Business name', 'Street address', 'Phone number', 'Page title', 'Search description', 'City mentioned on the page', 'Mobile layout setting', 'Main page heading', 'Social profile link', 'Image alternative text'];
const categoryIcons = { seo: Search, experience: Smartphone, local: MapPin };

function initialInput(): DiagnosticInput {
  const fallback: DiagnosticInput = { studioName: pilotStudio.name, city: pilotStudio.city, phone: pilotStudio.phone, address: pilotStudio.address, website: pilotStudio.website, googleProfileUrl: pilotStudio.googleProfileUrl, bookingUrl: pilotStudio.bookingUrl, instagramUrl: pilotStudio.instagramUrl };
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (saved && typeof saved === 'object') for (const key of Object.keys(fallback) as (keyof DiagnosticInput)[]) if (typeof saved[key] === 'string') fallback[key] = saved[key];
  } catch { /* The form still works when browser storage is unavailable. */ }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isDiagnosticReport(value: unknown, draft: DiagnosticInput): value is DiagnosticReport {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))) return false;
  const studio = value.studio;
  if (!isRecord(studio) || typeof studio.studioName !== 'string' || !studio.studioName.trim() || studio.studioName.trim() !== draft.studioName.trim() || typeof studio.city !== 'string' || !studio.city.trim()) return false;
  if (!inputKeys.every((key) => !Object.hasOwn(studio, key) || typeof studio[key] === 'string')) return false;
  if (value.scoreLabel !== 'preliminary' || !(value.score === null || typeof value.score === 'number' && Number.isFinite(value.score) && value.score >= 0 && value.score <= 100)) return false;
  if (!isRecord(value.coverage) || !Number.isInteger(value.coverage.checked) || !Number.isInteger(value.coverage.total) || Number(value.coverage.checked) < 0 || Number(value.coverage.total) < 1 || Number(value.coverage.checked) > Number(value.coverage.total)) return false;
  if (!Array.isArray(value.limitations) || !value.limitations.every((item) => typeof item === 'string') || !Array.isArray(value.categories) || !value.categories.length) return false;
  let total = 0, checked = 0;
  for (const group of value.categories) {
    if (!isRecord(group) || typeof group.id !== 'string' || typeof group.nameKey !== 'string' || !Array.isArray(group.checks) || !Number.isInteger(group.maxScore) || Number(group.maxScore) < 0) return false;
    if (!(group.score === null || typeof group.score === 'number' && Number.isFinite(group.score) && group.score >= 0 && group.score <= Number(group.maxScore))) return false;
    for (const check of group.checks) {
      if (!isRecord(check) || !['id', 'titleKey', 'evidence', 'actionKey'].every((key) => typeof check[key] === 'string') || !['pass', 'attention', 'unknown'].includes(String(check.status)) || !['website', 'owner_input', 'unavailable'].includes(String(check.evidenceSource)) || typeof check.weight !== 'number' || !Number.isFinite(check.weight) || check.weight < 0) return false;
      if (check.evidenceKey !== undefined && typeof check.evidenceKey !== 'string') return false;
      if (check.evidenceParams !== undefined && (!isRecord(check.evidenceParams) || !Object.values(check.evidenceParams).every((item) => typeof item === 'string' || typeof item === 'number' && Number.isFinite(item)))) return false;
      total += 1;
      if (check.status !== 'unknown') checked += 1;
    }
  }
  return total === value.coverage.total && checked === value.coverage.checked;
}

function restoreReport(draft: DiagnosticInput): DiagnosticReport | null {
  try {
    const savedDraft: unknown = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (!isRecord(savedDraft) || typeof savedDraft.studioName !== 'string' || savedDraft.studioName.trim() !== draft.studioName.trim()) return null;
    const saved: unknown = JSON.parse(sessionStorage.getItem(reportKey) ?? 'null');
    return isDiagnosticReport(saved, draft) ? saved : null;
  } catch { return null; }
}

function reportInput(report: DiagnosticReport): DiagnosticInput {
  // Use the checked details, so later draft edits cannot relabel an older report.
  return Object.fromEntries(inputKeys.map((key) => [key, report.studio[key] ?? ''])) as unknown as DiagnosticInput;
}

export default function Diagnostics({ onRegister }: { onRegister?: (input: DiagnosticInput) => void }) {
  const { t, locale } = useI18n();
  const [input, setInput] = useState<DiagnosticInput>(initialInput);
  const [report, setReport] = useState<DiagnosticReport | null>(() => restoreReport(input));
  const [submittedInput, setSubmittedInput] = useState<DiagnosticInput | null>(() => report ? reportInput(report) : null);
  const [restored, setRestored] = useState(() => Boolean(report));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageNote, setStorageNote] = useState('');
  const [showForm, setShowForm] = useState(() => !report);
  const [showMore, setShowMore] = useState(false);
  const [filter, setFilter] = useState<'all' | CheckStatus>(() => report?.categories.some((item) => item.checks.some((check) => check.status === 'attention')) ? 'attention' : 'all');
  const [category, setCategory] = useState('all');
  const requestRef = useRef<AbortController | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);
  const extraDetailsCount = [input.phone, input.address, input.bookingUrl, input.googleProfileUrl, input.instagramUrl].filter((value) => value.trim()).length;
  useEffect(() => () => requestRef.current?.abort(), []);

  function field(key: keyof DiagnosticInput, value: string) { setInput((current) => ({ ...current, [key]: value })); }
  function saveDraft(value: DiagnosticInput) {
    try { sessionStorage.setItem(draftKey, JSON.stringify(value)); return true; }
    catch { setStorageNote('Your browser could not save the form. You can still continue, but may need to enter your studio details again.'); return false; }
  }

  async function diagnose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loadingRef.current) return;
    const cleaned = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value.trim()])) as unknown as DiagnosticInput;
    if (!cleaned.studioName || !cleaned.city) { setError('Enter your studio name and city to start.'); return; }
    for (const key of ['website', 'googleProfileUrl', 'bookingUrl', 'instagramUrl'] as const) {
      if (!cleaned[key]) continue;
      try { const url = new URL(cleaned[key]); if (url.protocol !== 'https:' || url.username || url.password) throw new Error(); }
      catch { setError('Use complete HTTPS links, such as https://yourstudio.com.'); return; }
    }
    loadingRef.current = true;
    setBusy(true); setError(''); setStorageNote('');
    const controller = new AbortController(); requestRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort('timeout'), 45_000);
    try {
      const response = await fetch('/api/diagnostics', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(cleaned), signal: controller.signal });
      let result;
      try { result = await response.json(); } catch { throw new Error('The server returned an incomplete report. Please try again.'); }
      if (!response.ok) throw new Error(result.error?.message ?? 'The studio check could not be completed. Please try again.');
      if (!isDiagnosticReport(result, cleaned)) throw new Error('The server returned an incomplete report. Please try again.');
      setReport(result); setSubmittedInput(reportInput(result)); saveDraft(cleaned); setShowForm(false); setCategory('all'); setRestored(false);
      try { sessionStorage.setItem(reportKey, JSON.stringify(result)); } catch { /* The report remains available for download. */ }
      setFilter(result.categories.some((item: DiagnosticCategory) => item.checks.some((check) => check.status === 'attention')) ? 'attention' : 'all');
      window.requestAnimationFrame(() => reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (cause) {
      setError(controller.signal.aborted ? controller.signal.reason === 'timeout' ? 'The check took too long. Try again, or run a basic check without a website.' : 'The check was stopped. Your inputs are still here.' : cause instanceof TypeError ? 'The studio check could not be reached. Check your connection and try again.' : cause instanceof Error ? cause.message : 'The studio check could not be completed. Please try again.');
    } finally { window.clearTimeout(timeout); setBusy(false); loadingRef.current = false; requestRef.current = null; }
  }

  function register() {
    if (!report || !submittedInput) return;
    saveDraft(submittedInput);
    if (onRegister) onRegister(submittedInput);
    else window.location.hash = `/register?studio=${encodeURIComponent(submittedInput.studioName)}`;
  }

  function download() {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'belu-studio-checkup.json'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const checks = report?.categories.flatMap((group) => group.checks.map((check) => ({ ...check, categoryId: group.id, categoryName: group.nameKey }))) ?? [];
  const counts = { all: checks.length, attention: checks.filter((check) => check.status === 'attention').length, unknown: checks.filter((check) => check.status === 'unknown').length, pass: checks.filter((check) => check.status === 'pass').length };
  const ordered = checks.filter((check) => (filter === 'all' || check.status === filter) && (category === 'all' || check.categoryId === category)).sort((a, b) => {
    const rank = { attention: 0, unknown: 1, pass: 2 };
    return rank[a.status] - rank[b.status] || priorityTitles.indexOf(a.titleKey) - priorityTitles.indexOf(b.titleKey);
  });
  const statusText = (status: CheckStatus) => t(status === 'pass' ? 'Present' : status === 'attention' ? 'Needs attention' : 'Not verified');
  const statusIcon = (status: CheckStatus) => status === 'pass' ? <CheckCircle2 size={19} /> : status === 'attention' ? <AlertCircle size={19} /> : <CircleHelp size={19} />;
  const sourceText = (source: DiagnosticCheck['evidenceSource']) => t(source === 'website' ? 'Website evidence' : source === 'owner_input' ? 'Information you provided' : 'Not independently verified');

  return <main className="diag-page">
    <header className="diag-header"><a href="#/register" aria-label={t('Back to True Elegance OS')}><Brand /></a><div><span className="diag-belu-label"><Sparkles size={16} />Belu AI</span><LanguageSwitcher /></div></header>
    <div className="diag-container">
      <section className={`diag-intro ${report ? 'diag-intro-compact' : ''}`}>
        <div><p className="diag-eyebrow">{t('YOUR STUDIO, FROM A CLIENT’S POINT OF VIEW')}</p><h1>{t('How easy is it to')}<br /><em>{t('choose your studio?')}</em></h1><p>{t('See what your website and business details say about your studio. Get a clear list of what is present, what needs attention, and what still needs checking.')}</p><span className="diag-free-note"><ShieldCheck size={15} />{t('Free studio checkup. No account needed.')}</span></div>
        {!report && <div className="diag-visual"><Photo image={1} label={t('Illustrative French manicure design')} className="diag-photo" /><span className="diag-visual-note">{t('From first impression')}<br /><em>{t('to the next appointment.')}</em></span><span className="diag-photo-source">{t('Illustrative design sample')}</span></div>}
      </section>

      <section className="diag-input-card" aria-label={t('Studio details for your checkup')}>
        <button type="button" className="diag-form-heading" disabled={busy} onClick={() => setShowForm(!showForm)} aria-expanded={showForm} aria-controls="diag-checkup-form"><span><span className="diag-step-mark"><Search size={18} /></span><span><strong>{t(report ? 'Review your studio details' : 'Start with your studio')}</strong><small>{report ? submittedInput?.studioName : t('Your name and city are enough for a basic check.')}</small></span></span><ChevronDown size={19} className={showForm ? 'diag-rotated' : ''} /></button>
        {showForm && <form id="diag-checkup-form" className="diag-form" onSubmit={diagnose} noValidate><fieldset disabled={busy}>
          <div className="diag-form-grid"><label>{t('Studio name')}<input name="studioName" value={input.studioName} onChange={(event) => field('studioName', event.target.value)} maxLength={150} required autoComplete="organization" placeholder={t('Your nail studio')} /></label><label>{t('City')}<input name="city" value={input.city} onChange={(event) => field('city', event.target.value)} maxLength={120} required placeholder={t('City, state or province')} /></label><label className="diag-wide-field">{t('Website')}<span>{t('Optional · Public homepage only')}</span><div className="diag-url-input"><Globe2 size={18} /><input name="website" value={input.website} onChange={(event) => field('website', event.target.value)} type="url" maxLength={2048} placeholder="https://yourstudio.com" /></div><small>{t('Add your homepage for a website scan, or leave it blank for a basic information check.')}</small></label></div>
          <button className="diag-more-toggle" type="button" onClick={() => setShowMore(!showMore)} aria-expanded={showMore} aria-controls="diag-more-fields">{showMore ? t('Hide booking and local details') : extraDetailsCount ? t('Review booking and local details ({count} provided)', { count: extraDetailsCount }) : t('Add booking and local details')}<ChevronDown size={15} className={showMore ? 'diag-rotated' : ''} /></button>
          {showMore && <div className="diag-form-grid diag-more-fields" id="diag-more-fields"><label>{t('Phone number')}<input name="phone" value={input.phone} onChange={(event) => field('phone', event.target.value)} type="tel" maxLength={60} autoComplete="tel" placeholder={t('Public business phone')} /></label><label>{t('Street address')}<input name="address" value={input.address} onChange={(event) => field('address', event.target.value)} maxLength={250} autoComplete="street-address" placeholder={t('Your studio address')} /></label><label>{t('Booking link')}<input name="bookingUrl" value={input.bookingUrl} onChange={(event) => field('bookingUrl', event.target.value)} type="url" maxLength={2048} placeholder="https://…" /></label><label>{t('Google Business Profile link')}<input name="googleProfileUrl" value={input.googleProfileUrl} onChange={(event) => field('googleProfileUrl', event.target.value)} type="url" maxLength={2048} placeholder="https://maps.google.com/…" /></label><label className="diag-wide-field">{t('Instagram profile')}<input name="instagramUrl" value={input.instagramUrl} onChange={(event) => field('instagramUrl', event.target.value)} type="url" maxLength={2048} placeholder="https://www.instagram.com/…" /></label></div>}
          {error && <p className="diag-error" role="alert">{t(error)}</p>}
          <div className="diag-form-actions"><p>{t('Only public pages and the details you enter are checked. No rankings or revenue estimates are invented.')}</p><button type="submit" className="btn btn-primary">{busy ? <LoaderCircle size={18} className="diag-spin" /> : <Sparkles size={18} />}{t(busy ? 'Checking available evidence…' : report ? 'Run the check again' : 'Run my studio check')}<ArrowRight size={17} /></button></div>
        </fieldset></form>}
        {busy && <div className="diag-loading" role="status"><LoaderCircle size={17} className="diag-spin" /><span>{t('Belu AI is checking the information available. This may take a moment.')}</span><button type="button" onClick={() => requestRef.current?.abort()}><X size={15} />{t('Stop')}</button></div>}
      </section>
      {storageNote && <p className="diag-storage-note" role="status">{t(storageNote)}</p>}

      {report && <div className="diag-report" ref={reportRef}>
        <div className="diag-report-heading"><div><p className="diag-eyebrow">{t('YOUR PRELIMINARY STUDIO REPORT')}</p><h2>{submittedInput?.studioName}</h2><p>{submittedInput?.city} <span aria-hidden="true">·</span> {new Date(report.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</p></div><button className="btn btn-secondary" type="button" onClick={download}><Download size={17} />{t('Download report')}</button></div>
        {restored && <p className="diag-saved-note" role="status"><CheckCircle2 size={17} />{t('Restored from this browser session. The original check time is shown above. Run the check again to refresh the evidence.')}</p>}
        <div className="diag-report-grid">
          <aside className="diag-score-card"><p className="diag-eyebrow">{t('PRELIMINARY SCORE')}</p><div className="diag-score-display" aria-label={report.score === null ? t('Not enough evidence for a score') : t('Preliminary score: {score} out of 100', { score: report.score })}><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="51" className="diag-score-track" /><circle cx="60" cy="60" r="51" className="diag-score-value" strokeDasharray="320.45" strokeDashoffset={320.45 * (1 - Math.min(100, Math.max(0, report.score ?? 0)) / 100)} /></svg><strong>{report.score === null ? '—' : report.score}<small>{report.score === null ? t('Not scored yet') : t('out of 100')}</small></strong></div><h3>{t(report.score === null ? 'More evidence, a clearer picture.' : 'A starting point for your studio.')}</h3><p>{t('Based on {checked} of {total} checks.', { checked: report.coverage.checked, total: report.coverage.total })}</p><div className="diag-coverage"><span><CheckCircle2 size={16} />{t('{count} present', { count: counts.pass })}</span><span><AlertCircle size={16} />{t('{count} need attention', { count: counts.attention })}</span><span><CircleHelp size={16} />{t('{count} not verified', { count: counts.unknown })}</span></div><p className="diag-score-explainer">{t('Only assessed checks count toward this score. Unknown items are excluded. At least 8 checks are needed for an overall score.')}</p><div className="diag-score-footnote"><ShieldCheck size={17} /><span>{t('This is an initial information check, not a verified search ranking or business performance audit.')}</span></div></aside>
          <div className="diag-findings">
            <div className="diag-category-grid">{report.categories.map((group) => { const Icon = categoryIcons[group.id as keyof typeof categoryIcons] ?? Search; const unknown = group.checks.filter((check) => check.status === 'unknown').length; return <button key={group.id} type="button" className={`diag-category-card ${category === group.id ? 'is-selected' : ''}`} onClick={() => setCategory(category === group.id ? 'all' : group.id)} aria-pressed={category === group.id}><Icon size={20} /><strong>{t(group.nameKey)}</strong><span className="diag-category-score">{group.maxScore ? `${group.score ?? 0}/${group.maxScore}` : '—'}<small>{t('assessed checks present')}</small></span><div className="diag-category-track"><span style={{ width: `${group.maxScore ? (group.score ?? 0) / group.maxScore * 100 : 0}%` }} /></div><span className="diag-category-unknown">{t('{count} not verified', { count: unknown })}</span></button>; })}</div>
            <div className="diag-findings-header"><div><h3>{t('What to work on next')}</h3><p>{t('A suggested order, with the evidence behind each finding.')}</p></div>{category !== 'all' && <button type="button" className="diag-text-button" onClick={() => setCategory('all')}>{t('All categories')}<X size={14} /></button>}</div>
            <div className="diag-filters" aria-label={t('Filter report findings')}>{(['attention', 'unknown', 'pass', 'all'] as const).map((value) => <button key={value} type="button" className={filter === value ? 'is-selected' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(value === 'all' ? 'All findings' : value === 'attention' ? 'Needs attention' : value === 'unknown' ? 'Not verified' : 'Present')}<span>{counts[value]}</span></button>)}</div>
            <div className="diag-check-list">{ordered.map((check, index) => <article className={`diag-check-card diag-check-${check.status}`} key={check.id}><div className="diag-check-heading"><span className="diag-check-icon">{statusIcon(check.status)}</span><div><p>{t(check.categoryName)} <span aria-hidden="true">·</span> {t(check.status === 'attention' && index < 3 ? 'Suggested first' : check.status === 'unknown' ? 'Confirm this detail' : check.status === 'pass' ? 'Keep this up to date' : 'Next step')}</p><h4>{t(check.titleKey)}</h4></div><span className={`diag-status diag-status-${check.status}`}>{statusText(check.status)}</span></div><p className="diag-action">{t(check.status === 'pass' ? 'Keep this information accurate and review it when your studio changes.' : check.status === 'unknown' ? 'Verify this detail on your live site or with the studio before making changes.' : check.actionKey)}{check.status === 'unknown' && <span className="diag-possible-action">{t('After verifying, if needed: {action}', { action: t(check.actionKey) })}</span>}</p><details className="diag-evidence"><summary>{t('View evidence')}<ChevronDown size={15} /></summary><div><span className="diag-evidence-source">{sourceText(check.evidenceSource)}</span><p>{check.evidenceKey ? t(check.evidenceKey, check.evidenceParams) : t(check.evidence)}</p></div></details></article>)}</div>
            {!ordered.length && <div className="diag-empty"><CheckCircle2 size={25} /><h4>{t('No findings in this view.')}</h4><p>{t('Choose another category or status to see the rest of your report.')}</p><button type="button" className="diag-text-button" onClick={() => { setCategory('all'); setFilter('all'); }}>{t('Show all findings')}<ArrowRight size={15} /></button></div>}
          </div>
        </div>
        <section className="diag-limitations"><CircleHelp size={20} /><div><h3>{t('What this report can tell you')}</h3><p>{t('Website checks inspect the public homepage. Business details you provide are labeled separately and have not been independently verified.')}</p>{report.limitations.length > 0 && <ul>{report.limitations.map((limitation) => <li key={limitation}>{t(limitation)}</li>)}</ul>}</div></section>
        <section className="diag-register-card"><div><p className="diag-eyebrow">{t('MAKE THE NEXT STEP A LITTLE EASIER')}</p><h2>{t('Turn your findings into a plan.')}</h2><p>{t('Create your studio workspace to bring your details into a 7-day free trial. Keep this report as your starting point for improvements.')}</p><span>{t('Then $99 USD per location/month. No card required to start.')}</span></div><div><button type="button" className="btn btn-primary" onClick={register}>{t('Create my studio workspace')}<ArrowUpRight size={18} /></button><button type="button" className="diag-text-button" onClick={download}><Download size={16} />{t('Keep a copy of this report')}</button></div></section>
      </div>}
      <footer className="diag-footer"><a href="#/register"><ArrowLeft size={15} />{t('Back to True Elegance OS')}</a><span>{t('Belu AI studio checkup · Evidence before assumptions.')}</span></footer>
    </div>
  </main>;
}
