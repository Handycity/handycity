# DECISIONS.md — Architecture Choices

> **Date:** 2026-04-08

---

## 1. Static Site Generator: Astro

**Choice:** Astro v6
**Alternatives considered:** Eleventy (11ty)

**Rationale:**
- Component-based architecture makes sections easy to isolate and maintain
- Built-in image optimization pipeline
- Islands architecture: Alpine.js only loads where needed, rest is zero-JS HTML
- First-class Tailwind CSS support via Vite plugin
- Excellent build performance (~2s for one-pager)
- Eleventy would work too, but Nunjucks templates become unwieldy for a 12-section page with shared data passing

---

## 2. CMS / Editability: `content.yaml` + GitHub Web UI

**Choice:** Single `src/data/content.yaml` file, edited via GitHub's web editor
**Alternatives considered:** Decap CMS, TinaCMS

> **Superseded (2026-08):** the single file was split into `src/data/content/`
> (one YAML per section, see `CONTENT_FILE_DEFINITIONS` in
> `src/lib/content-store.mjs`). `content.yaml` no longer exists. The decision
> itself — YAML in the repo, edited through GitHub rather than a CMS — still
> holds; only the file layout changed. Content is now validated against
> `src/lib/content-schema.mjs`.

**Rationale:**
- **Simplest possible approach** — zero dependencies, zero authentication setup, zero third-party services
- Owner opens one file on GitHub, edits text, commits → GitHub Actions rebuilds and deploys in ~60 seconds
- YAML is human-readable with clear structure — every field is labeled
- No OAuth configuration, no admin panel to maintain, no security surface
- `EDITING.md` provides step-by-step instructions with field descriptions
- Decap CMS would add complexity (admin UI, OAuth, identity service) for minimal benefit on a single-page site with one editor
- TinaCMS requires a cloud account and adds vendor lock-in
- If the owner later wants a visual editor, Decap CMS can be added without changing the content structure — YAML maps directly to CMS fields

**Trade-off:** No visual preview during editing. Mitigated by the clear field labels in YAML and the fast deploy cycle.

---

## 3. Styling: Tailwind CSS v4

**Choice:** Tailwind CSS v4 via `@tailwindcss/vite` plugin
**Alternatives considered:** Vanilla CSS with custom properties

**Rationale:**
- Utility-first approach produces minimal CSS — only used classes ship
- Final CSS is ~5-8KB for a one-pager (smaller than most hand-written stylesheets)
- Co-location of styles in HTML means no context switching
- Tailwind v4 uses native CSS cascade layers — no config file bloat
- Custom theme tokens defined in `global.css` for brand colors

---

## 4. JavaScript: Alpine.js

**Choice:** Alpine.js + @alpinejs/collapse (~7KB gzipped)
**Alternatives considered:** Vanilla JS, no framework

**Rationale:**
- Declarative syntax directly in HTML — easy to understand for future maintainers
- Handles: mobile menu toggle, FAQ accordion, contact form submission, Google Maps click-to-load
- Alpine's `x-collapse` plugin provides smooth accordion animations with zero custom code
- Vanilla JS would require ~150 lines of imperative code for the same features
- No build step — Alpine is loaded as an ES module

---

## 5. Forms: Web3Forms

