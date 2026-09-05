import type {
  AppState,
  Booking,
  BookingInput,
  BookingStatus,
  CampaignEvent,
  Metrics,
} from './types';

const DAY = 86_400_000;

/** A deliberately small, fictional dataset. Nothing here is a live salon result. */
export function initialState(): AppState {
  const now = Date.now();
  const at = (days: number, hours = 0) => new Date(now + days * DAY + hours * 3_600_000).toISOString();
  const sample = (
    id: string,
    name: string,
    designId: string,
    campaignId: string,
    status: BookingStatus,
    newClient: boolean | null,
    createdDays: number,
    appointmentDays: number,
    amount = 0,
  ): Booking => ({
    id,
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
    designId,
    campaignId,
    status,
    newClient,
    amount,
    createdAt: at(createdDays),
    touchAt: at(createdDays, -2),
    appointmentAt: at(appointmentDays),
    source: campaignId === 'everyday-french' ? 'Google Business' : 'Instagram',
    verification: 'sample',
    consent: false,
  });

  return {
    version: 1,
    theme: 'studio',
    studio: {
      name: 'Sunday Nail Studio',
      city: 'Brooklyn, NY',
      address: '24 Sample Street · Fictional studio',
      bookingUrl: '',
    },
    designs: [
      {
        id: 'cherry',
        name: 'Cherry Glaze',
        description: 'A glossy cherry-red gel manicure with a soft almond shape.',
        price: 78,
        duration: 60,
        category: 'Gel manicure',
        palette: ['#722531', '#A34B59', '#E8B7BC'],
        image: 0,
        approved: true,
      },
      {
        id: 'french',
        name: 'Soft French',
        description: 'Sheer pink with fine ivory tips. An everyday studio favorite.',
        price: 68,
        duration: 60,
        category: 'French manicure',
        palette: ['#E8C0B8', '#FAF4E9', '#D39A91'],
        image: 1,
        approved: true,
      },
      {
        id: 'cocoa',
        name: 'Cocoa Edit',
        description: 'Warm cocoa tones with a clean, understated finish.',
        price: 88,
        duration: 75,
        category: 'Nail art',
        palette: ['#705344', '#A37A61', '#D8B9A0'],
        image: 2,
        approved: true,
      },
      {
        id: 'chrome',
        name: 'Pearl Chrome',
        description: 'A luminous pearl finish. A concept awaiting studio approval.',
        price: 92,
        duration: 75,
        category: 'Chrome manicure',
        palette: ['#D4C8D8', '#F1E4E8', '#ACACBF'],
        image: 3,
        approved: false,
      },
    ],
    campaigns: [
      {
        id: 'autumn-edit',
        name: 'The Autumn Edit',
        goal: 'Bring in new clients',
        designIds: ['cherry', 'french', 'cocoa'],
        channel: 'Instagram',
        caption: 'Your next set, thoughtfully chosen. Meet the Autumn Edit: cherry glaze, soft French, and warm cocoa. Explore the looks, see starting prices, and request your next appointment at Sunday Nail Studio. Link in bio.',
        status: 'live',
        createdAt: at(-14),
        views: 186,
        tryOns: 47,
        bookingClicks: 19,
      },
      {
        id: 'weekend-glow',
        name: 'Weekend Glow',
        goal: 'Introduce a new look',
        designIds: ['chrome'],
        channel: 'Instagram',
        caption: 'A little glow for your weekend. Explore our pearl chrome concept. Studio review is required before this look is available to book.',
        status: 'draft',
        createdAt: at(-1),
        views: 0,
        tryOns: 0,
        bookingClicks: 0,
      },
      {
        id: 'everyday-french',
        name: 'Everyday French',
        goal: 'Fill weekday appointments',
        designIds: ['french'],
        channel: 'Google Business',
        caption: 'A fresh take on a classic. Explore our Soft French gel manicure, starting at $68. Request a time at Sunday Nail Studio.',
        status: 'live',
        createdAt: at(-12),
        views: 104,
        tryOns: 20,
        bookingClicks: 11,
      },
    ],
    bookings: [
      sample('sample-001', 'Emma Brooks', 'cherry', 'autumn-edit', 'completed', true, -6, -5, 78),
      sample('sample-002', 'Maya Chen', 'cocoa', 'autumn-edit', 'completed', true, -6, -3, 88),
      sample('sample-003', 'Olivia Reed', 'french', 'everyday-french', 'completed', false, -5, -2, 68),
      sample('sample-004', 'Sofia Lewis', 'cherry', 'autumn-edit', 'confirmed', true, -2, 1),
      sample('sample-005', 'Avery Patel', 'french', 'everyday-french', 'confirmed', null, -1, 2),
      sample('sample-006', 'Chloe Martin', 'cocoa', 'autumn-edit', 'requested', null, -0.1, 3),
      sample('sample-007', 'Isabel Park', 'french', 'everyday-french', 'no_show', true, -4, -1),
      sample('sample-008', 'Grace Rivera', 'cherry', 'autumn-edit', 'cancelled', true, -3, 2),
      sample('sample-009', 'Nora Ellis', 'french', 'everyday-french', 'refunded', false, -6.5, -6, 68),
    ],
  };
}

