# Häkeltagebuch

Persönliches Häkeltagebuch als Web-App (PWA). Läuft offline im Browser, speichert alles auf dem Gerät
und synchronisiert Einträge und Fotos über die eigene Dropbox (Ordner „Apps/<Name der Dropbox-App>“).

- `index.html`, `app.js`: die App
- `config.js`: App-Schlüssel der Dropbox-App (öffentlich, kein Geheimnis)
- `sw.js`: Offline-Unterstützung

In Dropbox: `tagebuch.json` (alle Einträge), `fotos/` (Bilder), `sicherungen/` (eine Kopie pro Tag).
