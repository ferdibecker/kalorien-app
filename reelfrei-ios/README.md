# Reelfrei – Instagram ohne Reels-Feed (iOS-MVP)

Reelfrei ist eine iOS-App, die **Instagrams eigene mobile Website** (instagram.com) in einer
WebKit-Ansicht anzeigt und dabei den Reels-Feed sperrt. Reels, die dir jemand **per
Direktnachricht schickt**, öffnen sich weiterhin normal. Danach geht es zurück in den Chat,
ohne weitere vorgeschlagene Reels.

Die App baut Instagram nicht nach und kopiert kein Design. Was du siehst, ist Instagram selbst.
Reelfrei blendet nur Reels-Zugänge aus und fängt Navigationen ab.

---

## 1. Machbarkeitsanalyse

| Ansatz | Ergebnis |
|---|---|
| **Modifizierte Instagram-App** (gepatchte IPA, „Tweaks“) | ❌ Verstößt gegen Instagrams Nutzungsbedingungen und Urheberrecht. Braucht eine entschlüsselte IPA und Sideloading oder Jailbreak und riskiert eine Kontosperre. Nicht weiterverfolgt. |
| **Offizielle APIs** | ❌ Die *Basic Display API* wurde am 4.12.2024 eingestellt. Die verbleibende *Instagram Graph API* gilt nur für Business- und Creator-Konten und nur für **eigene** Inhalte (eigene Medien, Kommentare, Insights, Veröffentlichen, Business-Messaging). Home-Feed, Stories von Freunden und private DMs gibt es **nicht** per API. Ein nativer Client ist damit nicht möglich. |
| **Inoffizielle „private API“** (nachgebaute App-Schnittstelle) | ❌ Verstößt gegen die Nutzungsbedingungen und bringt ein hohes Sperrrisiko. Die App müsste das Passwort selbst verarbeiten und widerspricht damit der Sicherheitsvorgabe. |
| **WebView mit instagram.com** | ✅ **Gewählt.** Instagram bietet auf instagram.com eine mobile Web-Version mit Feed, Stories, DMs, Profilen, Suche, Posten und Aktivität. Du meldest dich auf Instagrams eigener Seite an, die App sieht das Passwort nie. Reels lassen sich über URL-Regeln und DOM-Filter zuverlässig vom Rest trennen. Die Nutzungsbedingungen sind auch hier eine Grauzone, siehe Abschnitt 5. |
| Alternative: Safari-Web-Erweiterung | ✅ Möglich mit derselben `reelguard.js`, dann aber in Safari statt als eigene App. |

### Technische Trennung „Reel per DM“ vs. „Reels-Feed“

Instagram adressiert Inhalte über URLs. Der Schutz entscheidet anhand von **Ziel und Herkunft**
jeder Navigation (`GuardScript/reelguard.js`, Funktion `decide`):

| Ziel | Herkunft | Entscheidung |
|---|---|---|
| `/reels/`, `/reels/audio/…` usw. (Feeds) | egal | **gesperrt** |
| einzelnes Reel `/reel/<code>/` | aus einem Chat `/direct/…` | **erlaubt** und als „Freigabe“ an genau diesen Code gebunden, Rückkehrziel = dieser Chat |
| einzelnes Reel | von einem anderen Reel (Wischen) | **gesperrt** → zurück in den Chat |
| einzelnes Reel | Feed, Profil, Explore, Story, Direktaufruf | **gesperrt** (per Einstellung lockerbar, Wischen bleibt gesperrt) |
| Reels-Tab eines Profils `/<name>/reels/` | egal | **gesperrt** (Einstellung) |
| alles andere | egal | erlaubt |

### Schutzschichten

1. **Nativ** (`NavigationPolicy.swift`): Vollständige Seitenladungen des Reels-Feeds werden
   abgebrochen. `instagram://`-Links öffnen die Original-App nicht. Externe Links öffnen sich
   in einer Safari-Ansicht.
2. **Prüfung beim Laden** jeder Seite, auch nach einem Neuladen. Die Freigaben liegen im
   `sessionStorage` der Web-Ansicht.
3. **History-Wächter**: Instagram ist eine Single-Page-App. `pushState`, `replaceState` und
   `popstate` (Wischgesten vor und zurück) werden geprüft. Bei einer Sperre verdeckt ein Schild
   kurz die Seite, Videos werden gestoppt und die App leitet zurück.
