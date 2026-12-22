# Content-Planer Social Media · Sit&Watch / Best Placed Media

Planung und Abarbeitung aller Vorarbeiten für Social-Media-Inhalte (Harry, Lena, Sit&Watch, Best Placed Media):

- **Aufgaben** je Person, Kanal und Gewerk; Tag / Woche / Monat, Kalender oder Liste („Meine Aufgaben“)
- **Regelwerk**: Checkliste je Output-Typ; Fertig-Termin = Veröffentlichung minus 28 Tage (in Fanpage Karma eingeplant), alle Punkte davor
- **Vorlauf**: Meeting-Ansicht mit gesichertem Vorlauf, Fertigstellungsplan je KW und Rückblick
- **Mediathek**: Rohmaterial und fertige Produkte (Bilder, Videos, Dokumente) für alle im Team
- Dashboard je Account, Themenspeicher, Formate, Auslastung

## Aufbau

| Datei | Zweck |
|---|---|
| `index.html` | gebaute App (nicht von Hand ändern; Quelle: `Dokumente/Claude/10_outputs/social-media-planer/_quellen/`) |
| `server.js` | Server ohne Abhängigkeiten: Passwortschutz, Team-Stand, Abgleich pro Datensatz, Datei-Upload in Stücken, Video-Streaming |
| `DEPLOY-ANLEITUNG.md` | Einrichtung auf Railway |

Lokal testen: `APP_PASSWORD=test node server.js` → http://localhost:3000 (Benutzer `team`). Daten landen in `./data/` (nicht im Repo).

Ohne Server (Datei direkt geöffnet) arbeitet die App im Offline-Modus: Daten im Browser, Dateien in IndexedDB.