/** Strict order matters: a look chosen after booking is a service touch, not acquisition. */
function hasAcquisitionTouch(booking: Booking): boolean {
  const touch = Date.parse(booking.touchAt);
  const created = Date.parse(booking.createdAt);
  return Number.isFinite(touch) && Number.isFinite(created) && touch < created;
}

export function isAcquisition(booking: Booking): boolean {
  return booking.status === 'completed' && booking.newClient === true && hasAcquisitionTouch(booking);
}

/**
 * Booked appointments includes confirmed, completed, no-show, and refunded visits.
 * Cancelled requests are excluded because this model does not retain confirmation history.
 * Completed visits includes refunded visits; acquisition and net revenue exclude refunds.
 * Totals are for the loaded dataset, without an implied date range or attribution window.
 */
export function calculateMetrics(state: AppState, campaignId?: string): Metrics {
  const campaigns = state.campaigns.filter((campaign) => !campaignId || campaign.id === campaignId);
  const campaignIds = new Set(campaigns.map((campaign) => campaign.id));
  const bookings = state.bookings.filter((booking) => campaignIds.has(booking.campaignId));
  const metrics: Metrics = {
    views: campaigns.reduce((sum, campaign) => sum + campaign.views, 0),
    tryOns: campaigns.reduce((sum, campaign) => sum + campaign.tryOns, 0),
    bookingClicks: campaigns.reduce((sum, campaign) => sum + campaign.bookingClicks, 0),
    confirmed: 0,
    completed: 0,
    newClients: 0,
    revenue: 0,
    requests: 0,
  };
  for (const booking of bookings) {
    if (booking.status === 'requested') metrics.requests += 1;
    if (['confirmed', 'completed', 'no_show', 'refunded'].includes(booking.status)) metrics.confirmed += 1;
    if (booking.status === 'completed' || booking.status === 'refunded') metrics.completed += 1;
    if (isAcquisition(booking)) metrics.newClients += 1;
    if (
      booking.status === 'completed' &&
      hasAcquisitionTouch(booking) &&
      (booking.verification === 'owner' || booking.verification === 'sample') &&
      Number.isFinite(booking.amount) &&
      booking.amount >= 0
    ) metrics.revenue += booking.amount;
  }
  metrics.revenue = Math.round(metrics.revenue * 100) / 100;
  return metrics;
}

const transitions: Record<BookingStatus, readonly BookingStatus[]> = {
  requested: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled', 'no_show'],
  completed: ['refunded'],
  cancelled: [],
  no_show: [],
  refunded: [],
};

