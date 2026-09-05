# Belu AI pre-signup salon diagnostics

The anonymous diagnosis checks publicly accessible homepage HTML and business details supplied by the owner. It does not require an account, verified email, subscription, model credential, or OpenClaw connection. This implementation makes no model call and performs no account creation, outreach, advertising, or booking action.

## Mount and run

```js
import { createDiagnosticsHandler } from './diagnostics.mjs';
const diagnostics = createDiagnosticsHandler({ env: process.env });
// Inside the existing server request callback:
if (await diagnostics(req, res)) return;
```

The existing application server owns port `127.0.0.1:5174`. Start it through `npm run server`; the UI development proxy must forward `/api/diagnostics` to that server. There is no separate diagnostics daemon. The handler returns `false` for other paths.

Set `APP_ORIGIN=https://your-app.example` in production. `APP_ALLOWED_ORIGINS` can contain a comma-separated list of additional exact trusted application origins. Only HTTPS origins are accepted outside loopback. Without `APP_ORIGIN`, the defaults are `http://127.0.0.1:5173`, `http://localhost:5173`, and their port 4173 preview equivalents. A configured production origin replaces those defaults. No wildcard, `null`, missing Origin, or arbitrary Host is accepted. The Host must match a configured application host or the local upstream socket's loopback host and port. No forwarded-host header is trusted.

## Endpoint

`POST /api/diagnostics`, `Content-Type: application/json`, from the configured application Origin:

```json
{
  "studioName": "Sunday Nail Studio",
  "city": "White Plains, NY",
  "website": "https://salon.example/",
  "phone": "+1 914 555 0123",
  "address": "12 Main Street",
  "bookingUrl": "https://booking.example/sunday",
  "googleProfileUrl": "https://www.google.com/maps/place/sunday",
  "instagramUrl": "https://www.instagram.com/sunday"
}
```

Only `studioName` and `city` are required. Empty optional strings are omitted. Unknown fields, nonstrings, control characters, and oversized values are rejected. The combined JSON body limit is 8 KB. Name/city allow 160 characters, phone 80, address 320, and each URL 2,048. Phone input needs at least seven digits. URLs must be public HTTPS addresses without credentials or a custom port. The submitted website path/query are preserved and its fragment removed: enter the final homepage address you intend to inspect. Only `website` is requested. Booking and profile URLs are not visited, and their presence does not establish that booking, social accounts, or profile ownership work.

Successful responses are the report directly, without an additional `report` wrapper:

```ts
type Report = {
  id: string; // New UUID per response; no server-side report lookup is created.
  createdAt: string; // ISO timestamp.
  studio: {
    studioName: string; city: string;
    website?: string; phone?: string; address?: string;
    bookingUrl?: string; googleProfileUrl?: string; instagramUrl?: string;
  };
  coverage: { checked: number; total: 15 };
  score: number | null; // Integer percent; null below eight observed checks.
  scoreLabel: 'preliminary';
  categories: Array<{
    id: 'seo' | 'experience' | 'local';
    nameKey: string;
    score: number; // Passed weight, NOT a percentage.
    maxScore: number; // Observed weight, unknown items excluded.
    checks: Array<{
      id: string; titleKey: string; actionKey: string; weight: 1;
      status: 'pass' | 'attention' | 'unknown';
      evidence: string;
      evidenceSource: 'website' | 'owner_input' | 'unavailable';
      evidenceKey: string;
      evidenceParams: Record<string, string | number>;
    }>;
  }>;
  limitations: string[];
};
```

`nameKey`, `titleKey`, `actionKey`, `evidenceKey`, and `limitations` are stable English source strings for the UI's English/Chinese/Korean dictionaries. Render `t(check.evidenceKey, check.evidenceParams)` for a localized observation. Source excerpts and supplied business details remain as entered; display them as text, never HTML. Evidence excerpts are capped at 240 characters. The `evidence` field is the already interpolated English equivalent for nonlocalized consumers.

Errors use `{ "error": { "code": "…", "message": "…" } }`. Input/blocked-destination errors return 400; Origin errors 403; unsupported methods 405; body timeout 408; body too large 413; unsupported media 415; IP rate limit 429; invalid origin configuration or capacity limit 503. A failed external website response, DNS failure, timeout, redirect, unsupported content, or complex page instead returns a **200 report with unavailable website checks**, because that failure does not establish that the salon lacks the checked information. No raw network error, response body, cookie, or credential is echoed in API errors.

## Observations and scoring

Each of the fifteen checks has weight one. `coverage.checked` includes only `pass` and `attention`. Overall score is `round(passed / observed * 100)` when at least eight checks are observed; otherwise it is `null`. Category `score / maxScore` uses the same observed denominator. An all-unknown category is `0 / 0`, which the UI must show as unavailable. Unknown items never become failed checks or zero-valued measurements. The UI must keep the preliminary label and coverage visible even at a high score.

