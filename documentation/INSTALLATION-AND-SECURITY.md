# KRCS installation, administration and security guide

## 1. Backend setup

1. Deploy this repository to a server that supports Node.js 20+ and persistent private storage.
2. Configure HTTPS at the hosting platform or trusted reverse proxy.
3. Configure `KRCS_SETUP_KEY` as a long, random, one-time setup secret.
4. Configure `GITHUB_OWNER=marketplace-pg`, `GITHUB_REPO=krcs`, `GITHUB_BRANCH` to the actual default branch, and a fine-grained `GITHUB_TOKEN` with Contents read/write permission limited to this repository.
5. Start the backend with `node administration/server/server.mjs`.
6. Open `/admin/`, complete initial setup, and securely store the two generated administrator credentials. The password display is one-time.
7. Remove `KRCS_SETUP_KEY` from the runtime environment after initialization.
8. Verify that the backend private-data directory is excluded from public static hosting and Git.

Do not deploy the Node server as an unauthenticated public write endpoint. Use HTTPS, host firewalling, backups and platform secrets.

## 2. Website administration

Sign in at `/admin/`. Choose a page, enable visual editing, select a text element to edit its text, select an element to change its text colour, or select an image to replace it with an uploaded file. Save draft writes the page file on the backend server. Save & publish additionally commits the edited page to the configured GitHub repository. GitHub publishing requires a backend-only token.

New pages can be created and pages can be deleted from the visual editor. The homepage cannot be deleted. The current editor is a practical first version; it does not yet provide full drag-and-drop block layout, arbitrary image deletion, page-specific background controls for every CSS state, rollback UI, or approval workflows.

## 3. Administrator governance

For a verified, authorized local reinitialization:

1. Stop the Node.js server.
2. Run `node administration/reset-administrators.mjs --confirm=RESET_ADMINISTRATORS`.
3. Confirm the generated backup path in `administration/private-data/backups/`.
4. Start the server and open `/admin/setup.html`.
5. Use the setup key written to `.env`, enter one username/password for the owner and one for the administrator, and submit.
6. Save both credentials through the secure one-time setup result.
7. Remove `KRCS_SETUP_KEY` from `.env` and restart the server.

The reset command does not reset website pages, assets, configuration or private audit records outside administrator records. It invalidates existing accounts through the administrator-data replacement and writes a timestamped backup with restrictive file permissions.

The first-time setup generates exactly two active administrator accounts. The first is the owner. The owner can replace the second account; the system removes the replaced account and generates one replacement, leaving two active accounts. The generated replacement password is displayed once. Deliver it to the replacement person through a separate secure channel and require immediate password rotation as a production enhancement.

This implementation is a controlled two-account replacement mechanism, not a full ownership transfer acceptance protocol. Before production use for sensitive operations, implement explicit new-owner acceptance, mandatory password change, MFA, session revocation across all devices, and dual approval for ownership changes.

## 4. App installation and packaging

The `/admin/` page is installable as a supported browser-based PWA where the browser and hosting environment permit it. The repository also contains Capacitor configuration for Android/iOS and Electron source/configuration for Windows/macOS.

Native package build requirements:

- Android APK/AAB: Node dependencies, Android Studio, Android SDK and signing key.
- iOS: macOS, Xcode, Apple Developer account, signing and provisioning; distribute using TestFlight/App Store or an approved managed distribution route.
- Windows EXE/MSIX: Electron dependencies and Windows build/signing environment.
- macOS DMG: Electron dependencies, macOS build environment, Apple Developer signing and notarization for normal external distribution.

Set `KRCS_ADMIN_URL` to the deployed HTTPS administration URL before building wrappers. No native package binary is included because those packages must be generated and signed in platform-specific environments.

## 5. Launch checklist

- Confirm the official public domain and update canonical URLs, sitemap and deployment settings.
- Confirm the website content, legal policies, business details, and all service/permit claims.
- Confirm the GitHub default branch and token permissions.
- Verify backups and restore procedures.
- Verify the admin portal is HTTPS-only.
- Test login throttling, account replacement, text editing, image upload, saving and GitHub commits.
- Add MFA and a full ownership acceptance workflow before treating the admin system as a high-assurance production service.
