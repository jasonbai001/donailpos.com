import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import CustomerView from './CustomerView';
import { Brand } from './ui';
import { LanguageSwitcher, useI18n } from './I18n';
import type { AppState, BookingInput, CampaignEvent } from './types';
interface PublicData {state:AppState;acceptingRequests:boolean;touchToken:string;touchExpiresAt:string}
export default function PublicCustomer({tenantId,campaignId}:{tenantId:string;campaignId:string}){
 const {t}=useI18n();const [data,setData]=useState<PublicData|null>(null);const [error,setError]=useState('');const [eventError,setEventError]=useState('');
 const base=`/api/public/${encodeURIComponent(tenantId)}/campaigns/${encodeURIComponent(campaignId)}`;
 const current=useRef(true);
 useEffect(()=>{current.current=true;const controller=new AbortController();fetch(base,{signal:controller.signal}).then(async response=>{const result=await response.json();if(!response.ok)throw new Error('This collection is unavailable.');if(current.current){setData(result);document.documentElement.dataset.theme=result.state.theme;}}).catch(e=>{if(current.current&&e.name!=='AbortError')setError(e.message);});return()=>{current.current=false;controller.abort();};},[base]);
 async function event(_id:string,event:CampaignEvent){if(!data?.acceptingRequests)return;try{const response=await fetch(`${base}/events`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event,touchToken:data.touchToken})});if(!response.ok)setEventError('Some activity could not be recorded. You can still browse this collection.');}catch{setEventError('Some activity could not be recorded. You can still browse this collection.');}}
 async function request(input:BookingInput){if(!data?.acceptingRequests)throw new Error(t('This studio is not accepting requests right now.'));const {designId,name,email,newClient,appointmentAt,consent}=input;let response:Response;try{response=await fetch(`${base}/requests`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({designId,name,email,newClient,appointmentAt,consent,touchToken:data.touchToken})});}catch{throw new Error(t('The request could not be sent. Please try again.'));}const result=await response.json();if(!response.ok)throw new Error(t(result.error?.message??'The request could not be sent. Please try again.'));return result.id as string;}
 if(error)return <div className="session-loading"><Brand/><LanguageSwitcher/><h2>{t('This collection is unavailable.')}</h2><p>{t('The studio may have paused this campaign. Please contact the studio for an appointment.')}</p></div>;
 if(!data)return <div className="session-loading"><Brand/><LanguageSwitcher/><LoaderCircle size={22} className="spin"/><p>{t('Loading your collection…')}</p></div>;
 return <><CustomerView state={data.state} campaignId={campaignId} publicMode acceptingRequests={data.acceptingRequests} onBack={()=>{}} onEvent={event} onSubmit={request}/>{eventError?<p className="public-event-note" role="status">{t(eventError)}</p>:null}</>;
}
