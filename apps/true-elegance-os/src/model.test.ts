import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addBooking,
  calculateMetrics,
  initialState,
  isAcquisition,
  publishCampaign,
  recordCampaignEvent,
  transitionBooking,
} from './model';
import type { AppState, Booking, BookingInput } from './types';

const NOW = new Date('2026-09-05T16:00:00.000Z');

function input(overrides: Partial<BookingInput> = {}): BookingInput {
  return {
    campaignId: 'autumn-edit',
    designId: 'cherry',
    name: '  Test Client  ',
    email: '  TEST.CLIENT@example.com ',
    newClient: true,
    appointmentAt: '2026-09-07T16:00:00.000Z',
    touchAt: '2026-09-05T15:45:00.000Z',
    consent: false,
    ...overrides,
  };
}

function withOnlyBooking(overrides: Partial<Booking> = {}): AppState {
  const state = initialState();
  return { ...state, bookings: [{ ...state.bookings[0], ...overrides }] };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('fictional initial dataset', () => {
  it('has fresh, uniquely identified sample records and coherent event times', () => {
    const state = initialState();
    expect(new Set(state.bookings.map((booking) => booking.id)).size).toBe(state.bookings.length);
    for (const booking of state.bookings) {
      expect(booking.verification).toBe('sample');
      expect(Date.parse(booking.touchAt)).toBeLessThan(Date.parse(booking.createdAt));
      expect(Date.parse(booking.createdAt)).toBeLessThanOrEqual(NOW.getTime());
      expect(Date.parse(booking.appointmentAt)).toBeGreaterThan(Date.parse(booking.createdAt));
    }
    expect(initialState()).not.toBe(state);
    expect(initialState().bookings).not.toBe(state.bookings);
  });

  it('provides a small auditable funnel, including an actual refunded visit', () => {
    expect(calculateMetrics(initialState())).toEqual({
      views: 290,
      tryOns: 67,
      bookingClicks: 30,
      confirmed: 7,
      completed: 4,
      newClients: 2,
      revenue: 234,
      requests: 1,
    });
  });
});

describe('attribution and metrics', () => {
  it.each([
    ['after booking', '2026-09-01T10:00:01.000Z'],
    ['equal timestamps', '2026-09-01T10:00:00.000Z'],
    ['missing timestamp', ''],
    ['invalid timestamp', 'not-a-date'],
  ])('excludes %s touch from acquisition and attributed revenue', (_label, touchAt) => {
    const state = withOnlyBooking({ createdAt: '2026-09-01T10:00:00.000Z', touchAt });
    expect(isAcquisition(state.bookings[0])).toBe(false);
    expect(calculateMetrics(state)).toMatchObject({ newClients: 0, revenue: 0, completed: 1 });
  });

  it('does not infer acquisition when the original booking time is invalid', () => {
    const state = withOnlyBooking({ createdAt: 'unknown' });
    expect(calculateMetrics(state)).toMatchObject({ newClients: 0, revenue: 0 });
  });

  it.each([false, null])('counts revenue but not a new client when newClient=%s', (newClient) => {
    const state = withOnlyBooking({ newClient });
    expect(calculateMetrics(state)).toMatchObject({ newClients: 0, revenue: 78, completed: 1 });
  });

  it('filters results and event totals by campaign', () => {
    const state = initialState();
    expect(calculateMetrics(state, 'autumn-edit')).toEqual({
      views: 186, tryOns: 47, bookingClicks: 19,
      confirmed: 3, completed: 2, newClients: 2, revenue: 166, requests: 1,
    });
    expect(calculateMetrics(state, 'missing')).toEqual({
      views: 0, tryOns: 0, bookingClicks: 0,
      confirmed: 0, completed: 0, newClients: 0, revenue: 0, requests: 0,
    });
  });

  it('does not turn a booking click into a confirmed appointment', () => {
    const state = initialState();
    const updated = recordCampaignEvent(state, 'autumn-edit', 'booking_click');
    expect(calculateMetrics(updated).bookingClicks).toBe(31);
    expect(calculateMetrics(updated).confirmed).toBe(calculateMetrics(state).confirmed);
    expect(updated.bookings).toBe(state.bookings);
  });
});

describe('appointment lifecycle', () => {
  it('requires confirmation before check-in and an explicit received amount', () => {
    const state = addBooking(initialState(), input());
    const id = state.bookings[0].id;
    expect(transitionBooking(state, id, 'completed', 78)).toBe(state);
    const confirmed = transitionBooking(state, id, 'confirmed');
    expect(confirmed.bookings[0]).toMatchObject({ status: 'confirmed', amount: 0 });
    expect(transitionBooking(confirmed, id, 'completed')).toBe(confirmed);
    const completed = transitionBooking(confirmed, id, 'completed', 76.5);
    expect(completed.bookings[0]).toMatchObject({ status: 'completed', amount: 76.5, verification: 'sample' });
    expect(calculateMetrics(completed)).toMatchObject({ newClients: 3, revenue: 310.5, completed: 5 });
    expect(state.bookings[0].status).toBe('requested');
  });

  it.each([-1, NaN, Infinity, -Infinity, 1e308])('rejects invalid received amount %s without changing state', (amount) => {
    const state = withOnlyBooking({ status: 'confirmed', amount: 0 });
    expect(transitionBooking(state, state.bookings[0].id, 'completed', amount)).toBe(state);
  });

  it('does not duplicate revenue or overwrite the first amount on repeated check-in', () => {
    const state = withOnlyBooking({ status: 'confirmed', amount: 0 });
    const id = state.bookings[0].id;
    const completed = transitionBooking(state, id, 'completed', 78);
    const repeated = transitionBooking(completed, id, 'completed', 92);
    expect(repeated).toBe(completed);
    expect(calculateMetrics(repeated)).toMatchObject({ newClients: 1, revenue: 78, completed: 1 });
  });

  it('preserves the received amount on refund but removes revenue and acquisition', () => {
    const state = withOnlyBooking();
    const id = state.bookings[0].id;
    const refunded = transitionBooking(state, id, 'refunded');
    expect(refunded.bookings[0]).toMatchObject({ status: 'refunded', amount: 78 });
    expect(calculateMetrics(refunded)).toMatchObject({ confirmed: 1, completed: 1, newClients: 0, revenue: 0 });
    expect(transitionBooking(refunded, id, 'refunded')).toBe(refunded);
    expect(transitionBooking(refunded, id, 'completed', 78)).toBe(refunded);
  });

  it('keeps cancelled appointments out of bookings and no-shows out of visits', () => {
    const state = withOnlyBooking({ status: 'confirmed', amount: 0 });
    const id = state.bookings[0].id;
    const cancelled = transitionBooking(state, id, 'cancelled');
    expect(calculateMetrics(cancelled)).toMatchObject({ confirmed: 0, completed: 0, newClients: 0, revenue: 0 });
    const noShow = transitionBooking(state, id, 'no_show');
    expect(calculateMetrics(noShow)).toMatchObject({ confirmed: 1, completed: 0, newClients: 0, revenue: 0 });
    expect(transitionBooking(cancelled, id, 'confirmed')).toBe(cancelled);
    expect(transitionBooking(noShow, id, 'completed', 78)).toBe(noShow);
  });

  it('does not modify another booking or accept a missing identifier', () => {
    const state = initialState();
    expect(transitionBooking(state, 'missing', 'completed', 78)).toBe(state);
    const updated = transitionBooking(state, 'sample-004', 'completed', 80);
    expect(updated.bookings.find((booking) => booking.id === 'sample-001')).toBe(state.bookings[0]);
  });
});

describe('requests and campaign safety', () => {
  it('normalizes contact details and accepts a request without marketing consent', () => {
    const state = initialState();
    const updated = addBooking(state, input());
    expect(updated.bookings[0]).toMatchObject({
      name: 'Test Client', email: 'test.client@example.com', status: 'requested',
      consent: false, amount: 0, verification: 'sample', source: 'Instagram',
    });
    expect(calculateMetrics(updated).confirmed).toBe(calculateMetrics(state).confirmed);
    expect(calculateMetrics(updated).requests).toBe(2);
    expect(state.bookings).toHaveLength(9);
    const another = addBooking(updated, input());
    expect(another.bookings[0].id).not.toBe(updated.bookings[0].id);
  });

  it.each([
    [{ name: '  ' }, /name/i],
    [{ email: 'not-an-email' }, /email/i],
    [{ appointmentAt: '2026-09-04T16:00:00.000Z' }, /future/i],
    [{ appointmentAt: 'not-a-date' }, /future/i],
    [{ touchAt: '2026-09-06T16:00:00.000Z' }, /verified/i],
    [{ touchAt: '' }, /verified/i],
  ] as const)('rejects invalid request fields %o', (overrides, message) => {
    const state = initialState();
    expect(() => addBooking(state, input(overrides))).toThrow(message);
    expect(state.bookings).toHaveLength(9);
  });

  it('rejects draft campaigns, an unapproved look, and a look outside the campaign', () => {
    const state = initialState();
    expect(() => addBooking(state, input({ campaignId: 'weekend-glow', designId: 'chrome' }))).toThrow(/not accepting/i);
    expect(() => addBooking(state, input({ designId: 'chrome' }))).toThrow(/approved look/i);
    expect(() => addBooking(state, input({ campaignId: 'everyday-french', designId: 'cherry' }))).toThrow(/approved look/i);
    const unapproved = { ...state, designs: state.designs.map((design) => ({ ...design, approved: false })) };
    expect(() => addBooking(unapproved, input())).toThrow(/approved look/i);
  });

  it('records events only for live campaigns', () => {
    const state = initialState();
    expect(recordCampaignEvent(state, 'weekend-glow', 'view')).toBe(state);
    expect(recordCampaignEvent(state, 'missing', 'view')).toBe(state);
    const updated = recordCampaignEvent(recordCampaignEvent(state, 'autumn-edit', 'view'), 'autumn-edit', 'try_on');
    expect(calculateMetrics(updated)).toMatchObject({ views: 291, tryOns: 68 });
    expect(state.campaigns[0].views).toBe(186);
  });

  it('requires every published design to be present and approved', () => {
    const state = initialState();
    expect(() => publishCampaign(state, 'missing')).toThrow(/not found/i);
    expect(() => publishCampaign(state, 'weekend-glow')).toThrow(/approve every/i);
    const approved = { ...state, designs: state.designs.map((design) => ({ ...design, approved: true })) };
    const published = publishCampaign(approved, 'weekend-glow');
    expect(published.campaigns.find((campaign) => campaign.id === 'weekend-glow')?.status).toBe('live');
    expect(publishCampaign(published, 'weekend-glow')).toBe(published);
    expect(approved.campaigns.find((campaign) => campaign.id === 'weekend-glow')?.status).toBe('draft');
    const missingDesign = { ...approved, designs: [] };
    expect(() => publishCampaign(missingDesign, 'weekend-glow')).toThrow(/approve every/i);
    const empty = { ...state, campaigns: state.campaigns.map((campaign) => ({ ...campaign, designIds: [] })) };
    expect(() => publishCampaign(empty, 'autumn-edit')).toThrow(/at least one/i);
  });
});