4. **Klick-Abfang**: Gesperrte Links öffnen sich gar nicht erst, stattdessen erscheint ein kurzer Hinweis.
5. **URL-Polling** alle 0,5 s als Sicherheitsnetz.
6. **Video-Sperre auf DM-Reels**: Das Loop wird abgeschaltet. Nach dem Ende geht es zurück in
   den Chat. Füllt ein anderes Video den Bildschirm (Weiterwischen ohne URL-Wechsel), greift die Sperre.
7. **DOM-Filter**: Der Reels-Tab in der Navigationsleiste verschwindet, die übrigen Tabs rücken
   zusammen. Ausgeblendet werden außerdem vorgeschlagene Reels und Reels-Karussells im
   Home-Feed, Reel-Kacheln in Explore und der Reels-Tab in Profilen. In Chats wird **nichts**
   ausgeblendet.

### Login & Sicherheit

- Die Anmeldung läuft auf Instagrams Login-Seite per HTTPS, inklusive Zwei-Faktor-Authentifizierung
  und „Mit Facebook anmelden“. Dieser Login wird im WKWebView geladen.
- Die App **liest, speichert und überträgt keine Zugangsdaten**. Kein Skript fasst Formularfelder an.
- Die Sitzung besteht nur aus Instagrams Cookies im persistenten `WKWebsiteDataStore`. Sie liegen
  im App-Container und sind durch die iOS-Datenverschlüsselung geschützt.
- Passwort-AutoFill kommt, wo iOS es anbietet, aus dem iOS-Schlüsselbund und nicht von der App.
- Nachrichten aus der Web-Ansicht an die App werden nur vom Instagram-Hauptframe angenommen.
- Abmelden löscht alle Website-Daten: Einstellungen → Apps → Reelfrei → „Abmelden & Daten löschen“.

---

## 2. Was tatsächlich funktioniert (ehrliche Übersicht)

Reelfrei kann nur, was **Instagrams mobile Website** kann. Umfang und Aussehen bestimmt Instagram
und kann sich jederzeit ändern.

| Funktion | Status |
|---|---|
| Home-Feed mit Fotos und Beiträgen | ✅ |
| Stories ansehen | ✅ |
| Eigene Story veröffentlichen | ⚠️ nur so weit die mobile Website es anbietet, weniger Werkzeuge als die App. Vor dem Einsatz testen. |
| Direktnachrichten (Text, Fotos, Reaktionen, Antworten) | ✅ |
| Per DM geschicktes Reel öffnen (Video, Ton, Like, Kommentar, Teilen) | ✅ mit dem Reel-Player der Website. Untertitel nur, wo Instagram Web sie zeigt. |
| Nach dem Reel zurück zum Chat, keine weiteren Reels | ✅ |
| Profile, Folgen/Entfolgen, Follower-Listen | ✅ |
| Beiträge posten | ✅ Foto-Upload über die Website, eingeschränkte Bearbeitung |
| Likes, Kommentare, Teilen | ✅ |
| Suche nach Nutzern und Hashtags | ✅ |
| Aktivität / Benachrichtigungsliste in der App | ✅ |
| **Push-Benachrichtigungen** | ❌ Nicht möglich: Ein WKWebView unterstützt kein Web-Push, und es gibt keine offizielle API dafür. |
| Sprach- und Videoanrufe, Live | ❌ auf der mobilen Website nicht bzw. nur eingeschränkt verfügbar |
| Reels-Tab, Reels-Feed, vorgeschlagene Reels | 🚫 gesperrt, so gewollt |

**Aussehen:** Die App zeigt Instagrams echte mobile Website. Sie sieht der App sehr ähnlich, ist
aber nicht pixelgleich. Ein paar Bedienelemente unterscheiden sich, und gelegentlich erscheinen
„In der App öffnen“-Hinweise von Instagram.

**Wartung:** Die URL-Regeln (Schichten 1–6) sind robust, denn Instagram ändert seine URLs selten.
Die DOM-Filter für „vorgeschlagen“ erkennen Texte wie „Vorgeschlagen für dich“ oder einen
„Folgen“-Knopf. Nach Änderungen an Instagram können sie nachjustiert werden müssen, die
Reel-Sperre selbst bleibt davon unberührt.

---

## 3. Projektstruktur

