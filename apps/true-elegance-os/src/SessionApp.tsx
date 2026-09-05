import { useI18n } from './I18n';
import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import App from './App';
import AccountGate, { type Session } from './Account';
import { initialState } from './model';
import type { AppState } from './types';
import { Brand } from './ui';
import PublicCustomer from './PublicCustomer';
import { pilotStudio } from './pilot';
import Diagnostics, { type DiagnosticInput } from './Diagnostics';

function diagnosticDraft(): Partial<DiagnosticInput> | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem('true-elegance-diagnostic-draft') ?? 'null');
    if (!saved || typeof saved.studioName !== 'string') return null;
    const fields = ['studioName', 'city', 'website', 'phone', 'address', 'bookingUrl', 'googleProfileUrl', 'instagramUrl'] as const;
    return Object.fromEntries(fields.filter(key => typeof saved[key] === 'string').map(key => [key, saved[key].slice(0, 2048)]));
  } catch { return null; }
}

export function cleanWorkspace(session: Session): AppState {
  const state = initialState();
  const draft = diagnosticDraft();
  const studio = session.tenant.name===pilotStudio.name?{...pilotStudio}:{name:session.tenant.name,city:'',address:'',bookingUrl:''};
  if (draft?.studioName === session.tenant.name) {
    const {studioName, ...details} = draft;
    Object.assign(studio, details);
  }
  return {...state, campaigns: [], bookings: [], designs: state.designs.map(d=>({...d,approved:false})), studio};
}
function validWorkspace(value: unknown): value is AppState {
  const s = value as AppState | null;
  return !!s && s.version === 1 && Array.isArray(s.designs) && Array.isArray(s.campaigns) && Array.isArray(s.bookings) && !!s.studio;
}
export default function SessionApp() {
  const [path,setPath]=useState(window.location.hash);
  useEffect(()=>{const update=()=>setPath(window.location.hash);window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  if (/^#\/diagnostics(?:[/?]|$)/.test(path)) return <Diagnostics onRegister={input=>{
    sessionStorage.removeItem('true-elegance-demo');
    window.location.hash=`/register?studio=${encodeURIComponent(input.studioName)}`;
  }}/>;
  const match=path.match(/^#\/c\/([^/?]+)\/([^/?]+)/);
  return match?<PublicCustomer key={`${match[1]}/${match[2]}`} tenantId={decodeURIComponent(match[1])} campaignId={decodeURIComponent(match[2])}/>:<OwnerSession/>;
}
function OwnerSession() {
 const {t}=useI18n();

  const [session,setSession]=useState<Session|null>(null);
  const [workspace,setWorkspace]=useState<AppState|null>(null);
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [demo,setDemo]=useState(()=>!window.location.hash.includes('verify-email')&&sessionStorage.getItem('true-elegance-demo')==='yes');
  useEffect(()=>{if(demo)sessionStorage.setItem('true-elegance-demo','yes');else sessionStorage.removeItem('true-elegance-demo');},[demo]);
  const requestGeneration=useRef(0);
  const activeSession=useRef(session);
  activeSession.current=session;
  const [hash,setHash]=useState(window.location.hash);
  useEffect(()=>{const update=()=>setHash(window.location.hash);window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  // Every account transition invalidates older asynchronous account/workspace reads.
  async function refresh() {
    const generation=++requestGeneration.current;
    const response=await fetch('/api/auth/me',{signal:AbortSignal.timeout(10000)});
    if(generation!==requestGeneration.current)return;
    if(response.status===401){setWorkspace(null);setSession(null);setLoading(false);return;}
    const data=await response.json();
    if(generation!==requestGeneration.current)return;
    if(!response.ok)throw new Error(data.error?.message??'Your account could not be loaded.');
    if(data.tenant.id!==activeSession.current?.tenant.id||data.user.id!==activeSession.current?.user.id){await enter(data);return;}
    setSession(data);
  }
  async function enter(next:Session) {
    const generation=++requestGeneration.current;
    activeSession.current=next;
    setSession(next);setDemo(false);setWorkspace(null);setError('');
    if(!next.user.emailVerified){setLoading(false);return;}
    setLoading(true);
    try {
      const response=await fetch('/api/workspace',{headers:{'X-Workspace-ID':next.tenant.id},signal:AbortSignal.timeout(10000)});
      const data=await response.json();
      if(generation!==requestGeneration.current)return;
      if(!response.ok)throw new Error(data.error?.message??'Your studio could not be loaded.');
      if(data.tenantId!==next.tenant.id)throw new Error('Your studio could not be loaded.');
      if(data.state!==null&&!validWorkspace(data.state))throw new Error('The saved workspace format is unsupported. Your data has not been changed.');
      setRevision(data.revision??0);setWorkspace(data.state??cleanWorkspace(next));
      if(window.location.hash.includes('verify-email'))window.location.hash='/overview';
    }catch(e){if(generation===requestGeneration.current)setError(e instanceof Error?e.message:'Your studio could not be loaded.');}
    finally{if(generation===requestGeneration.current)setLoading(false);}
  }
  async function boot(){
    const generation=++requestGeneration.current;
    setLoading(true);setError('');
    try{
      const response=await fetch('/api/auth/me',{signal:AbortSignal.timeout(10000)});
      if(generation!==requestGeneration.current)return;
      if(response.status===401){setSession(null);setWorkspace(null);return;}
      const data=await response.json();
      if(generation!==requestGeneration.current)return;
      if(!response.ok)throw new Error(data.error?.message??'The account service is unavailable.');
      await enter(data);
    }catch(e){if(generation===requestGeneration.current)setError(e instanceof Error?e.message:'The account service is unavailable.');}
    finally{if(generation===requestGeneration.current)setLoading(false);}
  }
  useEffect(()=>{boot();return()=>{requestGeneration.current++;};},[]);
  function exploreDemo(){requestGeneration.current++;setSession(null);setWorkspace(null);setDemo(true);setLoading(false);setError('');window.location.hash='/overview';}
  async function exit(){
    const generation=++requestGeneration.current;
    if(!demo){try{
      const response=await fetch('/api/auth/logout',{method:'POST',headers:session?{'X-Workspace-ID':session.tenant.id}:{},signal:AbortSignal.timeout(10000)});
      if(generation!==requestGeneration.current)return;
      if(!response.ok)throw new Error('Sign-out failed. Please try again.');
    }catch(e){if(generation===requestGeneration.current)setError(e instanceof Error?e.message:'Sign-out failed.');return;}}
    setWorkspace(null);setSession(null);setDemo(false);setLoading(false);setError('');window.location.hash='/login';
  }
  const token=hash.includes('verify-email')?new URLSearchParams(hash.split('?')[1]??'').get('token')??undefined:undefined;
  if(loading)return <div className="session-loading"><Brand/><LoaderCircle className="spin" size={23}/><p>{t("Opening your studio…")}</p></div>;
  if(demo)return <App key="demo" session={null} onExit={exit} onSessionRefresh={refresh}/>;
  if(error)return <div className="session-loading"><Brand/><h2>{t("Your studio is waiting.")}</h2><p role="alert">{t(error)}</p><button className="btn btn-primary" onClick={boot}><RefreshCw size={15}/>{t("Try again")}</button><button className="btn btn-secondary" onClick={exploreDemo}>{t("Explore the sample studio")}</button></div>;
  if(token||!session?.user.emailVerified)return <AccountGate initialStudioName={new URLSearchParams(hash.split('?')[1]??'').get('studio')??diagnosticDraft()?.studioName??pilotStudio.name} initialEmail={new URLSearchParams(hash.split('?')[1]??'').get('email')??undefined} onAuthenticated={enter} onDemo={exploreDemo} initialSession={session??undefined} initialMode={token||session?'verify':hash.includes('login')?'login':'register'} verificationToken={token}/>;
  if(!workspace)return <div className="session-loading"><Brand/><p>{t("Loading your workspace…")}</p><button onClick={()=>enter(session)} className="btn btn-primary">{t("Retry")}</button></div>;
  return <App key={session.tenant.id} session={session} initialData={workspace} initialRevision={revision} onExit={exit} onSessionRefresh={refresh}/>;
}
