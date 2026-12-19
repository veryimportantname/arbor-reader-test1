# Arbor Reader

A small, independent text-to-speech reader prototype. It uses the browser's built-in Web Speech API; the available voices depend on the user's browser and operating system. It does not contain or reproduce a proprietary Arbor voice model.

## Files
- `index.html` — page structure
- `style.css` — visual styling
- `app.js` — playback and controls
- `manifest.webmanifest` — installable web app metadata
- `service-worker.js` — basic offline caching
- `assets/icon.svg` — app icon

## Publish with GitHub Pages
Upload the contents of this folder (not the folder itself and not a ZIP) into the root of a GitHub repository. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/(root)**, then save.

## Notes
- This is a static website; it requires no server or build step.
- Text is processed locally by the browser speech engine.
- Voice quality and availability vary by device and browser.
