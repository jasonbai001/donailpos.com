import { useI18n, LanguageSwitcher, getLanguage } from './I18n';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export function Brand({ small = false }: { small?: boolean }) {
 const {t,language,locale}=useI18n();

  return <span className={`brand ${small ? 'brand-small' : ''}`} aria-label={t("True Elegance OS")}><img src="/favicon.svg" alt=""/><span>{t("True Elegance")}<small>{t("OS")}</small></span></span>;
}
export function Photo({ image, className = '', label = 'AI-generated sample nail design' }: { image: number; className?: string; label?: string }) {
 const {t,language,locale}=useI18n();

  const positions = ['0% 0%', '100% 0%', '0% 100%', '100% 100%'];
  return <div role="img" aria-label={t(label)} className={`nail-photo ${className}`} style={{ backgroundImage: 'url(/assets/nail-collection.png)', backgroundPosition: positions[((image % 4) + 4) % 4] }}/>;
}
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
 const {t,language,locale}=useI18n();

  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; d?.showModal(); return () => { d?.close(); }; }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'modal-wide' : ''}`} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-label={t(title)}>
    <div className="modal-head"><h2>{t(title)}</h2><button className="icon-btn" aria-label={t("Close dialog")} onClick={onClose}><X size={20}/></button></div>{children}
  </dialog>;
}
export const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits:0,maximumFractionDigits:2 }).format(value);
export const dateLabel = (value: string) => new Date(value).toLocaleDateString({en:'en-US',zh:'zh-CN',ko:'ko-KR'}[getLanguage()], { month: 'short', day: 'numeric' });
export function Badge({ status }: { status: string }) {
 const {t,language,locale}=useI18n();
 return <span className={`badge badge-${status}`}>{status === 'no_show' ? t("No-show") : status === 'requested' ? t("Needs confirmation") : t(status.charAt(0).toUpperCase() + status.slice(1))}</span>; }
