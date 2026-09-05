import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ImagePlus, LoaderCircle, Plug, RefreshCw, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { AppState } from './types';
import { calculateMetrics } from './model';
import { Modal } from './ui';
import { useI18n } from './I18n';

interface Props { tenantId?:string; demo?:boolean; state:AppState; onCreateCampaign:()=>void; onOpenDesigns:()=>void; onOpenClients:()=>void; }
interface Connection { ready:boolean; configured:boolean; status:string; message:string; }
interface Message { role:'user'|'assistant'; text:string; mode?:'sample'|'live'|'unavailable'; action?:'campaign'|'designs'|'clients'; localizable?:boolean; detail?:string; }
const initialConnection:Connection={ready:false,configured:false,status:'checking',message:'Checking your Belu AI connection…'};
const examples=[
 {title:'Plan a quieter weekday',text:'Build a campaign around your available services.',prompt:'Help me plan a campaign for quieter weekdays.',action:'campaign' as const},
 {title:'Find our next signature look',text:'Turn the design library into a seasonal edit.',prompt:'Help me choose looks for our next seasonal campaign.',action:'designs' as const},
 {title:'Follow the client journey',text:'See what needs attention before the next visit.',prompt:'Help me review appointment requests and campaign results.',action:'clients' as const},
];
const preparedExamples=[
 'Prepared campaign example\n\nGoal: give a quieter weekday a reason to get booked.\n\n1. Choose two reviewed looks from your library.\n2. Confirm the service price and time with your team.\n3. Share a short photo edit with a link to the try-on page.\n4. Confirm requests and record completed visits.\n\nStart with your existing prices. Review results before introducing an offer.',
 'Prepared design example\n\nBuild a small seasonal edit around Cherry Glaze and Cocoa Velvet. Keep a classic French option for clients who prefer a softer look.\n\nCheck every concept against your team’s skills and available materials. Your library keeps the price and service time attached to each look.',
 'Prepared workflow example\n\nStart with requests awaiting confirmation. Agree the service and time, then confirm the appointment.\n\nAfter the visit, record the actual payment. A booking click stays separate from a confirmed appointment, and a completed visit stays separate from a no-show.\n\nYour overview updates when a visit is recorded.',
];
const serviceMessages:Record<string,string>={
 ready:'Your private marketing gateway is ready',
 authentication_required:'Sign in to use your private assistant.',
 email_verification_required:'Verify your email to use your private assistant.',
 subscription_required:'Your trial or subscription has ended. Choose a plan to continue.',
 workspace_changed:'Your workspace changed. Reload it before sending studio context or images.',
 not_configured:'Your private assistant is not configured yet.',
 tenant_not_configured:'Your studio needs a dedicated assistant connection.',
 invalid_configuration:'The assistant configuration needs attention.',
 auth_failed:'The gateway credentials need to be checked on the server.',
 endpoint_unavailable:'The gateway chat interface is not enabled.',
 agent_not_found:'Your studio’s marketing agent is unavailable.',
 gateway_unavailable:'The private gateway could not be reached. Try again shortly.',
 gateway_timeout:'The request timed out or was stopped. Try again when the gateway is ready.',
 gateway_address_blocked:'The configured gateway address is not allowed.',
 vision_not_supported:'This assistant has not been configured for reference images.',
 multimodal_upstream_rejected:'The selected model could not process these images.',
 conversation_not_found:'This conversation is no longer available. Start a new conversation.',
 rate_limited:'Too many requests. Wait a moment before trying again.',
 busy:'The assistant is busy. Wait for the current request to finish.',
 upstream_error:'Belu AI could not complete this request.',
 invalid_response:'The assistant returned an unsupported response. Please try again.',
 tools_not_supported:'This workspace accepts text drafts only; tool actions were not run.',
 forbidden_origin:'Reload the application before sending another request.',
 origin_rejected:'Reload the application before sending another request.',
 forbidden_host:'Reload the application before sending another request.',
 invalid_request:'Check your message and attached images, then try again.',
 invalid_context:'Check your message and attached images, then try again.',
 invalid_images:'Use PNG, JPEG, or WebP images.',
 images_too_large:'Reference images must total 5 MB or less.',
 payload_too_large:'Reference images must total 5 MB or less.',
};
const outputLanguages={en:'English',zh:'Simplified Chinese',ko:'Korean'};