| Category | Check ID | What can be observed |
| --- | --- | --- |
| Search readiness | `title` | A nonempty HTML title exists. |
| Search readiness | `description` | A nonempty description meta tag exists. |
| Search readiness | `heading` | A nonempty first H1 exists. |
| Search readiness | `image_alt` | Ratio of image elements with an alt attribute; no images means unknown. |
| Search readiness | `city` | The city before the first comma appears in normalized page text. |
| Website experience | `https` | The requested HTTPS page returned readable HTML after TLS validation. |
| Website experience | `viewport` | A viewport meta tag includes `width=device-width`. |
| Website experience | `booking` | An HTTP(S) anchor has a booking/appointment label or URL, or an owner supplies a booking URL. |
| Website experience | `tap_to_call` | A phone-shaped `tel:` link exists. |
| Website experience | `social` | A recognized social-host link exists, or the owner supplies one. |
| Local presence | `business_name` | The supplied salon name appears in the page, otherwise its owner-supplied value. |
| Local presence | `phone` | A North American phone-shaped string or `tel:` link exists, otherwise the supplied phone. |
| Local presence | `address` | The supplied address appears in the page, otherwise the supplied address; absent input is unknown. |
| Local presence | `google_profile` | A recognized Google Maps/Business Profile link exists, or the owner supplies one. |
| Local presence | `prices` | A dollar/USD/CAD price-shaped amount appears in page text. |

These are presence heuristics, not a semantic accessibility audit or proof of conversion quality. An empty `alt=""` is accepted as an attribute because decorative images may correctly use empty alternatives; text quality is not evaluated. A price-like amount could refer to a product or offer. A booking-shaped link may lead only to a phone/contact page. No booking completion, social activity, phone reachability, address ownership, or Google profile status is inferred. Provided fields that substitute for missing or unreadable website content are explicitly marked `owner_input`; they never become website-verified evidence.

Script, style, template, noscript and comment content is excluded. A page with fewer than 120 text characters, a typical application root, and an external script is treated as a likely JavaScript shell: content-dependent checks remain unknown. Its title, meta description, viewport and successful HTTPS access are still inspectable. Other missing static fields are labeled as not found in downloaded HTML, with a limitation that rendered pages and other URLs were not tested. Pages over 20,000 tags are not partially scored.

No website yields only owner-provided observations. A denied request, such as the pilot website returning HTTP 401 during the September 5, 2026 development check, leaves website checks unknown; it is not evidence of a broken website. HTTP 401 and 403 are explicitly reported as restricted automated access, with the status in localized evidence and a limitation saying this does not mean the website is offline. Missing data never produces an invented Google rank, rating, traffic estimate, lost revenue, Lighthouse score, Core Web Vitals, or PageSpeed measurement.

Google documents title elements and headings as inputs into its generated search titles; our presence checks do not predict which title Google displays. Meta descriptions may inform snippets, but a supplied description does not guarantee a particular snippet. See [Google title links](https://developers.google.com/search/docs/appearance/title-link) and [Google snippets](https://developers.google.com/search/docs/appearance/snippet). Empty alternatives for decorative images follow [W3C decorative-image guidance](https://www.w3.org/WAI/tutorials/images/decorative/).

## Network and abuse boundaries

- HTTPS only, port 443. Block private, loopback, link-local, reserved, mapped IPv6, metadata and unsupported local hostnames, reusing `isPublicAddress` from `openclaw.mjs`.
- Resolve every DNS answer and reject the entire result if any answer is blocked or has an inconsistent address family. Dial one verified IP via a fixed lookup callback while preserving the original TLS hostname and certificate verification. No second DNS lookup, proxy-environment fallback, cookie, authorization header, or user-controlled request header is used.
- Do not follow redirects, even to another public host. The report asks the owner to supply the final HTTPS address. No linked pages, image resources, scripts, stylesheet, booking endpoint, social profile, or metadata endpoint is fetched.
- Limit DNS plus HTTPS transfer to ten seconds and response HTML to 1 MiB, including chunked responses. Require HTML content type and reject compressed responses despite requesting identity encoding. Reject unsupported content instead of pretending to inspect it.
- Limit body arrival to five seconds and simultaneous diagnostics work to four per handler/application process. Per-IP limit is five attempts per ten minutes, with `Retry-After`. The limiter keys on the actual socket address, ignores spoofable forwarding headers, expires entries, and caps its map at 10,000 entries.
- CORS permits the exact configured origin and Content-Type for POST only. No credentialed CORS is enabled. Reports are sent with `Cache-Control: no-store` and are not persisted by this handler. Only temporary rate-limit counters live in process memory.

For a production deployment behind a reverse proxy, the socket IP is normally the proxy's IP, so this local limiter is conservatively shared. Add an edge rate limit using the hosting provider's authenticated client-IP context; do not blindly trust browser-supplied `X-Forwarded-For`. Multiple application replicas also need a shared/edge quota and network egress enforcement. The service is an initial bounded public diagnostic, not a crawler or browser-rendering service.

## Verification

Run `node --test server/diagnostics.test.mjs`. Deterministic tests use injected DNS and native-request mocks to validate address rejection, pinned TLS routing, redirect refusal, HTML/body caps, timeouts, exact Origin/Host rules, anonymous operation, rate and concurrency limits, evidence provenance, JavaScript shells, malformed HTML, and unknown-score handling. No external credential or real customer account is used in tests.