```
reelfrei-ios/
├── project.yml                  XcodeGen-Projekt (erzeugt Reelfrei.xcodeproj)
├── GuardScript/reelguard.js     Kern: Routen-Policy + Schutzschichten (wird injiziert)
├── Reelfrei/
│   ├── ReelfreiApp.swift        App-Einstieg, Audio-Session
│   ├── ContentView.swift        WebView + Schild + Hinweise (sonst keine eigene UI)
│   ├── BrowserController.swift  WKWebView, Delegates, Skript-Injektion, Login-Sicherheit
│   ├── NavigationPolicy.swift   native Regeln für Seitenladungen & externe Links
│   ├── GuardSettings.swift      Einstellungen → JS-Konfiguration
│   └── Settings.bundle/         Schalter in der iOS-Einstellungen-App
├── ReelfreiTests/               XCTest für NavigationPolicy
└── js-tests/                    Node- und Browser-Tests für reelguard.js
```

## 4. Installation auf dem iPhone

Voraussetzungen: ein Mac mit Xcode 15 oder neuer und eine Apple-ID.

```bash
brew install xcodegen
cd reelfrei-ios
xcodegen                 # erzeugt Reelfrei.xcodeproj
open Reelfrei.xcodeproj
```

1. In Xcode: Target **Reelfrei** → *Signing & Capabilities* → dein Team auswählen. Die
   Bundle-ID `com.example.reelfrei` in etwas Eigenes ändern, z. B. `de.deinname.reelfrei`.
2. iPhone per Kabel verbinden. Auf dem iPhone den **Entwicklermodus** einschalten
   (Einstellungen → Datenschutz & Sicherheit).
3. Mit ▶︎ starten. Beim ersten Mal auf dem iPhone unter Einstellungen → Allgemein →
   VPN & Geräteverwaltung dem Entwickler vertrauen.
4. In der App bei Instagram anmelden.

Mit einer **kostenlosen** Apple-ID läuft die App 7 Tage und muss danach neu aus Xcode installiert
werden. Mit dem Apple Developer Program (99 €/Jahr) läuft sie ein Jahr, auch per TestFlight.

**Tipp:** Lösch die Original-Instagram-App, sonst bleibt der Reels-Feed nur einen Tap entfernt.
Sperr aber *nicht* instagram.com über die Website-Beschränkungen der Bildschirmzeit. Diese gelten
für WebKit systemweit und würden auch Reelfrei treffen.

**Einstellungen:** Einstellungen → Apps → Reelfrei, siehe `Settings.bundle`.

## 5. Rechtliches / App Store

- Für den **privaten Gebrauch** auf deinem eigenen Gerät gedacht.
- Eine Veröffentlichung im App Store ist riskant. Apple kann die App nach den Richtlinien zu
  Drittanbieter-Diensten (5.2.2), Markenrechten (5.2.1) und Mindestfunktionalität (4.2) ablehnen.
  Meta kann Einwände erheben. Name und Symbol dürfen „Instagram“ nicht verwenden.
- Instagram kann die Web-Version jederzeit ändern oder Web-Ansichten in Apps einschränken.

## 6. Tests

```bash
cd reelfrei-ios
npm test                 # Policy-Unit-Tests + Browser-Tests (Playwright/Chromium) der Schutzschichten
```

In Xcode: ⌘U führt `ReelfreiTests` aus.

Was automatisiert geprüft ist: die Routen-Policy sowie Klick-Abfang, History-Wächter, Sperren nach
Neuladen, Wischgesten und DOM-Filter, jeweils auf einer selbst gebauten Mock-Seite in Chromium.
**Nicht** automatisiert geprüft ist das Verhalten gegen die echte instagram.com, auf einem iPhone
und in WebKit. Das ist der erste manuelle Test, siehe Checkliste.

### Manuelle Checkliste (erster Test auf dem iPhone)

- [ ] Login klappt, die App bleibt nach einem Neustart angemeldet
- [ ] Untere Leiste: kein Reels-Symbol
- [ ] Home-Feed: Fotos von Freunden sichtbar, keine „Vorgeschlagene Reels“-Blöcke
- [ ] Explore: keine Reel-Kacheln, Suche nach Nutzern funktioniert
- [ ] Profil eines Freundes: kein Reels-Tab, ein Tipp auf eine Reel-Kachel zeigt den Hinweis
- [ ] Ein Freund schickt ein Reel per DM → es öffnet sich mit Ton → nach dem Ende zurück im Chat
- [ ] Im geöffneten DM-Reel nach oben wischen → kein nächstes Reel, zurück im Chat
- [ ] Story ansehen, Nachricht schreiben, Beitrag liken und kommentieren
- [ ] Safari-Webinspektor (nur Debug-Build): `__reelfrei.stats` zeigt Sperren und Ausblendungen