export default function OpenClawWorkspace({tenantId,demo=true,state,onCreateCampaign,onOpenDesigns,onOpenClients}:Props){
 const {language,t,locale}=useI18n();
 const [attachments,setAttachments]=useState<{name:string;data:string}[]>([]);
 const [attachmentError,setAttachmentError]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const chatId=useRef<string|undefined>(undefined);
 const [connection,setConnection]=useState<Connection>(initialConnection);
 const [setup,setSetup]=useState(false);
 const [input,setInput]=useState('');
 const [messages,setMessages]=useState<Message[]>([]);
 const [busy,setBusy]=useState(false);
 const [checking,setChecking]=useState(false);
 const abortRef=useRef<AbortController|null>(null);
 const conversationRef=useRef<HTMLDivElement>(null);
 const metrics=calculateMetrics(state);
 const connected=!demo&&connection.ready;
 async function checkConnection(){
  if(demo){setConnection({ready:false,configured:false,status:'demo',message:'Sign in to connect your private cloud assistant. The sample studio uses prepared examples.'});return;}
  setChecking(true);
  try{
   const response=await fetch('/api/openclaw/status',{headers:{'X-Workspace-ID':tenantId??''},signal:AbortSignal.timeout(12000)});
   const data=await response.json();
   if(!response.ok){const code=data.error?.code??'unavailable';setConnection({ready:false,configured:false,status:code,message:serviceMessages[code]??data.error?.message??'Sign in to use your private assistant.'});return;}
   const code=data.status??'gateway_unavailable';
   setConnection({ready:data.ready===true,configured:data.configured===true,status:code,message:serviceMessages[code]??data.message??'Check the gateway configuration.'});
  }catch{setConnection({ready:false,configured:false,status:'bridge_unavailable',message:'The assistant service is unavailable. You can still explore prepared examples.'});}
  finally{setChecking(false);}
 }
 useEffect(()=>{checkConnection();return()=>abortRef.current?.abort();},[]);
 useEffect(()=>{const container=conversationRef.current;if(container)container.scrollTop=container.scrollHeight;},[messages,busy,language]);
 async function send(message:string){
  if(!message.trim()||busy)return;
  setInput('');setMessages(m=>[...m,{role:'user',text:message}]);
  if(!connected){setMessages(m=>[...m,{role:'assistant',mode:'unavailable',localizable:true,text:'Belu AI is not connected yet. Connect your private cloud marketing gateway for a live response, or explore a prepared example below.'}]);return;}
  setBusy(true);const controller=new AbortController();abortRef.current=controller;const timer=setTimeout(()=>controller.abort(),95000);
  try{
   const response=await fetch('/api/openclaw/chat',{
    method:'POST',headers:{'Content-Type':'application/json','X-Workspace-ID':tenantId??''},signal:controller.signal,
    body:JSON.stringify({message,images:attachments.map(a=>a.data),conversationId:chatId.current,context:{
     preferredLanguage:language,desiredOutputLanguage:outputLanguages[language],
     studio:{name:state.studio.name,city:state.studio.city},dataMode:demo?'fictional prototype data':'owner workspace records',metrics,
     designs:state.designs.map(d=>({name:d.name,price:d.price,duration:d.duration,approved:d.approved})),
     campaigns:state.campaigns.map(c=>({name:c.name,goal:c.goal,status:c.status,channel:c.channel})),
    }}),
   });
   const data=await response.json();
   if(!response.ok||!data.ok)throw new Error(serviceMessages[data.error?.code]??data.error?.message??'Belu AI could not complete this request.');
   chatId.current=data.conversationId;setAttachments([]);
   setMessages(m=>[...m,{role:'assistant',mode:'live',text:data.text}]);
  }catch(e){
   const detail=e instanceof Error?(e.name==='AbortError'?'The request timed out or was stopped. Try again when the gateway is ready.':e instanceof TypeError?'Unable to reach Belu AI.':e.message):'Unable to reach Belu AI.';
   setMessages(m=>[...m,{role:'assistant',mode:'unavailable',localizable:true,text:'Assistant service message: {message}',detail}]);
  }finally{clearTimeout(timer);setBusy(false);abortRef.current=null;}
 }
 function example(index:number){
  const e=examples[index];
  if(connected){send(t(e.prompt));return;}
  setMessages(m=>[...m,{role:'user',text:e.prompt,localizable:true},{role:'assistant',mode:'sample',localizable:true,text:preparedExamples[index],action:e.action}]);
 }
 async function attach(files:FileList|null){
  if(!files)return;setAttachmentError('');const next=[...attachments];
  try{
   for(const file of Array.from(files)){
    if(next.length>=3)throw new Error('Attach up to 3 reference images.');
    if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Use PNG, JPEG, or WebP images.');
    if(file.size>5*1024*1024)throw new Error('Reference images must total 5 MB or less.');
    const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('This image could not be read.'));reader.readAsDataURL(file);});
    next.push({name:file.name,data});
    if(next.reduce((n,a)=>n+a.data.split(',')[1].length*0.75,0)>5*1024*1024)throw new Error('Reference images must total 5 MB or less.');
   }
   setAttachments(next);
  }catch(e){setAttachmentError(e instanceof Error?e.message:'Unable to attach image.');}
  finally{if(fileRef.current)fileRef.current.value='';}
 }
 const performAction=(action:Message['action'])=>action==='campaign'?onCreateCampaign():action==='designs'?onOpenDesigns():onOpenClients();
 const number=(value:number)=>new Intl.NumberFormat(locale).format(value);
 return <>
  <div className="page-heading"><div><p className="eyebrow">{t('YOUR STUDIO, WITH A LITTLE EXTRA INTELLIGENCE')}</p><h1>{t('Meet Belu AI')}<span className="heading-dot">.</span></h1><p className="page-subtitle">{t('A place to plan the next look, campaign, and client connection.')}</p></div><button className="btn btn-secondary" onClick={()=>setSetup(true)}><Plug size={16}/>{t(connected?'Connection details':'Connect Belu AI')}</button></div>
  <div className="agent-layout">
   <section className="panel agent-chat">
    <div className="agent-chat-head"><span className="agent-mark"><Sparkles size={21}/></span><div><h2>{t('Marketing workspace')}</h2><p>{t('Belu AI · True Elegance OS')}</p></div><span className={`connection-badge ${connected?'connected':''}`}><i/>{t(checking?'Checking…':connected?'Private gateway ready':'Not connected')}</span></div>
    <div className="agent-conversation" ref={conversationRef} aria-live="polite">
     {messages.length===0?<div className="agent-welcome"><div className="agent-welcome-symbol"><Sparkles size={31}/></div><p className="eyebrow">{t('A THOUGHTFUL PARTNER FOR YOUR NEXT MOVE')}</p><h2>{t('What would you like to grow today?')}</h2><p>{t('Plan with the looks and services in your studio.')}<br/>{t('You review the work before anything goes live.')}</p><div className="agent-example-grid">{examples.map((e,i)=><button onClick={()=>example(i)} key={e.title}><strong>{t(e.title)}<ArrowUpRight size={14}/></strong><span>{t(e.text)}</span><small>{t(connected?'Ask Belu AI':'Explore prepared example')}</small></button>)}</div></div>:messages.map((m,i)=><div className={`agent-message ${m.role}`} key={i}>{m.role==='assistant'?<span className="message-avatar"><Sparkles size={15}/></span>:null}<div><div className="message-label">{t(m.role==='user'?'You':m.mode==='live'?'Belu AI · Live response':m.mode==='sample'?'Prepared example · Belu AI not connected':'Connection needed')}</div><p>{m.localizable?t(m.text,m.detail?{message:t(m.detail)}:undefined):m.text}</p>{m.action?<button className="btn btn-secondary btn-small" onClick={()=>performAction(m.action)}>{t(m.action==='campaign'?'Build a campaign':m.action==='designs'?'Open design studio':'Review clients')}<ArrowRight size={14}/></button>:null}</div></div>)}
     {busy?<div className="agent-thinking"><LoaderCircle size={16} className="spin"/>{t('Belu AI is working on your request…')}<button className="text-link" onClick={()=>abortRef.current?.abort()}>{t('Stop')}</button></div>:null}
    </div>
    <div className="agent-composer-area">
     {messages.length>0?<div className="agent-quick-actions">{examples.map((e,i)=><button key={e.title} disabled={busy} onClick={()=>example(i)}>{t(e.title)}</button>)}</div>:null}
     <div className="agent-attachments">{attachments.map((a,i)=><div key={a.name+i}><img src={a.data} alt={t('Reference {number}',{number:i+1})}/><span>{a.name}</span><button className="icon-btn" aria-label={t('Remove reference {number}',{number:i+1})} disabled={busy} onClick={()=>setAttachments(v=>v.filter((_,index)=>index!==i))}><X size={13}/></button></div>)}</div>
     {attachmentError?<p className="form-error" role="alert">{t(attachmentError)}</p>:null}
     <form className="agent-composer" onSubmit={e=>{e.preventDefault();send(input);}}>
      <label className="sr-only" htmlFor="agent-message">{t('Message Belu AI')}</label>
      <textarea id="agent-message" placeholder={t(connected?'Ask Belu AI about your next campaign…':'Connect Belu AI to send a live request…')} value={input} onChange={e=>setInput(e.target.value)} rows={2} maxLength={4000} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send(input);}}}/>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={e=>attach(e.target.files)}/>
      <button type="button" className="icon-btn attachment-button" aria-label={t('Attach reference images')} disabled={busy||attachments.length>=3} onClick={()=>fileRef.current?.click()}><ImagePlus size={20}/></button>
      <button aria-label={t('Send message to Belu AI')} disabled={!input.trim()||busy} className="send-btn"><Send size={18}/></button>
     </form>
     <p className="agent-composer-note"><ShieldCheck size={12}/>{t('Your message, attached images, and aggregate studio context go to your private assistant. Client records are not attached.')}</p>
    </div>
   </section>
   <aside className="agent-context">
    <section className="panel"><p className="eyebrow">{t('YOUR STUDIO CONTEXT')}</p><h3>{state.studio.name}</h3><p>{state.studio.city}</p><div className="agent-context-row"><span>{t('Reviewed looks')}</span><strong>{number(state.designs.filter(d=>d.approved).length)}</strong></div><div className="agent-context-row"><span>{t('Active campaigns')}</span><strong>{number(state.campaigns.filter(c=>c.status==='live').length)}</strong></div><div className="agent-context-row"><span>{t('Requests to review')}</span><strong>{number(metrics.requests)}</strong></div><div className="agent-context-row"><span>{t('Attributed revenue')}</span><strong>{new Intl.NumberFormat(locale,{style:'currency',currency:'USD',maximumFractionDigits:0}).format(metrics.revenue)}</strong></div><span className="subtle-tag">{t(demo?'Fictional demo data':'Private tenant context')}</span></section>
    <section className="agent-boundaries"><ShieldCheck size={21}/><h3>{t('Thoughtful by design.')}</h3><p>{t('Your assistant prepares ideas and drafts. Publishing, customer contact, and payment actions remain under your control.')}</p><button className="text-link" onClick={()=>setSetup(true)}>{t('How the connection works')}<ArrowUpRight size={14}/></button></section>
   </aside>
  </div>
  {setup?<Modal title={t('Your private Belu AI')} onClose={()=>setSetup(false)}><div className="modal-body"><div className={`connection-callout ${connected?'ready':''}`}><Plug size={20}/><div><strong>{t(connected?'Your private marketing gateway is ready':'Belu AI connection is not ready')}</strong><p>{t('Assistant service message: {message}',{message:t(connection.message)})}</p></div></div><ol className="setup-list"><li><strong>{t('Use a dedicated marketing agent.')}</strong><p>{t('Each owner workspace connects to a dedicated Belu AI instance in the cloud or on a private server. Its model provider can support text and reference images.')}</p></li><li><strong>{t('Connect the studio securely.')}</strong><p>{t('Set server-only gateway credentials using the project’s .env.example. Setup instructions are in docs/openclaw-integration.md.')}</p></li><li><strong>{t('Enable the model and check the connection.')}</strong><p>{t('Gateway and multimodal provider credentials remain on the server. Your signed-in account selects the isolated studio environment.')}</p></li></ol><p className="inline-note">{t('Sample content remains available while the live gateway is disconnected.')}</p><button className="btn btn-primary" onClick={checkConnection} disabled={checking}>{checking?<LoaderCircle size={16} className="spin"/>:<RefreshCw size={16}/>} {t('Check connection')}</button></div></Modal>:null}
 </>;
}
