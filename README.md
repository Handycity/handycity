# Handycity.at — Website

Moderne, statische Website für Handycity Klagenfurt. Gebaut mit Astro + Tailwind CSS.

## Setup

```sh
npm install
npm run dev      # Dev-Server auf http://localhost:4321
npm run build    # Produktions-Build in dist/
npm run preview  # Build-Preview starten
```

Astro 7 benötigt mindestens Node.js 22.23.4. Mit `nvm` und der mitgelieferten `.nvmrc` verwenden Sie Node.js 24.

```sh
nvm install
nvm use
node -v  # v24.x
```


## Projektstruktur

```
src/
├── components/          # Astro-Komponenten (Header, Hero, Services, etc.)
├── data/
│   ├── content/         # ← ALLE editierbaren Inhalte (eine YAML je Bereich)
│   └── phone-expert/    # importierte Preisdaten (siehe docs/CODE_REVIEW.md)
├── layouts/             # Layout.astro (SEO + Schema.org), LegalLayout.astro
├── lib/
│   ├── content-store.mjs    # liest + schreibt den Content-Store
│   ├── content-schema.mjs   # Zod-Schema: definiert gueltigen Content
│   ├── content-types.ts     # TypeScript-Typen, aus dem Schema abgeleitet
│   ├── hours.mjs            # Oeffnungszeiten-Formatierung
│   └── brands.mjs           # Marken-Logos und -Emojis
├── pages/               # index, kundenkarte, impressum/, datenschutz/
└── styles/
    └── global.css       # Tailwind + Design-Tokens
public/
├── CNAME                # Custom Domain
├── robots.txt           # verweist auf die generierte sitemap-index.xml
├── brands/ images/ vendor/
scripts/                 # Owner-Actions, Sync-Jobs, Validierung
brand/                   # Wallet-Bilder fuer Stempari (nicht ausgeliefert)
docs/                    # Review + archivierte Dokumente
```

Die Sitemap wird beim Build von `@astrojs/sitemap` erzeugt und liegt nicht im
Repository.

## Inhalte bearbeiten

- [EDITING.md](EDITING.md) — Inhalte direkt in `src/data/content/` bearbeiten
- [OWNER_GUIDE.md](OWNER_GUIDE.md) — Betreiber-Dokumentation mit Schritt-für-Schritt-Beispielen
- [docs/](docs/README.md) — Dokumentationsindex, Engineering-Review, archivierte Dokumente

## Validierung

```sh
npm run content:validate    # Content gegen src/lib/content-schema.mjs pruefen
npm run workflows:validate  # Deploy-Kette: jeder pushende Workflow ist verdrahtet
npm run check               # TypeScript/Astro-Typen
npm run prices:check        # Preis-Import in den Content-Store uebernommen?
npm run stempari:check      # Kundenkarte: Seite und Live-Karte bei Stempari gleich?
npm run build
npm run assets:validate     # laeuft nach dem Build gegen die echten Referenzen
npm run owner:test:updates  # Owner-Änderungen in einer temporären Kopie
npm run test:unit           # enthält auch Prüfungen der gebauten Seiten
npm run test:browser        # Kundenwege im lokalen Chrome
```

`npm run ci:site` führt diese Prüfungen bei Pull Requests und vor jedem Pages-Deployment aus.
Für einen lokalen Durchlauf ohne externe Dienste verwenden Sie `STEMPARI_OFFLINE=1 npm run ci:site`.
Die Browsertests starten ihre eigene Vorschau auf der Loopback-Adresse und blockieren externe Anfragen.
Sie nutzen das installierte Google Chrome. Bei einem abweichenden Installationsort kann `CHROME_PATH`
auf die ausführbare Datei zeigen.

## Owner Quick Start

Fuer den Betreiber gibt es jetzt GitHub-native Pflegewege ohne externes CMS:

- `Actions -> Owner Update Business Info`
- `Actions -> Owner Update Opening Hours`
- `Actions -> Owner Update Price Entry`
- `Actions -> Owner Update Service Item`
- `Actions -> Owner Update Offers`
- `Actions -> Owner Update FAQ Item`
- `Actions -> Owner Update Willhaben Offer`
- `Actions -> Owner Update Content Advanced` (voller Zugriff auf beliebige Felder im Content-Store inkl. Add/Edit/Delete)
- `Actions -> Owner Update Kundenkarte` (Praemie und Stempelregeln; veroeffentlicht nur, wenn die Live-Karte dasselbe sagt)

Diese Workflows schreiben die geprueften Aenderungen direkt nach `main` und loesen danach automatisch Build und Deploy aus.

Bilder werden direkt ueber `public/images/` gepflegt.

## Deployment

Push auf `main` → GitHub Actions baut und deployed automatisch auf GitHub Pages.

## Owner-Flow Test

Zur lokalen Verifikation aller Owner-Add/Edit/Delete-Mechanismen (Preisrechner, Willhaben, FAQ, Services):

```sh
npm run owner:test:updates
```

Jeder Testlauf arbeitet mit einer eigenen temporaeren Kopie der Inhalte und entfernt sie danach. Das Original bleibt unveraendert.

## Phone-Expert Sync (automated)

This repository includes a sync that ingests price data from phone-experts into
`src/data/phone-expert/prices.json`. `npm run prices:normalize` then folds that
file into `calculator.prices`, so the content store stays the single validated
source — the page does not merge it at render time.

Existing owner quotes, including `Preis auf Anfrage`, take priority over imports.
Both owner editors record removed price keys in `calculator.excludedPrices`.
Adding the same row back in an owner editor clears its exclusion.
When editing YAML directly, also copy the removed row's `brand`, `device` and
`repair` into `calculator.excludedPrices` to keep it out of future imports.

> **The scheduled run is currently suspended** and the provenance of this
> dataset is an open question. See `docs/CODE_REVIEW.md` section 2.1 before
> re-enabling it.

- Run locally:

```sh
# use Node version from .nvmrc
nvm install
nvm use

# produce/update the phone-expert data file
npm run sync:phone-expert

# validate generated content
npm run content:validate
```

- CI / GitHub Actions: `.github/workflows/owner-sync-phone-expert.yml` is
  manual-only for now (`workflow_dispatch`); the monthly schedule is commented
  out pending the decision above.

## Kundenkarte (Stempari)

`src/data/content/kundenkarte.yaml` holds the card copy and the rules as
structured data. `https://handycity.at/kundenkarte` is the entry point for
every link we print; see `DECISIONS.md` §9 before changing it.

```sh
npm run stempari:sync    # refresh src/data/stempari/campaign.json and the mirrored card logo
npm run stempari:check   # non-zero when page and live card disagree on the rules
```

Neither runs during `npm run build`. The build reads only committed files and
makes no request to Stempari. Both scripts fall back to the committed snapshot
when the API is slow or down, and neither ever rewrites customer-facing copy.
Tests use `STEMPARI_PREVIEW_FILE` and never touch the live campaign. Never
create a card against the live campaign while testing: it registers a real
person under Handycity's controllership.

Wallet images for the Stempari dashboard: `brand/README.md`.

## Architektur-Entscheidungen

Siehe [DECISIONS.md](DECISIONS.md).