/** Invalid/repeated operations are no-ops, making repeated local check-ins idempotent. */
export function transitionBooking(
  state: AppState,
  id: string,
  status: BookingStatus,
  amount?: number,
): AppState {
  const booking = state.bookings.find((item) => item.id === id);
  if (!booking || !transitions[booking.status]?.includes(status)) return state;
  if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) return state;
  if (status === 'completed' && amount === undefined) return state;
  const received = amount === undefined ? undefined : Math.round(amount * 100) / 100;
  if (received !== undefined && !Number.isFinite(received)) return state;
  const updated: Booking = {
    ...booking,
    status,
    amount: status === 'completed' ? received! : booking.amount,
    // Sample records remain labelled as samples even after a demonstration action.
    verification: booking.verification === 'sample' ? 'sample' : 'owner',
  };
  return { ...state, bookings: state.bookings.map((item) => item.id === id ? updated : item) };
}

let bookingSequence = 0;

export function addBooking(state: AppState, input: BookingInput): AppState {
  const campaign = state.campaigns.find((item) => item.id === input.campaignId);
  if (!campaign || campaign.status !== 'live') throw new Error('This campaign is not accepting appointment requests.');
  const design = state.designs.find((item) => item.id === input.designId);
  if (!design || !design.approved || !campaign.designIds.includes(design.id)) {
    throw new Error('Choose an approved look from this campaign.');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!name || name.length > 100) throw new Error('Enter your name, using 100 characters or fewer.');
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (input.newClient !== null && typeof input.newClient !== 'boolean') throw new Error('Choose whether you have visited this studio before, or leave it unknown.');
  if (typeof input.consent !== 'boolean') throw new Error('Choose your marketing email preference.');
  const now = Date.now();
  const appointment = Date.parse(input.appointmentAt);
  const touch = Date.parse(input.touchAt);
  if (!Number.isFinite(appointment) || appointment <= now) throw new Error('Choose a future appointment date and time.');
  if (!Number.isFinite(touch) || touch > now) throw new Error('This campaign visit could not be verified. Reopen the campaign and try again.');
  let id: string;
  do {
    bookingSequence += 1;
    id = `request-${now.toString(36)}-${bookingSequence.toString(36)}`;
  } while (state.bookings.some((booking) => booking.id === id));
  const booking: Booking = {
    id,
    campaignId: campaign.id,
    designId: design.id,
    name,
    email,
    newClient: input.newClient,
    appointmentAt: new Date(appointment).toISOString(),
    touchAt: new Date(touch).toISOString(),
    consent: input.consent,
    status: 'requested',
    amount: 0,
    source: campaign.channel,
    createdAt: new Date(now).toISOString(),
    verification: 'sample',
  };
  return { ...state, bookings: [booking, ...state.bookings] };
}

export function recordCampaignEvent(state: AppState, id: string, event: CampaignEvent): AppState {
  const campaign = state.campaigns.find((item) => item.id === id);
  if (!campaign || campaign.status !== 'live') return state;
  const field = { view: 'views', try_on: 'tryOns', booking_click: 'bookingClicks' }[event] as 'views' | 'tryOns' | 'bookingClicks' | undefined;
  if (!field) return state;
  return {
    ...state,
    campaigns: state.campaigns.map((item) => item.id === id ? { ...item, [field]: item[field] + 1 } : item),
  };
}

export function publishCampaign(state: AppState, id: string): AppState {
  const campaign = state.campaigns.find((item) => item.id === id);
  if (!campaign) throw new Error('Campaign not found.');
  if (campaign.designIds.length === 0) throw new Error('Add at least one approved look before publishing.');
  const allApproved = campaign.designIds.every((designId) => {
    const design = state.designs.find((item) => item.id === designId);
    return design?.approved;
  });
  if (!allApproved) throw new Error('Review and approve every campaign look before publishing.');
  if (campaign.status === 'live') return state;
  return { ...state, campaigns: state.campaigns.map((item) => item.id === id ? { ...item, status: 'live' } : item) };
}
