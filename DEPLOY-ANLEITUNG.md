# Content-Planer veröffentlichen (Railway)

Der Planer läuft passwortgeschützt unter einer Railway-URL (`https://…up.railway.app`). Alle im Team sehen und bearbeiten denselben Stand; hochgeladene Rohbilder, Rohvideos und fertigen Produkte liegen im Railway-Volume und sind in der **Mediathek** für alle abrufbar.

## Railway einrichten (einmalig)

1. Auf GitHub ein **privates** Repo `Content-Planer` anlegen (ohne README), dann im Repo-Ordner:
   `git remote add origin https://github.com/HarryUnicorn/Content-Planer.git` und `git push -u origin main`.
2. https://railway.com → **New Project** → **Deploy from GitHub repo** → `Content-Planer`.
   Sieht Railway das Repo nicht: **Configure GitHub App** → Zugriff auf das Repo erlauben.
3. **Volume anlegen (Pflicht, sonst gehen Stand und alle Dateien bei jedem Deploy verloren):**
   Rechtsklick auf den Service (oder `Strg+K`) → **Volume** → Mount Path `/data`.
   Größe passend zum Video-Volumen wählen; Videos brauchen schnell mehrere GB. Belegter und freier Platz stehen im Planer oben in der Mediathek.
4. Service → **Variables**:
   - `APP_PASSWORD` = Team-Passwort (lang, zufällig)
   - `APP_USERNAME` = `team` (optional)
   - `DATA_DIR` = `/data`
5. **Settings** → **Networking** → **Generate Domain**.
6. Testen: URL öffnen, Benutzer `team` + Passwort eingeben, Namen wählen. Oben rechts steht „Team-Stand · gespeichert …“.

URL, Benutzer und Passwort intern teilen (Passwortmanager / Team-Chat), nicht per Mail an Externe.

## Erster Start

Beim allerersten Öffnen übernimmt der Server die Startdaten der Seite (Content-Roadmap, YouTube-Pläne, Staffel 01, Regelwerk). Lokal im Browser gepflegte Daten der Offline-Version werden **nicht** übernommen: vorher dort in „Einstellungen“ → **Export JSON** sichern und online über **Import JSON** einspielen (wirkt für das ganze Team).

## Speicherung und Sicherung

- Team-Stand: `/data/stand.json`, stündliche Sicherungen unter `/data/verlauf/` (die letzten 200).
- Dateien: `/data/dateien/` (Name = Datei-ID, Name/Typ/Zuordnung stehen im Team-Stand).
- Gleichzeitiges Arbeiten: Änderungen werden **pro Datensatz** übertragen (eine Aufgabe, ein Inhalt, eine Idee …). Zwei Personen überschreiben sich nur, wenn sie zeitgleich denselben Datensatz ändern; dann gilt die letzte Änderung. Änderungen anderer erscheinen nach wenigen Sekunden.
- Uploads laufen in 8-MB-Stücken und setzen bei Verbindungsabbruch fort; das Fenster während des Uploads offen lassen.
- Dateien sind nur so sicher wie das Volume. Für fertige Produkte, die dauerhaft archiviert werden müssen, zusätzlich eine Kopie auf SharePoint/OneDrive ablegen oder Volume-Backups in Railway prüfen.

## Updates der Oberfläche

1. Änderungen in `Dokumente/Claude/10_outputs/social-media-planer/_quellen/app.html` (bzw. `regelwerk.json`, `build.py`).
2. `py _quellen/build.py` im Ordner `social-media-planer` → schreibt `index.html` dort **und** hier ins Repo.
3. Im Repo: `git add -A && git commit -m "…" && git push` → Railway deployt automatisch. Stand und Dateien im Volume bleiben erhalten.

Neue Startdaten (z. B. neue Roadmap) ändern den Team-Stand **nicht** automatisch; die Seite bietet dann „Übernehmen“ an, das den Stand für alle ersetzt.
