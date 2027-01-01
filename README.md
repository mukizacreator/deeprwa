# DeepRWA — AI guide to Rwanda and personal gift experiences

DeepRWA is a vanilla JavaScript/HTML/CSS app with a Node.js/Express backend. The New Year gift experience stays at the existing `/gift-from-Mukiza/` URL. The private shared Admin Workspace is available at `/admin/` on the same origin.

## Project layout

```text
public/
  index.html                   DeepRWA app
  main.js
  style.css
  admin/                       Admin UI, announcements and revision notice clients
  gift-from-Mukiza/            Gift experience and recipient photos
server.js                      API, auth and admin authorization
supabase/migrations/           Database setup for admin, gifts, events and announcements
```

## Admin Workspace setup (one-time)

1. Deploy the repository to the existing Altare app. Keep its current domain and `/gift-from-Mukiza/` path.
2. In the existing Supabase project, open **SQL Editor** and run `supabase/migrations/202701010001_admin_workspace.sql` once.
3. Sign into DeepRWA with the account that should own the workspace. In Supabase SQL Editor, run the bootstrap query at the bottom of that migration after replacing `YOUR_LOGIN_EMAIL` with that account email. It grants only that existing user the `owner` role.
4. Sign in to DeepRWA and open **Account → Admin workspace**, or visit `/admin/`. The page uses the existing signed DeepRWA session. Every private operation is checked against `admin_members` on the server; changing browser data cannot grant admin access.
5. In Gift Studio, edit a built-in person to create a saved override, add a new person, upload a JPG/PNG/WebP photo, preview the existing live gift, then publish. The app stores the published recipient settings in Supabase. The gift URL and all existing GitHub paths stay unchanged.

Built-in recipient content is included as a baseline. It remains unchanged until an admin deliberately edits and publishes that recipient. Saved drafts do not affect visitors. The history action can restore a previous version as a draft. The built-in 3D model, animation and sound presets can be selected in Gift Studio; a completely new animation/model implementation still requires a code deployment.

Gift photos uploaded through the studio are stored in the public Supabase `gift-photos` bucket. As with the photos already hosted in the public GitHub repository, a public image URL can be saved or screenshotted by a visitor. Upload only images you intend to display publicly.

## Announcements and GitHub releases

Announcements are stored in Supabase and can be targeted at DeepRWA, the gift experience, or both. They show as dismissible notices in the relevant public pages.

To enable the optional **Publish GitHub release** action, add these secrets in the existing Altare service environment (never in a public file):

```text
GITHUB_REPOSITORY=mukizacreator/deeprwa
GITHUB_TOKEN=<fine-grained token with Contents: Read and write on this repository>
```

The token is only used by the protected Express endpoint after it verifies the signed session and admin role. A GitHub Release is separate from changing app source; source changes still deploy through the repository’s configured deployment flow. The admin can copy a release-note draft without enabling a GitHub token.

## Published gift updates

On publish, the server increments `gift_state.revision`. Gift pages read current published JSON with `Cache-Control: no-store` and check for a newer revision. When they detect one, they display a refresh notice; clicking it reloads the page and loads the new settings. Existing GitHub HTML, CSS, and photo changes still need the normal Altare deployment so the static files update.

## Local run

```bash
npm install
npm start
```

Use the same required environment variables already configured for DeepRWA, including `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_KEY`. Never put `SUPABASE_SERVICE_KEY` or `GITHUB_TOKEN` in `public/` or commit them. The server needs Node.js 22 or newer as declared in `package.json`.

## Free-tier limits

This adds no separate hosted service and no payment integration. Supabase Free and Altare’s free service can run it without a card while within their published quotas. They are not unlimited: database, storage, traffic, and hosting limits still apply, and this project cannot guarantee perpetual operation at any usage level. The Supabase photo bucket shares the free storage allowance.

## Security and data

- Admin permissions are checked on every protected API request against `admin_members`.
- Supabase service credentials stay on the server; browser requests do not receive the service key.
- Gift event telemetry records a recipient key, event type, and time only; it does not record visitor-entered names, gift messages, or photos.
- Database tables in this migration have RLS enabled and direct browser table privileges revoked. The Express server handles authorized admin operations.
- Admin actions are written to `admin_audit_log`; saved gift versions are recorded in `gift_revisions`.

## Existing infrastructure

The app continues to use the existing DeepRWA backend and Supabase project. Altare is the current hosting provider; there is no Render setup in this repository.
