import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Languages } from 'lucide-react';
import { coreMessages } from './locales/core';
import { accountMessages } from './locales/account';
import { customerMessages } from './locales/customer';
import { openclawMessages } from './locales/openclaw';
import { diagnosticsMessages } from './locales/diagnostics';
export type Language = 'en' | 'zh' | 'ko';
const localeMap={en:'en-US',zh:'zh-CN',ko:'ko-KR'};
const translations={...coreMessages,...accountMessages,...customerMessages,...openclawMessages,...diagnosticsMessages};
export function getLanguage():Language{try{const v=localStorage.getItem('true-elegance-language');return v==='zh'||v==='ko'?v:'en';}catch{return 'en';}}
const I18nContext=createContext({language:'en' as Language,locale:'en-US',setLanguage:(_language:Language)=>{},t:(text:string,params:Record<string,string|number>={})=>text.replace(/\{(\w+)\}/g,(m,k)=>String(params[k]??m))});
export function I18nProvider({children}:{children:ReactNode}){
 const [language,updateLanguage]=useState<Language>(getLanguage);
 const setLanguage=(value:Language)=>{try{localStorage.setItem('true-elegance-language',value);}catch{}updateLanguage(value);};
 useEffect(()=>{document.documentElement.lang=language==='zh'?'zh-Hans':language;try{localStorage.setItem('true-elegance-language',language);}catch{}},[language]);
 const value=useMemo(()=>({language,setLanguage,locale:localeMap[language],t:(text:string,params:Record<string,string|number>={})=>{const translated=language==='en'?text:translations[text]?.[language]??text;return translated.replace(/\{(\w+)\}/g,(m,k)=>String(params[k]??m));}}),[language]);
 return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
export const useI18n=()=>useContext(I18nContext);
export function LanguageSwitcher(){const {language,setLanguage,t}=useI18n();return <label className="language-switcher"><Languages size={16}/><span className="sr-only">{t('Language')}</span><select aria-label={t('Language')} value={language} onChange={e=>setLanguage(e.target.value as Language)}><option value="en">English</option><option value="zh">中文</option><option value="ko">한국어</option></select></label>;}
