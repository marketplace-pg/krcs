# KR CLEANING SERVICE NCD — Official Website & Administration Platform

This single repository folder contains the existing KRCS public website (50 authored HTML pages plus the HTML sitemap), the KRCS visual administration portal, backend source, branding assets, and native-app packaging configuration.

## Project layout

- Website pages and shared stylesheet/scripts: project root.
- Official logo and app icon exports: `assets/logo/` and `shared/branding/`.
- Administration frontend: `administration/public/`.
- Database-free Node backend: `administration/server/server.mjs`.
- Desktop wrapper source: `desktop/`.
- Mobile packaging configuration: `capacitor.config.ts`.
- Setup and deployment instructions: `documentation/`.

## Run locally

Requirements: Node.js 20 or newer.

```bash
cp .env.example .env
# Set a long random KRCS_SETUP_KEY in .env, then load the variables in your shell.
node administration/server/server.mjs
```

The server listens on `http://127.0.0.1:4173` by default. Open the public site at `/` and the administration portal at `/admin/`. The portal uses separate pages: `/admin/setup.html` for first-time setup, `/admin/login.html` for sign-in, and `/admin/dashboard.html` for the authenticated dashboard. For a quick static-only preview of the public website, `python -m http.server 8000` works, but the administration backend will not work under that static server.

On first launch, the dedicated setup page (`/admin/setup.html`) requires `KRCS_SETUP_KEY`. The sign-in page (`/admin/login.html`) and authenticated dashboard (`/admin/dashboard.html`) are separate pages. The backend generates exactly two initial administrator accounts and displays their credentials once. Save them securely. Administrator passwords are stored as salted scrypt hashes in `administration/private-data/admins.json`, created with restrictive file permissions. This private file must never be committed to Git or served publicly.

## GitHub publishing

Set these backend-only environment variables:

- `GITHUB_TOKEN` — fine-grained token with Contents: Read and write for the target repository only.
- `GITHUB_OWNER=marketplace-pg`
- `GITHUB_REPO=krcs`
- `GITHUB_BRANCH=main` (change if the default branch differs).

The GitHub token is never placed in frontend code. The administration server must run on trusted HTTPS hosting with persistent private storage. GitHub Pages alone cannot run this Node backend; use a Node-capable host for the backend and static hosting or a reverse proxy for the website as appropriate. No Cloudflare integration is included.

## Current scope and important deployment notes

The administration portal provides login, a visual text and colour editor, image upload/replacement, page creation/deletion, local saving, GitHub publishing, a two-account administrator replacement control, and activity records. The visual editor is intentionally not a source-code editor. The first implementation edits existing page content and inline styles; complex layout rearrangement and a full asset library/deletion workflow are not yet implemented.

Native Android, iOS, Windows and macOS packaging source/configuration is included, but platform installer binaries are not included in this ZIP. They must be built in their respective build environments. iOS requires Apple signing and an Apple distribution channel. Desktop packages require Electron dependencies and signing for production distribution. Capacitor mobile builds require Android Studio / Xcode and a deployed HTTPS administration URL.

The website currently retains its existing business content. Confirm all service claims, legal pages, email/phone details, and the final public domain before official launch. Replace `https://www.example.com` canonical URLs and sitemap references with the approved domain.

## Security

- Never commit `.env`, GitHub tokens, `administration/private-data/`, or generated admin credentials.
- Deploy behind HTTPS.
- Set `KRCS_SETUP_KEY` before first startup; remove it from the environment after setup.
- Back up private admin data securely.
- Restrict filesystem permissions and server access.
- Review logs and hosting backups for credential exposure.
- This starter implementation does not provide enterprise-grade multi-factor authentication or a formal two-person acceptance workflow for ownership transfer. Add those controls before high-risk production use.
