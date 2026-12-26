# Kalorien – mein eigener Kalorien-Tracker

Eine Web-App (PWA), die sich auf dem Handy wie eine normale App verhält: Icon auf dem Home-Bildschirm, Vollbild, funktioniert auch offline (bis auf Scannen und Foto-Analyse).

## Funktionen

- **Tagesübersicht** im Lifesum-Stil: Ring mit „kcal übrig“, Gegessen / Ziel, Balken für Kohlenhydrate, Eiweiß und Fett, Mahlzeiten (Frühstück, Mittagessen, Abendessen, Snacks), Rückblick auf die letzten 7 Tage, Blättern zwischen Tagen.
- **Barcode scannen** mit der Kamera → Nährwerte kommen von [Open Food Facts](https://world.openfoodfacts.org) (kostenlos, ohne Anmeldung). Alternativ Code eintippen oder Barcode aus einem Foto lesen.
- **Produkt nicht gefunden?** → „Nährwerttabelle fotografieren“: Claude liest die Tabelle auf der Verpackung ab, und die App merkt sich das Produkt für den nächsten Scan.
- **Essen fotografieren** → Claude erkennt die einzelnen Bestandteile, schätzt Gramm und Kalorien. Du kannst jede Menge anpassen, Teile entfernen oder einen Hinweis ergänzen („mit Sahnesoße“) und neu schätzen lassen.
- **Suche** in Open Food Facts plus „Zuletzt gegessen“ für schnelles Nachtragen.
- **Schätzen per Text:** Einfach eintippen, was du gegessen hast (z. B. „Frischkäsebrot“) → Claude schätzt die Kalorien, mit Rückfragen zum Antippen. Das Ergebnis landet unter „Meine Lebensmittel“ und ist beim nächsten Mal ohne Claude sofort da.
- **Rückfragen** bei Foto- und Text-Schätzungen (Portion, Zubereitung, Soße …) für genauere Werte.
- **Manuelle Eingabe**, Einträge bearbeiten/löschen (mit Rückgängig).
- **5 Designs** (Grün, Rosa, Braun, Rot, Blau), jeweils mit Dunkelmodus – in den Einstellungen wählbar.
- **Pixel-Tiere** als Deko: Ente oben im Tagebuch, Teddy auf der Wochen-Karte, Axolotl beim Laden und in den Einstellungen (in `sprites.js`, Animation in `pixel.css`).
- **Einstellungen**: Kalorienziel (auch per Rechner aus Alter/Größe/Gewicht/Aktivität), Makro-Verteilung, Claude-Modell, Backup exportieren/importieren.

Alle Daten bleiben auf deinem Handy (im Browser-Speicher). Mach ab und zu ein Backup über die Einstellungen.

## Aufs Handy bringen

Kamera-Zugriff erlauben Browser nur über **HTTPS**. Am einfachsten geht das kostenlos mit **GitHub Pages**:

1. Diesen Ordner in ein GitHub-Repository hochladen (der Ordner `node_modules` wird nicht gebraucht).
2. Im Repository: *Settings → Pages → Source: „Deploy from a branch“*, Branch `main`, Ordner `/ (root)` → Speichern.
3. Nach ca. einer Minute ist die App unter `https://<dein-name>.github.io/<repo-name>/` erreichbar.
4. Auf dem Handy öffnen und zum Home-Bildschirm hinzufügen:
   - **iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“.
   - **Android (Chrome):** Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
5. Beim ersten Scannen die Kamera erlauben.

Alternativ geht jeder andere statische Hoster mit HTTPS (Netlify, Cloudflare Pages …).

## Schätzen über den Claude-Chat (Standard, ohne Extrakosten)

Die App kann den Claude-Chat nicht selbst fragen, die Übergabe läuft per Kopieren und Einfügen und nutzt dein normales Claude-Abo:

- **Aus der App starten:** Suche → „… im Claude-Chat schätzen“ oder Foto → „Essen im Chat fotografieren“. Der Chat öffnet sich mit fertiger Frage (sie ist auch kopiert). Claude schreibt am Ende eine Zeile `KALORIEN-APP {…}` → kopieren → in der App „Antwort einfügen“.
- **Im Chat starten:** Foto im Claude-Chat hochladen, Zeile kopieren, in der App unten links **„Aus Claude“** → „Antwort einfügen“. Damit Claude die Zeile von selbst schreibt: einmal ein Claude-Projekt „Kalorien“ anlegen und die Anweisung einfügen, die die App unter „Aus Claude“ → „So richtest du Claude einmal ein“ kopiert.
- Unbekannter Barcode → Nährwerttabelle im Chat fotografieren → die App merkt sich das Produkt.

## Alternativ: direkt in der App schätzen (Claude API, kostet extra)

In den Einstellungen „Wie soll Claude schätzen?“ auf „Direkt in der App (API-Schlüssel)“ stellen. Dann:


1. In der [Claude Console](https://platform.claude.com) anmelden, unter **API Keys** einen Schlüssel erstellen und etwas Guthaben aufladen.
2. In der App oben rechts auf das Zahnrad → **API-Schlüssel** einfügen → Speichern.
3. Modell wählen:
   - **Claude Opus 5.6** (Standard) – genaueste Schätzungen, grob 3–6 Cent pro Schätzung (Foto oder Text)
   - **Claude Sonnet 5.6** – etwas günstiger
   - **Claude Haiku 5.5** – am günstigsten, weniger genau

Der Schlüssel wird nur auf deinem Gerät gespeichert, und die App schickt ihn direkt an die Claude API. Die Seite also nicht mit anderen teilen, solange dein Schlüssel eingetragen ist, und dem Schlüssel in der Console ein Ausgabenlimit geben.

Barcode-Scan, Suche und manuelle Eingabe funktionieren auch ohne Schlüssel.

## Lokal testen

```bash
npx http-server -p 8080 .     # oder: python3 -m http.server 8080
```

Dann `http://localhost:8080` öffnen (auf `localhost` erlaubt der Browser die Kamera auch ohne HTTPS).

## Technik

| Datei | Inhalt |
|---|---|
| `index.html`, `styles.css`, `app.js` | Die App (reines JavaScript, kein Build-Schritt nötig) |
| `sprites.js`, `pixel.css` | Pixel-Tiere und ihre Animation |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline-Fähigkeit und App-Icon |
| `vendor/anthropic.js` | Offizielles Anthropic SDK, für den Browser gebündelt |
| `vendor/zxing.js` | Barcode-Erkennung für iPhone/Safari (Android nutzt den eingebauten Barcode-Detektor) |

Die Dateien in `vendor/` sind fertig im Ordner. Nur zum Aktualisieren der Bibliotheken: `npm install && npm run vendor`.

Nachdem du etwas an der App geändert hast, erhöhe `VERSION` in `sw.js` und `APP_VERSION` in `app.js`.

**Updates aufs Handy:** Die App holt ihre Dateien immer frisch vom Server (der Offline-Speicher springt nur ohne Internet ein). Kommt die App aus dem Hintergrund zurück, schaut sie nach einer neuen Version und lädt sich dann selbst neu („App aktualisiert“). Notfalls: *Einstellungen → Nach Update suchen*. Die aktuelle Versionsnummer steht direkt darunter.
