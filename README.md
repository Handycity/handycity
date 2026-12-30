# Handycity.at — Website

Auf der Website von Handycity Klagenfurt finden Kunden den Preisrechner,
Angebote, die Kundenkarte und den Kontakt zum Geschäft.
Der [Betreiberleitfaden](OWNER_GUIDE.md) erklärt, wie Sie die Inhalte ändern.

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
│   └── content/         # editierbare Inhalte (eine YAML je Bereich)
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

## Reparaturpreise pflegen

**Einzelnen Preis ändern.** Wählen Sie unter **Actions → Owner Update Price Entry**
die Aktion `upsert`. Geben Sie Marke, Modell, Reparatur und Preis ein, etwa
`ab €69` oder `Preis auf Anfrage`. Die geprüften Angaben werden in
`src/data/content/calculator.yaml` gespeichert.

**Preisliste manuell ergänzen.** Der Zeitplan ist deaktiviert. Die Nutzungsrechte
am hinterlegten Datensatz sind noch offen. Hinweise zur Herkunft und den offenen
Fragen stehen in [Abschnitt 2.1 der technischen Prüfung](docs/CODE_REVIEW.md).
Verwenden Sie unter **Actions → Refresh Repair Prices → Run workflow** im Feld
`source` die URL oder den Repository-Pfad einer freigegebenen JSON-Datei.
Ein leeres Feld verwendet den hinterlegten Datensatz.

Bestehende Einträge haben Vorrang, auch bei `Preis auf Anfrage`. Die beiden
Editoren merken sich entfernte Preise in `calculator.excludedPrices` und heben
die Sperre beim erneuten Eintragen auf. Bei einer direkten Änderung der YAML-Datei
tragen Sie `brand`, `device` und `repair` jeder entfernten Zeile dort selbst ein.

<details>
<summary>Preisliste lokal mit einer freigegebenen Datei prüfen</summary>

Die ersten beiden Befehle schreiben lokale Dateien. Prüfen Sie die Änderungen
vor der Veröffentlichung.

```sh
PHONE_EXPERT_SOURCE=./preise.json npm run sync:phone-expert
npm run prices:normalize
npm run prices:check
npm run content:validate
```

</details>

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
