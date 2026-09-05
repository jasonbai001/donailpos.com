import { useI18n, LanguageSwitcher, getLanguage } from './I18n';
import { useState } from 'react';
import { ArrowRight, Check, ChevronLeft, Sparkles, CheckCircle2 } from 'lucide-react';
import type { AppState, Campaign, Channel } from './types';
import { Photo, money } from './ui';

interface Props { state: AppState; initial?: Campaign; onSave: (campaign: Campaign, publish: boolean) => void; }
const goals = ['Fill quieter hours', 'Bring in new clients', 'Launch a seasonal look'];

export default function CampaignBuilder({ state, initial, onSave }: Props) {
 const {t,language,locale}=useI18n();

  const [contentLanguage,setContentLanguage]=useState<'en'|'zh'|'ko'>('en');
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initial?.name ?? t('A little autumn, at your fingertips'));
  const [goal, setGoal] = useState(initial?.goal ?? goals[0]);
  const [channel, setChannel] = useState<Channel>(initial?.channel ?? 'Instagram');
  const [selected, setSelected] = useState<string[]>(initial?.designIds ?? ['cherry', 'cocoa']);
  const [caption, setCaption] = useState(initial?.caption ?? '');
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState('');
  const selectedDesigns = state.designs.filter(d => selected.includes(d.id));
  const canPublish = selectedDesigns.length > 0 && selectedDesigns.every(d => d.approved);

  function generate() {
    if (!name.trim() || !selected.length) { setError('Add a campaign name and choose at least one look.'); return; }
    const minPrice = Math.min(...selectedDesigns.map(d => d.price));
    if(contentLanguage==='zh'){setCaption(`给自己一点美好的时间。\n\n${state.studio.name} 精选款式：${selectedDesigns.map(d=>d.name).join('、')}。挑选喜欢的款式，提交预约请求。\n\n${money(minPrice)} 起 · ${state.studio.city}\n卸甲及复杂装饰可能另行收费，服务与时间以门店确认为准。`);setError('');setStep(2);return;}
    if(contentLanguage==='ko'){setCaption(`나를 위한 작은 시간을 준비하세요.\n\n${state.studio.name}의 추천 디자인: ${selectedDesigns.map(d=>d.name).join(', ')}. 마음에 드는 디자인을 고르고 예약을 요청하세요.\n\n${money(minPrice)}부터 · ${state.studio.city}\n제거 및 추가 아트 비용은 별도이며 서비스와 시간은 매장 확인 후 확정됩니다.`);setError('');setStep(2);return;}
    setCaption(`${goal === goals[0] ? 'Make a little time for yourself this week.' : goal === goals[1] ? 'Your next favorite nail studio is closer than you think.' : 'Meet your next signature look.'}\n\n${selectedDesigns.map(d => d.name).join(', ')} — a fresh edit from ${state.studio.name}. Preview your favorite and request your appointment.\n\nFrom ${money(minPrice)} · ${state.studio.city}\nRemoval and detailed nail art may cost extra.\n\nTry a look. Make it yours.\n#${state.studio.city.split(',')[0].replace(/\s/g, '')}Nails #NailInspiration`);
    setError(''); setStep(2);
  }
  function save(publish: boolean) {
    if (publish && (!reviewed || !canPublish)) { setError('Confirm the service details and approve every selected look before publishing.'); return; }
    const campaign: Campaign = { id: initial?.id ?? `campaign-${crypto.randomUUID().slice(0, 8)}`, name: name.trim(), goal, designIds: selected, channel, caption, status: publish ? 'live' : 'draft', createdAt: initial?.createdAt ?? new Date().toISOString(), views: initial?.views ?? 0, tryOns: initial?.tryOns ?? 0, bookingClicks: initial?.bookingClicks ?? 0 };
    try { onSave(campaign, publish); } catch (e) { setError(e instanceof Error ? e.message : 'Please review the campaign details.'); }
  }
  return <div className="campaign-builder">
    <div className="wizard-steps">{['Set your goal', 'Choose your looks', 'Review & publish'].map((s, i) => <div key={s} className={step >= i ? 'current' : ''}><span>{step > i ? <Check size={13}/> : i + 1}</span>{t(s)}</div>)}</div>
    {step === 0 ? <div className="wizard-content">
      <p className="eyebrow">{t("START WITH A GOOD REASON")}</p><h3>{t("What would a good week look like?")}</h3><p className="muted">{t("Choose what you want to grow. We’ll shape the campaign around it.")}</p>
      <label className="field">{t("Campaign name")}<input value={name} onChange={e => setName(e.target.value)} maxLength={90}/></label>
      <div className="goal-options">{goals.map((g, i) => <button key={g} onClick={() => setGoal(g)} className={`goal-option ${goal === g ? 'selected' : ''}`}><span className="radio-mark">{goal === g ? <span/> : null}</span><span><strong>{t(g)}</strong><small>{t(['Give slower days something to look forward to.', 'Introduce your studio through your best work.', 'Put your latest designs in the spotlight.'][i])}</small></span></button>)}</div>
      <label className="field">{t("Where will you share it?")}<select value={channel} onChange={e => setChannel(e.target.value as Channel)}><option>{t("Instagram")}</option><option>{t("Facebook")}</option><option value="Google Business">{t("Google Business")}</option></select></label><label className="field">{t('Content language')}<select value={contentLanguage} onChange={e=>setContentLanguage(e.target.value as 'en'|'zh'|'ko')}><option value="en">English</option><option value="zh">中文</option><option value="ko">한국어</option></select><small>{t('Interface language and campaign language can be different.')}</small></label>
    </div> : step === 1 ? <div className="wizard-content"><p className="eyebrow">{t("THE LOOKS THAT BRING THEM IN")}</p><h3>{t("A small, irresistible edit.")}</h3><p className="muted">{t("Choose the looks you want to promote. Pricing and time come from your design library.")}</p>
      <div className="pick-designs">{state.designs.map(d => <button key={d.id} className={`pick-design ${selected.includes(d.id) ? 'selected' : ''}`} onClick={() => setSelected(s => s.includes(d.id) ? s.filter(x => x !== d.id) : [...s, d.id])}><Photo image={d.image} label={d.name}/><span className="selection-check">{selected.includes(d.id) ? <Check size={15}/> : null}</span><strong>{d.name}</strong><small>{t('{price} · {minutes} min',{price:money(d.price),minutes:d.duration})}</small><span className={`small-status ${d.approved ? '' : 'warning-text'}`}>{d.approved ? t("Ready to book") : t("Needs review")}</span></button>)}</div>
      <p className="inline-note"><Sparkles size={15}/>{t("Demo generation uses a prepared, editable copy template.")}</p>
    </div> : <div className="wizard-review"><div className="social-preview"><div className="social-account"><span className="studio-avatar">{t("s.")}</span><span>{state.studio.name}<small>{t("Sponsored preview ·")}{channel}</small></span></div><Photo image={selectedDesigns[0]?.image ?? 0}/><div className="social-overlay"><small>{state.studio.name}</small><strong>{name}</strong><span>{t("TRY A LOOK. MAKE IT YOURS.")}</span></div></div><div className="review-copy"><p className="eyebrow">{t("YOUR CAMPAIGN, READY FOR A LOOK")}</p><h3>{t("Make it sound like you.")}</h3><label className="field">{t("Caption")}<textarea rows={9} value={caption} onChange={e => setCaption(e.target.value)} maxLength={2000}/></label><p className="inline-note"><Sparkles size={14}/>{t("Prepared AI draft · edit before sharing")}</p><div className="review-service-list">{selectedDesigns.map(d => <div key={d.id}><span>{d.name}</span><span>{t('{price} · {minutes} min',{price:money(d.price),minutes:d.duration})} {d.approved ? <CheckCircle2 size={13}/> : t("· Not reviewed")}</span></div>)}</div><label className="check-field"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)}/><span>{t("I’ve checked the prices, service times, and that my team can deliver these looks.")}</span></label><p className="muted fine-print">{t("Publish creates a campaign page. Nothing is posted to social media or charged.")}</p></div></div>}
    {error ? <p className="form-error" role="alert">{t(error)}</p> : null}
    <div className="wizard-footer"><button className="btn btn-ghost" onClick={() => step > 0 ? setStep(s => s - 1) : save(false)}>{step > 0 ? <><ChevronLeft size={16}/>{t("Back")}</> : t("Save draft")}</button><div>{step < 2 ? <button className="btn btn-primary" onClick={() => { if (!name.trim()) {setError('Add a campaign name.');return;} setError('');step === 1 ? generate() : setStep(1); }}>{step === 0 ? t("Choose looks") : t("Generate sample campaign")}{step === 1 ? <Sparkles size={16}/> : <ArrowRight size={16}/>}</button> : <><button className="btn btn-secondary" onClick={() => save(false)}>{t("Save draft")}</button><button className="btn btn-primary" onClick={() => save(true)} disabled={!reviewed || !canPublish}>{t("Publish campaign page")}<ArrowRight size={16}/></button></>}</div></div>
  </div>;
}
