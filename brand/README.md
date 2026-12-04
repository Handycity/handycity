# Kundenkarte – Bilder und Farben für Stempari

Diese Dateien sind für das Stempari-Dashboard bestimmt (Kampagne „Handycity
Pass“). Sie werden **nicht** auf handycity.at verwendet. Neu erzeugen mit:

```sh
node scripts/build-wallet-assets.mjs
```

## Was wohin gehört

| Datei | Wofür | Hinweis |
|---|---|---|
| `wallet/apple/logo.png`, `logo@2x.png`, `logo@3x.png` | Apple Wallet – Logo (50 × 50 pt) | Nur das Emblem. Neben dem Logo zeigt die Karte schon „Handycity Pass“, ein Schriftzug wäre doppelt. |
| `wallet/apple/icon-38pt/…` | Apple Wallet – Icon (38 pt, aktuelle Apple-Doku) | Für Sperrbildschirm und Mitteilungen |
| `wallet/apple/icon-29pt/…` | Apple Wallet – Icon (29 pt, ältere PassKit-Doku) | Nur falls Stempari diese Größe verlangt |
| `wallet/google/program-logo-660-INTERIM.png` | Google Wallet – Programmlogo (mind. 660 × 660, wird rund beschnitten) | **Vorläufig**, siehe unten |
| `wallet/google/hero-1032x812.jpg` | Google Wallet – Hero-Bild (empfohlen 1032 × 812) | Optional |

Nimmt Stempari nur **eine** Logo-Datei an, `wallet/apple/logo@3x.png` hochladen.

## Farben in Stempari einstellen

| Einstellung | Wert | Warum |
|---|---|---|
| Beschriftungsfarbe (label color) | `#9c141d` | Markenfarbe der Website, Kontrast 8,3:1 auf Weiß (siehe `DECISIONS.md` Punkt 10) |
| Hintergrund | `#ffffff` | unverändert |
| Schrift | `#101315` | unverändert |
| Google-Wallet-Hintergrund, falls einstellbar | `#9c141d` | Ohne Einstellung nimmt Google die Hauptfarbe des Logos (Rot) |

## Was noch fehlt: die Vektor-Vorlage des Logos

Die größte Logo-Datei im Projekt ist 512 × 341 Pixel groß, das Emblem darin nur
133 Pixel. Für Apple genügt das. Google verlangt aber mindestens 660 Pixel, also
ist das Google-Logo eine 4,3-fache Vergrößerung und sichtbar weich. Bitte die
Originaldatei des Logos (AI, EPS, SVG oder PDF) bei der Grafikerin oder beim
Schilderhersteller anfordern. Mit ihr werden alle Dateien hier neu erzeugt und
gestochen scharf.

## Bei Stempari außerdem zu korrigieren

- **Kontakt-E-Mail:** Auf den Bedingungen und in der Datenschutzerklärung der
  Karte steht als Kontakt des Verantwortlichen eine private Gmail-Adresse. Sie
  muss `office@handycityarkaden.at` sein, wie im Impressum.
- **Name des Verantwortlichen:** Dort steht „Handycity Klagenfurt“. Der
  Verantwortliche ist die Handycity A.K. GmbH, Kardinalplatz 6, 9020
  Klagenfurt am Wörthersee.
- **Anrede:** Die Karte duzt („Sammle 6 Stempel“, „dein Handy“), der
  Abschnitt „So funktioniert’s“ und die Website siezen. Einheitlich „Sie“.
- **Newsletter:** Handycity verschickt (noch) keinen Newsletter. Die Rückseite
  der Karte nennt unter „Meine Karten & Einstellungen“ trotzdem „Newsletter“.
  Bitte ausblenden lassen, bis es einen gibt; erst dann kommt er auch in die
  Datenschutzerklärung auf handycity.at.
- **Supabase:** Die Datenbank betreibt Supabase Pte. Ltd. in Singapur. Bitte
  bestätigen lassen, auf welcher Grundlage ein Zugriff aus Singapur erfolgt
  (z. B. EU-Standardvertragsklauseln laut Anhang des
  Auftragsverarbeitungsvertrags). Bis dahin nennt die Datenschutzerklärung
  keine Grundlage.

Nach jeder Änderung bei Stempari den Workflow „Owner Update Kundenkarte“
starten, auch ohne Eingaben. Er übernimmt das neue Logo und prüft, ob Seite und
Karte noch übereinstimmen.
