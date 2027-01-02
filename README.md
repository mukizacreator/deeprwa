# DeepRWA - Your AI Guide to Rwanda <img src="./rwanda-flag.svg" width="30" height="20" alt="Rwanda flag">

[![Live](https://img.shields.io/badge/live-deeprwa.kozow.com-blue)](https://deeprwa.kozow.com)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

**DeepRWA** is a free, multilingual AI assistant specialised in everything about Rwanda - history, culture, tourism, geography, notable people, education, agriculture, business, and daily life.

👉 **Try it live: [https://deeprwa.kozow.com](https://deeprwa.kozow.com)**

---

## What DeepRWA does

- **Rwanda-only focus** - answers questions about Rwanda and politely declines off-topic ones.
- **Multilingual** - replies in the exact language the user writes in.
- **File understanding** - reads images, PDFs, and text files related to Rwanda.
- **Persistent chat history** - syncs across devices.
- **Message versioning** - editing a message preserves previous versions.
- **Public sharing** - share any chat or single message via a read-only link.
- **Security** - email-verified signup, optional 2FA, per-device session management.
- **Universal responsiveness** - works on phones, tablets, foldables, touch laptops, desktops.

---

## Tech stack

- **Frontend** - vanilla JavaScript, HTML, CSS. No framework, no build step.
- **Backend** - Node.js + Express, streaming over SSE.
- **Database, Auth, Storage** - Supabase.
- **Email** - Gmail SMTP with Nodemailer.
- **AI providers** - Groq -> Gemini -> Cloudflare -> OpenRouter -> NVIDIA -> Pollinations.
- **Hosting** - Altare.
- **Analytics** - Cloudflare Web Analytics.

---

## Project structure

```
deeprwa/
├── public/
│   ├── admin/
│   ├── gift-from-Mukiza/
│   ├── index.html
│   ├── main.js
│   ├── share.html
│   └── style.css
├── supabase/
│   └── migrations/
├── av.png
├── rwanda-flag.svg
├── server.js
├── package.json
├── LICENSE
└── README.md
```

---

## Running locally

```bash
git clone https://github.com/mukizacreator/deeprwa.git
cd deeprwa
npm install
npm start
```

Open http://localhost:5000.

Requires Node.js 22+ and a Supabase project with tables: `profiles`, `conversations`, `messages`, `sessions`, `guest_shares`.

---

## Environment variables

```env
PORT=5000
JWT_SECRET=change-me
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_KEY=
EMAIL_FROM=noreply.deeprwa@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=noreply.deeprwa@gmail.com
SMTP_PASS=
GROQ_API_KEY=
GEMINI_API_KEY=
OPENROUTER_API_KEY=
NVIDIA_API_KEY=
CF_ACCOUNT_ID=
CF_API_TOKEN=
# Optional: enables GitHub Release publishing from Admin Workspace
GITHUB_REPOSITORY=mukizacreator/deeprwa
GITHUB_TOKEN=
```

`SMTP_PASS` must be a Google-generated app password. Keep it in Altare's private environment settings and do not commit it to GitHub.

Image creation continues to use the existing Cloudflare Workers AI endpoint (`@cf/black-forest-labs/flux-1-schnell`) and Supabase Storage. Cloudflare currently documents 10,000 Neurons per day at no charge on Workers Free; usage above that allocation is billable on Workers Paid. Keep the Cloudflare account on Workers Free to avoid paid overage. The app does not enforce Cloudflare account plan or daily usage, so do not enable paid billing for this integration if the no-cost requirement is strict.

---

## Deployment

- **Altare** - connect this GitHub repository as an app and use `npm install` / `npm start`. Keep the current domain and app paths unchanged.
- **Supabase** - create the existing app tables and enable RLS. Run `supabase/migrations/202701010001_admin_workspace.sql` once to add the Admin Workspace tables and gift photo bucket.
- **Keep-alive** - UptimeRobot pings `/health` every 5 min. cron-job.org pings Supabase twice a week.

---

## Admin Workspace

Open `/admin/` on the DeepRWA site after signing in with your existing DeepRWA account. The workspace includes Gift Studio, activity totals, admin change history, and announcements for DeepRWA and the gift experience.

To grant the first owner, run the admin migration above in Supabase SQL Editor. Then run this query in a new SQL Editor query, replacing the email with the email on your DeepRWA account:

```sql
insert into public.admin_members (user_id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('YOUR_DEEPRWA_LOGIN_EMAIL')
on conflict (user_id) do update set role = 'owner';
```

Gift edits are saved as drafts until published. Publishing updates the gift settings in Supabase and makes gift pages show a refresh notice. The gift URL remains `/gift-from-Mukiza/`. Existing model, animation and music presets are available in Gift Studio. New code-based models still need a GitHub deployment.

Photos uploaded from Gift Studio and announcement forms use the existing public Supabase Storage bucket. Upload only photos you intend to display publicly. After applying the Admin Workspace migration, run each later SQL file in `supabase/migrations/` in filename order in the same Supabase project used by Altare. This includes `202701020001_gift_visit_tracking.sql` for Gift Activity and `202701030001_announcement_profile_photo.sql` plus `202701030002_gift_draft_archive_history.sql` for announcement photos and gift draft history.

To publish GitHub Releases from the workspace, set `GITHUB_REPOSITORY=mukizacreator/deeprwa` and `GITHUB_TOKEN` as private environment variables on the Altare app. The token must be a fine-grained token limited to this repository with **Contents: read and write** permission; the server creates a GitHub Release from an existing tag (or a new tag GitHub creates from the release form). In Admin, enter the tag, release title, and notes. Never commit the token or put it in a public file. This is optional; app announcements do not need a GitHub token. The UI reports unavailable when either variable is missing, but only a live publish can confirm GitHub accepts the token.

---

## Security

- Admin access is checked on the server against the Supabase `admin_members` table.
- Supabase service credentials stay on the server; browser requests do not receive the service key.
- Gift event records store the recipient key, event type and time, not visitor-entered names or message text.
- Admin changes and gift versions are recorded in `admin_audit_log` and `gift_revisions`.
- Passwords handled by Supabase Auth.
- Email-verified signup and login codes.
- Optional TOTP 2FA.
- Per-device session revocation.
- JWT-protected API routes.
- Rate limiting on all `/api/*`.

---

## Roadmap

- Image generation
- Web search for time-sensitive questions
- Voice input / output
- PWA install (already works)
- Public API

---

## About

DeepRWA is built and maintained by **[Emmanuel Mukiza](https://github.com/mukizacreator)** under **The Star🌟**, a software studio founded on **August 8, 2023**.

---

## License

MIT - see [LICENSE](./LICENSE).

---

⭐ If you find DeepRWA useful, please star this repository.

The free hosting and database plans have usage quotas. This project does not enable paid billing, but free plans are not unlimited.