**Choice:** Web3Forms (https://web3forms.com)
**Alternatives considered:** Formspree, FormSubmit

**Rationale:**
- Free tier: 250 submissions/month (sufficient for a local repair shop)
- No account required for basic use — just an access key
- GDPR-friendly: EU data processing, no tracking
- Simple POST endpoint — works with static sites
- Owner receives submissions via email
- Honeypot spam protection built in

**Setup required:** Owner must get a free access key from web3forms.com and add it to `content.yaml` → `contact.accessKey`

> **Never implemented (verified 2026-08):** there is no web3forms integration and
> no `contact.accessKey` in the content store. The contact form builds a
> `mailto:` link in the browser (`src/components/Contact.astro`), which means
> submissions depend on the visitor having a mail client configured. If a real
> form backend is wanted, that is a new decision to make, not a setup step to
> follow.

---

## 6. Google Maps: Click-to-Load

**Choice:** Maps iframe loads only after user clicks "Karte laden"
**Rationale:**
- GDPR/DSGVO compliance: no data transmitted to Google without consent
- Performance: saves ~500KB on initial load
- No cookie banner needed for Maps since it's opt-in
- Aligns with Austrian data protection expectations

---

## 7. Analytics: None by default

**Choice:** No analytics installed
**Rationale:**
- Zero cookies = no cookie banner needed
- Owner can add Plausible (privacy-friendly, GDPR-compliant, no cookies) later
- Adding Plausible requires only one `<script>` tag — documented in EDITING.md

---

## 8. Image Strategy

**Current:** Original images in `src/assets/images/`, logo copied to `public/images/`
**Future:** Astro's `<Image>` component can be used to auto-generate WebP/AVIF with responsive srcset
**Note:** For Phase 4, images should be optimized and properly integrated with `<picture>` elements

---

## 9. Loyalty card entry point: our own page, not the provider's link

**Date:** 2026-12-03
**Choice:** Every link Handycity controls (posters, stickers, the counter
display, social profiles, the homepage) points to `https://handycity.at/kundenkarte`.
That page explains the card and links on to the Stempari signup.
**Alternatives considered:** linking or printing the Stempari join URL directly;
a redirect page.

**Rationale:**
- On Stempari's Free and Pro plans the passes are signed under Stempari's
  Apple Pass Type ID. When the contract ends the cards are blocked and their QR
  codes redirect to stempari.at. Every URL after our page belongs to the
  provider. This page is the one URL in the funnel we own, so a provider
  change means editing `kundenkarte.yaml`, not reprinting.
- There is no server-side redirect: the site is static on GitHub Pages. The
  outbound link is the control, and the page works with JavaScript off.
- There is no automatic forward. A timed redirect fails WCAG 2.2.1 unless the
  visitor can stop it, nobody can tell when a page has been read, and this is
  where a customer learns who processes their data before handing it over.
- `build.format: 'preserve'` makes the page `kundenkarte.html`, which GitHub
  Pages serves at `/kundenkarte` with a 200. Under the default `directory`
  format `/kundenkarte` is a 301 to `/kundenkarte/`. The printed URL, the
  canonical and the sitemap entry are the same string.
- `?src=…` values on printed codes are accepted and ignored for now. The site
  has no analytics (decision 7) and GitHub Pages exposes no logs. They are on
  the printed codes so that the URLs need not change once something can read
  them.
- The homepage links to the page once, from the hero, below the two repair
  buttons. The original brief also asked for a card section after the
  Geräte-Retter-Prämie. It was built and removed on 2026-12-04 at the owner's
  request: homepage visitors come for repairs, the card matters mostly in the
  shop, and a second pointer to the same page made the card too prominent.
  The card's FAQ questions (`topic: kundenkarte`) are only on this page.

**Do not:** replace the page with a meta refresh, link print material to
karte.stempari.at, add the page to the sitemap exclusion filter, or add a
second card section to the homepage without the owner asking for it.

---

## 10. Brand red on the loyalty card: `#9c141d`

**Date:** 2026-12-03
**Choice:** The card's label colour is the site's brand token `--color-brand:
#9c141d`, not `#e71518`, which the campaign was configured with.

**Rationale:**
- The label colour sets small uppercase text on a white card. `#e71518` on
  white measures 4.65:1, which barely passes WCAG AA for normal text.
  `#9c141d` measures 8.3:1.
- `#9c141d` is already the brand colour of every heading and button on the
  site. The card is reached from the site, so the two should match.
- `#e71518` is close to the red of the emblem artwork (a gradient around
  `#e41418`). That red stays in the logo image. It is artwork, not a colour
  token, and should not be "corrected" towards either value.

**Applied:** on the site, the card preview uses the `brand` token. On the card,
the owner changes the label colour in the Stempari dashboard (see
`brand/README.md`). Until then `npm run stempari:check` prints a warning. It is
a warning and not a failure because a colour cannot mislead a customer.
