export type Channel = 'Instagram' | 'Facebook' | 'Google Business';
export type Theme = 'studio' | 'rose' | 'sage';
export interface Design { id: string; name: string; description: string; price: number; duration: number; category: string; palette: string[]; image: number; approved: boolean; }
export interface Campaign { id: string; name: string; goal: string; designIds: string[]; channel: Channel; caption: string; status: 'draft' | 'live' | 'paused'; createdAt: string; views: number; tryOns: number; bookingClicks: number; }
export type BookingStatus = 'requested' | 'confirmed' | 'completed' | 'cancelled' | 'no_show' | 'refunded';
export interface Booking { id: string; campaignId: string; designId: string; name: string; email: string; newClient: boolean | null; status: BookingStatus; amount: number; createdAt: string; touchAt: string; appointmentAt: string; source: Channel; verification: 'sample' | 'owner' | 'customer'; consent: boolean; }
export interface Studio { name: string; city: string; address: string; bookingUrl: string; phone?: string; website?: string; googleProfileUrl?: string; instagramUrl?: string; }
export interface AppState { version: 1; designs: Design[]; campaigns: Campaign[]; bookings: Booking[]; studio: Studio; theme: Theme; }
export interface BookingInput { campaignId: string; designId: string; name: string; email: string; newClient: boolean | null; appointmentAt: string; touchAt: string; consent: boolean; }
export type CampaignEvent = 'view' | 'try_on' | 'booking_click';
export interface Metrics { views: number; tryOns: number; bookingClicks: number; confirmed: number; completed: number; newClients: number; revenue: number; requests: number; }
