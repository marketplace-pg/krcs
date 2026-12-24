# Deployment guide

The public website is static HTML/CSS/JavaScript. The KRCS administration portal requires the Node.js backend in `administration/server/server.mjs` to authenticate administrators, save page files, accept image uploads and optionally commit changes to GitHub.

A static-only host such as GitHub Pages cannot execute the backend. Deploy the Node backend to a Node-capable HTTPS host with persistent private storage. Keep this source in the same GitHub repository `marketplace-pg/krcs`; configure the backend with a fine-grained GitHub token limited to that repository. Point the website domain and `/admin/` route to the deployed services using the hosting provider's supported routing configuration. No Cloudflare is required or configured.

See `documentation/INSTALLATION-AND-SECURITY.md` for full setup and platform packaging requirements.


## Separate administration pages

The administration interface is split into three distinct pages: `/admin/setup.html` (first-time setup), `/admin/login.html` (administrator sign-in), and `/admin/dashboard.html` (authenticated dashboard). The `/admin/` landing page checks initialization status and redirects to setup or sign-in. Short routes `/admin/setup`, `/admin/login`, and `/admin/dashboard` are also supported by the Node server.
