import { useCallback, useRef, useState } from 'react';
import CustomerView from './CustomerView';
import { useI18n } from './I18n';
import { addBooking, recordCampaignEvent } from './model';
import type { AppState, BookingInput, CampaignEvent } from './types';

const previewNotice = {
  en: 'Owner preview only. Requests and activity are discarded when you leave and do not affect your real clients or campaign results.',
  zh: '店主预览：这里的请求和互动会在退出时清除，不影响真实客户或活动统计。',
  ko: '점주 미리보기입니다. 요청과 활동은 나가면 삭제되며 실제 고객이나 캠페인 통계에 반영되지 않습니다.',
};

/** Copy only the collection fields a customer can see; never copy the owner's client records. */
export function createOwnerPreviewState(workspace: AppState, campaignId: string): AppState {
  const campaign = workspace.campaigns.find(item => item.id === campaignId);
  const designs = workspace.designs.filter(design => design.approved && campaign?.designIds.includes(design.id));
  return {
    version: 1,
    theme: workspace.theme,
    studio: {
      name: workspace.studio.name,
      city: workspace.studio.city,
      address: workspace.studio.address,
      phone: workspace.studio.phone,
      bookingUrl: workspace.studio.bookingUrl,
    },
    designs: designs.map(design => ({
      id: design.id, name: design.name, description: design.description,
      price: design.price, duration: design.duration, category: design.category,
      palette: [...design.palette], image: design.image, approved: true,
    })),
    campaigns: campaign ? [{
      id: campaign.id, name: campaign.name, goal: '', designIds: designs.map(design => design.id),
      channel: campaign.channel, caption: campaign.caption, status: campaign.status,
      createdAt: campaign.createdAt, views: 0, tryOns: 0, bookingClicks: 0,
    }] : [],
    bookings: [],
  };
}

export default function OwnerCustomerPreview({ workspace, campaignId, onBack }: {
  workspace: AppState;
  campaignId: string;
  onBack: () => void;
}) {
  const { language } = useI18n();
  const [state, setState] = useState(() => createOwnerPreviewState(workspace, campaignId));
  const current = useRef(state);

  const record = useCallback((id: string, event: CampaignEvent) => {
    const next = recordCampaignEvent(current.current, id, event);
    current.current = next;
    setState(next);
  }, []);

  const request = useCallback((input: BookingInput) => {
    const next = addBooking(current.current, input);
    current.current = next;
    setState(next);
    return next.bookings[0].id;
  }, []);

  return <>
    <div className="cv-status-notice" role="note" style={{ margin: 0, borderRadius: 0 }}>{previewNotice[language]}</div>
    <CustomerView previewOnly state={state} campaignId={campaignId} onBack={onBack} onEvent={record} onSubmit={request} />
  </>;
}
