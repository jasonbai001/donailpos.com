import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, ImagePlus, MapPin, Phone, Sparkles, X } from 'lucide-react';
import { Brand, Photo } from './ui';
import type { AppState, BookingInput, CampaignEvent, Design } from './types';
import { LanguageSwitcher, useI18n } from './I18n';
import './customer.css';

interface Props {
  state: AppState;
  campaignId: string;
  onBack: () => void;
  onEvent: (campaignId: string, event: CampaignEvent) => void;
  onSubmit: (input: BookingInput) => string | Promise<string>;
  publicMode?: boolean;
  previewOnly?: boolean;
  acceptingRequests?: boolean;
}

type Receipt = { id: string; design: Design; name: string; appointmentAt: string };
const money = (amount: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
const fullDate = (date: string, locale: string) => new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(date));
const timeOptions = [{ value: '11:00' }, { value: '13:30' }, { value: '15:00' }];

function sampleDates() {
  return Array.from({ length: 4 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index + 1);
    date.setHours(12, 0, 0, 0);
    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
    };
  });
}

export default function CustomerView({ state, campaignId, onBack, onEvent, onSubmit, publicMode = false, previewOnly = false, acceptingRequests = true }: Props) {
  const { t, locale } = useI18n();
  const studioName = (typeof state.studio.name === 'string' ? state.studio.name.trim() : '') || t('Selected studio');
  const studioCity = typeof state.studio.city === 'string' ? state.studio.city.trim() : '';
  const campaign = state.campaigns.find((item) => item.id === campaignId);
  const designs = state.designs.filter((design) => campaign?.designIds.includes(design.id) && design.approved);
  const [selectedId, setSelectedId] = useState(designs[0]?.id ?? '');
  const selected = designs.find((design) => design.id === selectedId) ?? designs[0];
  const accepting = acceptingRequests && campaign?.status === 'live' && !!selected;
  const [panel, setPanel] = useState<'preview' | 'booking' | null>(null);
  const [sampleReady, setSampleReady] = useState(false);
  const [localPhoto, setLocalPhoto] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [client, setClient] = useState<'new' | 'returning' | 'unknown'>('unknown');
  const [consent, setConsent] = useState(false);
  const [dates] = useState(sampleDates);
  const [date, setDate] = useState(dates[0].value);
  const [time, setTime] = useState('13:30');
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const seen = useRef(new Set<string>());
  const firstTouches = useRef(new Map<string, string>());
  const dialogRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const submitGuard = useRef(false);
  if (!firstTouches.current.has(campaignId)) firstTouches.current.set(campaignId, new Date().toISOString());

  useEffect(() => {
    if (campaign && !seen.current.has(campaignId)) {
      seen.current.add(campaignId);
      onEvent(campaignId, 'view');
    }
  }, [campaignId, campaign, onEvent]);

  useEffect(() => () => { if (localPhoto) URL.revokeObjectURL(localPhoto); }, [localPhoto]);

  useEffect(() => {
    if (!selected) setPanel(null);
  }, [selected]);

  useEffect(() => {
    if (receipt && dialogRef.current) {
      dialogRef.current.scrollTop = 0;
      dialogRef.current.focus();
    }
  }, [receipt]);

  useEffect(() => {
    if (!panel) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = dialogRef.current;
    dialog?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) setPanel(null);
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')).filter((element) => element.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', keydown);
      previous?.focus();
    };
  }, [panel, submitting]);

  function chooseLook(design: Design) {
    setSelectedId(design.id);
    setSampleReady(false);
    setReceipt(null);
    submitGuard.current = false;
  }

  function openBooking() {
    if (!accepting) return;
    setFormError('');
    setReceipt(null);
    submitGuard.current = false;
    setPanel('booking');
    onEvent(campaignId, 'booking_click');
  }

  function useSample() {
    if (!sampleReady) onEvent(campaignId, 'try_on');
    setSampleReady(true);
    setLocalPhoto('');
    setPhotoError('');
  }

  function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('This photo is larger than 5 MB. Choose a smaller image.');
      return;
    }
    setPhotoError('');
    setSampleReady(false);
    setLocalPhoto(URL.createObjectURL(file));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current) return;
    if (!accepting || !selected) { setFormError('This collection is no longer accepting requests. Please contact the studio for availability.'); return; }
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Enter your name and a valid email address to continue.');
      return;
    }
    submitGuard.current = true;
    setSubmitting(true);
    setFormError('');
    const appointmentAt = new Date(`${date}T${time}:00`).toISOString();
    try {
      const id = await onSubmit({ campaignId, designId: selected.id, name: name.trim(), email: email.trim(), newClient: client === 'unknown' ? null : client === 'new', appointmentAt, touchAt: firstTouches.current.get(campaignId)!, consent });
      setReceipt({ id, design: selected, name: name.trim(), appointmentAt });
    } catch (error) {
      submitGuard.current = false;
      setFormError(error instanceof Error ? error.message : 'The request could not be saved. Please try again.');
    } finally { setSubmitting(false); }
  }

  const priceFrom = (amount: number) => t('From {price}', { price: money(amount) });
  const durationLabel = (minutes: number) => t('{minutes} min', { minutes });
  return (
    <div className="customer-view">
      <div className="cv-prototype-bar">
        {publicMode ? <span>{t('Selected studio')}: {studioName}</span> : <button type="button" onClick={onBack}><ArrowLeft size={13} />{t('Back to studio')}</button>}
        <span>{t(publicMode ? 'Appointment requests · Confirmed by the studio' : 'Interactive prototype · No real appointments')}</span>
      </div>
      <div className="cv-language-switcher"><LanguageSwitcher /></div>
      <header className="cv-store-header">
        <button type="button" onClick={() => document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' })} className="cv-store-logo" aria-label={t('{studio} collection', { studio: studioName })}><span className="cv-flower" aria-hidden="true">✳</span><span>{studioName}<small>{t('NAILS, WITH A LITTLE PERSONALITY.')}</small></span></button>
        {studioCity ? <span className="cv-location"><MapPin size={14} />{studioCity}</span> : null}
      </header>
      {!campaign || !selected ? (
        <main className="cv-unavailable">
          <Sparkles size={30} />
          <p className="eyebrow">{t('Collection unavailable')}</p><h1>{t('A new look is on its way.')}</h1>
          <p>{t(publicMode ? 'This collection has no available looks. Please contact the studio for its latest collection.' : 'This collection has no approved looks available. Return to the studio to open a live collection.')}</p>
          {!publicMode && <button className="btn btn-primary" type="button" onClick={onBack}><ArrowLeft size={16} />{t('Back to studio')}</button>}
        </main>
      ) : (
        <main id="collection" className="cv-main">
          <div className="cv-collection-heading"><div><p className="eyebrow">{t('THE STUDIO EDIT')}</p><h1>{campaign.name}</h1></div><p>{t('Your next look, made personal.')}<br />{t('Find your favorite. Make it yours.')}</p></div>
          {!accepting && <div className="cv-status-notice" role="status">{t('Appointment requests are currently unavailable. Please contact the studio.')}</div>}
          <section className="cv-look-layout" aria-label={t('Choose a nail look')}>
            <div className="cv-gallery">
              <div className="cv-feature-photo"><Photo image={selected.image} label={t('{look} nail design, illustrative image', { look: selected.name })} /><span className="cv-photo-label">{t('THE LOOK')} / {selected.category}</span><span className="cv-image-note">{t('Illustrative sample image')}</span></div>
              <div className="cv-look-picker" aria-label={t('Available looks')}>
                {designs.map((design) => <button type="button" key={design.id} className={`cv-look-option ${selected.id === design.id ? 'is-selected' : ''}`} onClick={() => chooseLook(design)} aria-pressed={selected.id === design.id}><Photo image={design.image} label={design.name} /><span>{design.name}<small>{money(design.price)}</small></span>{selected.id === design.id && <span className="cv-selected-check"><Check size={12} /></span>}</button>)}
              </div>
            </div>
            <div className="cv-look-details">
              <span className="cv-approved"><span />{t('Studio-approved design')}</span><h2>{selected.name}</h2><p className="cv-look-description">{selected.description}</p>
              <div className="cv-palette" aria-label={t('Color palette')}>{selected.palette.map((color, index) => <span key={`${color}-${index}`} style={{ backgroundColor: color }} title={color} />)}<span className="cv-palette-copy">{t('A small detail. A whole mood.')}</span></div>
              <div className="cv-service-meta"><div><span className="cv-meta-label">{t('STARTING AT')}</span><strong>{money(selected.price)} <small>{t('USD')}</small></strong></div><div><span className="cv-meta-label">{t('TIME IN THE CHAIR')}</span><strong><Clock3 size={18} />{selected.duration} <small>{t('min')}</small></strong></div></div>
              <p className="cv-pricing-note">{t('Removal, extensions, and extra art may cost more. Final details and price are confirmed with the studio.')}</p>
              <button className="btn btn-primary cv-book-button" type="button" disabled={!accepting} onClick={openBooking}>{t('Book this look')}<ArrowRight size={17} /></button>
              <button className="btn btn-secondary cv-preview-button" type="button" onClick={() => setPanel('preview')}><Sparkles size={16} />{t('Preview this look')}</button>
              <p className="cv-preview-note">{t('Explore a sample preview, or book your look directly.')}</p>
              <div className="cv-studio-note"><span className="cv-flower" aria-hidden="true">✳</span><div><strong>{t('A little time, just for you.')}</strong><p>{t('Thoughtful nail art, a personal touch, and a look that feels like you.')}</p></div></div>
              {publicMode && (state.studio.address || state.studio.phone) && <div className="cv-public-contact" aria-label={t('Studio contact details')}>{state.studio.address && <span><MapPin size={15} />{state.studio.address}</span>}{state.studio.phone && <a href={`tel:${state.studio.phone.replace(/[^\d+]/g, '')}`} aria-label={t('Call {phone}', { phone: state.studio.phone })}><Phone size={15} />{state.studio.phone}</a>}</div>}
              {studioCity ? <div className="cv-attribution"><MapPin size={14} /><span>{studioCity}{!publicMode && <> <span aria-hidden="true">·</span> {t('Fictional demo studio')}</>}</span></div> : null}
            </div>
          </section>
        </main>
      )}
      <footer className="cv-footer"><span>{t('Find your next favorite.')}</span><div><small>{t('Powered by')}</small><Brand small /></div></footer>
      {panel && selected && <div className="cv-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setPanel(null); }}>
        <div className={`cv-modal ${panel === 'preview' ? 'cv-preview-modal' : 'cv-booking-modal'}`} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="cv-dialog-title" tabIndex={-1}>
          <button type="button" className="cv-close" aria-label={t('Close dialog')} disabled={submitting} onClick={() => setPanel(null)}><X size={20} /></button>
          {panel === 'preview' ? <>
            <div className="cv-preview-visual">
              {localPhoto ? <img className="cv-local-image" src={localPhoto} alt={t('Your original photo, unchanged')} onError={() => { setPhotoError('This image could not be opened. Choose another JPG, PNG, or WebP.'); setLocalPhoto(''); }} /> : <Photo image={selected.image} label={t(sampleReady ? '{look}, prepared sample preview' : '{look} reference look', { look: selected.name })} />}
              <span className="cv-preview-visual-label">{t(localPhoto ? 'YOUR ORIGINAL PHOTO · UNCHANGED' : sampleReady ? 'PREPARED SAMPLE PREVIEW' : 'YOUR SELECTED LOOK')}</span>
            </div>
            <div className="cv-preview-content">
              <p className="eyebrow">{t('A LITTLE PREVIEW')}</p><h2 id="cv-dialog-title">{t('Picture your')}<br /><em>{t('next set.')}</em></h2>
              <p className="cv-dialog-description">{selected.name} <span aria-hidden="true">·</span> {priceFrom(selected.price)}</p>
              {sampleReady ? <div className="cv-honest-notice" role="status"><CheckCircle2 size={17} /><div><strong>{t('Prepared sample preview')}</strong><p>{t('Live AI is not connected. This is a prepared image of the selected look, not a transformation of your hand.')}</p></div></div> : localPhoto ? <div className="cv-honest-notice" role="status"><ImagePlus size={17} /><div><strong>{t('Your photo stays as it is.')}</strong><p>{t('It is displayed locally and has not been transformed. Use the sample to explore the preview flow.')}</p></div></div> : <p className="cv-preview-explainer">{t('See a prepared sample of this look. Live AI try-on is not connected.')}</p>}
              <button className="btn btn-primary" type="button" onClick={useSample}>{sampleReady ? <><Check size={16} />{t('Sample preview shown')}</> : <><Sparkles size={16} />{t('Use sample hand')}</>}</button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPhoto} className="cv-hidden-input" aria-label={t('Upload your hand photo')} />
              <button className="btn btn-secondary" type="button" onClick={() => fileRef.current?.click()}><ImagePlus size={16} />{t(localPhoto ? 'Choose another photo' : 'Upload a hand photo')}</button>
              <p className="cv-photo-privacy">{t('JPG, PNG, WebP up to 5 MB. Your photo stays in this browser tab and is cleared when you leave this page. Uploaded photos are displayed unchanged.')}</p>
              {localPhoto && <button className="cv-text-button" type="button" onClick={() => { setLocalPhoto(''); setPhotoError(''); }}>{t('Remove my photo')}</button>}
              {photoError && <p className="cv-error" role="alert">{t(photoError)}</p>}
              <div className="cv-preview-booking"><span>{t('Love the look?')}</span><button type="button" className="cv-text-button" disabled={!accepting} onClick={openBooking}>{t('Book this look')}<ArrowRight size={15} /></button></div>
            </div>
          </> : receipt ? <div className="cv-receipt">
            <div className="cv-receipt-icon"><CheckCircle2 size={31} /></div><p className="eyebrow">{t('REQUEST SAVED')}</p><h2 id="cv-dialog-title">{t('Your request is saved,')}<br /><em>{receipt.name.split(' ')[0]}.</em></h2>
            <p className="cv-receipt-intro">{t(publicMode ? 'Your request is ready for the studio to review.' : 'Your demo request is ready for the studio to review.')}</p>
            <div className="cv-receipt-look"><Photo image={receipt.design.image} label={receipt.design.name} /><div><strong>{receipt.design.name}</strong><span>{priceFrom(receipt.design.price)} <span aria-hidden="true">·</span> {durationLabel(receipt.design.duration)}</span><span>{fullDate(receipt.appointmentAt, locale)}</span></div></div>
            <div className="cv-receipt-status"><span>{t('Status')}</span><strong>{t('Requested · not confirmed')}</strong></div><div className="cv-receipt-status"><span>{t(publicMode ? 'Request ID' : 'Demo request ID')}</span><code>{receipt.id}</code></div>
            <p className="cv-receipt-disclaimer">{t(publicMode ? 'Your request has been sent to the studio. The studio must confirm your service and time. No automatic email confirmation has been sent.' : previewOnly ? 'This preview request is temporary. It will be cleared when you return to the studio, without changing client records or results.' : 'No real appointment has been made and no email will be sent. You can confirm the request and record a visit in the studio workspace.')}</p>
            {!publicMode && <button className="btn btn-primary" type="button" onClick={() => { setPanel(null); onBack(); }}>{t(previewOnly ? 'Back to studio' : 'View request in studio')}<ArrowRight size={16} /></button>}
            <button className={publicMode ? 'btn btn-primary' : 'cv-text-button'} type="button" onClick={() => setPanel(null)}>{t('Back to the collection')}</button>
          </div> : <>
            <div className="cv-booking-header"><p className="eyebrow">{t('YOUR NEXT SET')}</p><h2 id="cv-dialog-title">{t('Make time for')}<br /><em>{t('something lovely.')}</em></h2><p>{t('Request a time for your selected look.')}</p></div>
            <div className="cv-booking-summary"><Photo image={selected.image} label={selected.name} /><div><strong>{selected.name}</strong><span>{priceFrom(selected.price)} <span aria-hidden="true">·</span> {durationLabel(selected.duration)}</span></div><span className="cv-request-badge">{t(publicMode ? 'Appointment request' : 'Demo request')}</span></div>
            <form className="cv-booking-form" onSubmit={submit} noValidate><fieldset className="cv-form-lock" disabled={submitting}>
              <fieldset className="cv-fieldset"><legend>{t(publicMode ? 'Preferred date' : 'Choose a sample date')}<span>{t(publicMode ? 'Subject to confirmation' : 'Sample availability')}</span></legend><div className="cv-date-options">{dates.map((option) => <button key={option.value} type="button" className={date === option.value ? 'is-selected' : ''} aria-pressed={date === option.value} onClick={() => setDate(option.value)}><span>{new Date(`${option.value}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' })}</span><strong>{new Date(`${option.value}T12:00:00`).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}</strong></button>)}</div></fieldset>
              <fieldset className="cv-fieldset"><legend>{t(publicMode ? 'Preferred time' : 'Choose a sample time')}</legend><div className="cv-time-options">{timeOptions.map((option) => <button key={option.value} type="button" className={time === option.value ? 'is-selected' : ''} aria-pressed={time === option.value} onClick={() => setTime(option.value)}>{new Date(`${date}T${option.value}:00`).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}</button>)}</div><p className="cv-field-note">{t(publicMode ? "Times are preferences in your device's local time zone. The studio must confirm availability; no live calendar is connected." : "Example times in your device's local time zone. No live calendar is connected.")}</p></fieldset>
              <div className="cv-contact-fields"><label>{t('Your name')}<input name="name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder={t('Your full name')} required maxLength={100} /></label><label>{t('Email address')}<input name="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" type="email" placeholder={t('you@example.com')} required maxLength={200} /></label></div>
              <fieldset className="cv-fieldset cv-client-fieldset"><legend>{t('Have you visited this studio before?')}</legend><div className="cv-client-options"><label><input type="radio" name="client-type" checked={client === 'new'} onChange={() => setClient('new')} />{t("I'm new here")}</label><label><input type="radio" name="client-type" checked={client === 'returning'} onChange={() => setClient('returning')} />{t("I'm a returning client")}</label><label><input type="radio" name="client-type" checked={client === 'unknown'} onChange={() => setClient('unknown')} />{t('Prefer not to say')}</label></div></fieldset>
              <label className="cv-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>{t('Email me new looks and studio offers.')}<small>{t('Optional; separate from this request.')}</small></span></label>
              {formError && <p className="cv-error" role="alert">{t(formError)}</p>}
              <button className="btn btn-primary cv-submit" type="submit" disabled={!accepting || submitting}>{t(submitting ? 'Saving request…' : publicMode ? 'Send appointment request' : 'Send demo request')}<ArrowRight size={16} /></button>
              <p className="cv-form-note">{t(publicMode ? 'Your contact details and selected look will be sent to this studio to review your request. This is not a confirmed appointment; removal, extensions, and add-ons require a separate quote.' : 'This saves a request in this browser only. Use sample contact details. A request is not a confirmed appointment; removal, extensions, and add-ons require a separate quote.')}</p>
            </fieldset></form>
          </>}
        </div>
      </div>}
    </div>
  );
}
