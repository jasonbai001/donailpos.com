# True Elegance OS prototype design direction

True Elegance OS is a working name for a new product, not a verified existing brand. Sunday Nail Studio is a fictional North American demonstration salon. All records and photographs are explicitly demonstration material.

Audience: owners of 1–3 nail salons. Single job: publish a feasible nail look and follow it through to a verified visit. English customer and owner UI for the first North American interview prototype; Chinese walkthrough accompanies delivery.

Color tokens: porcelain #F6F7F9, white #FFFFFF, slate ink #252C3A, denim #344567, powder #E6EDFA, rose #F2DFE3. Accessible muted ink #677080. Status green #28664F. The accent is restrained; photography supplies the beauty palette.

Type: Manrope for UI and display, Newsreader italic only in the campaign feature, IBM Plex Mono for small identifiers. Locally bundle font assets if available. Avoid large decorative numbers with no traceable source.

Layout: slim stable sidebar, spacious owner workspace, results on the left and next marketing action on the right. Campaign designs are visible as a photo strip, not hidden behind generic charts. Mobile owner UI collapses navigation; customer pages are real responsive pages, not simulated iPhone hardware.

Signature: an actionable campaign photo composition beside a short, auditable path from visits to bookings to clients. Three subtle accent directions (Studio / Rose / Sage) are available in settings for review; Studio is the baseline.

Comparison of alternatives: dark luxury dashboard would overpower everyday operations; beige editorial would blend into generic beauty templates; cool studio layout keeps records legible and leaves visual personality to the nail art. The selected direction uses a quiet blue action color with photography as the distinctive element.

Shared UI contract: CSS variables --bg, --surface, --ink, --muted, --accent, --accent-soft, --line, --success. Utilities .btn, .btn-primary, .btn-secondary, .btn-ghost, .eyebrow, .field, .badge. Shared Photo component accepts {image:number, className?:string, label?:string}; four-quadrant asset positions 0=cherry, 1=french, 2=cocoa, 3=chrome.

Interaction: real local state, honest demo generation, explicit requested/confirmed/completed booking stages, manual arrival verification, derived metrics. Custom hand photos remain local and are not transformed by a connected AI; sample try-on is explicitly a prepared preview.
