# 🏥 Barangay Alawihao - NutriGrid: A BNS MMADS System (Vite Version)

**⚡ This version uses Vite - Same as your KaBudget project!**

## 🚀 Quick Start (Like KaBudget)

```bash
npm install
npm run dev
```

That's it! Opens at `http://localhost:3000`

---

## 📋 Features

✅ Same features as the other version
✅ Uses Vite (like KaBudget) - **Much Faster!**
✅ Same commands: `npm run dev` and `npm run build`
✅ All 6 tables included
✅ Professional UI with Tailwind CSS

---

## 🆚 Comparison

### This Project (Vite)
```bash
npm install
npm run dev      # Start development
npm run build    # Build for production
npm run preview  # Preview production build
```
**Speed:** ⚡⚡⚡ Very Fast!

### Other Version (Create React App)
```bash
npm install
npm start        # Start development
npm run build    # Build for production
```
**Speed:** ⚡⚡ Fast

---

## 💡 Why Vite?

1. **Faster startup** - Starts in 1-2 seconds vs 10-20 seconds
2. **Faster hot reload** - Changes appear instantly
3. **Modern** - Same as KaBudget and modern projects
4. **Smaller builds** - Production files are smaller
5. **Better developer experience**

---

## 📁 Project Structure

```
barangay-health-monitoring/
├── index.html              # HTML template (in root, not public/)
├── src/
│   ├── main.jsx           # Entry point (not index.js)
│   ├── App.jsx            # Main component
│   └── index.css          # Global styles
├── package.json
├── vite.config.js         # Vite configuration
├── tailwind.config.js
└── postcss.config.js
```

---

## 🎯 Usage

### Development
```bash
npm run dev
```
- Opens browser automatically
- Hot reload enabled
- Fast refresh on file changes

### Build for Production
```bash
npm run build
```
- Creates optimized build in `dist/` folder
- Ready to deploy

### Preview Production Build
```bash
npm run preview
```
- Test the production build locally

---

## 🗄️ Database Integration

Same as the other version:
- **PocketBase** - See POCKETBASE_SETUP.md
- **Supabase** - See SUPABASE_SETUP.md

---

## 🎨 Customization

Everything is the same - just edit `src/App.jsx`

---

## 🔧 Key Differences from Create React App Version

| Feature | Vite (This) | Create React App |
|---------|-------------|------------------|
| Start command | `npm run dev` | `npm start` |
| Entry file | `src/main.jsx` | `src/index.js` |
| HTML location | Root folder | `public/` folder |
| Build output | `dist/` | `build/` |
| Speed | ⚡⚡⚡ | ⚡⚡ |
| Bundle size | Smaller | Larger |

---

## ✅ Installation Steps

1. **Extract the ZIP file**
2. **Install Node.js** (if not already)
3. **Open folder in VS Code**
4. **Open Terminal** (Ctrl + `)
5. **Run:**
   ```bash
   npm install
   npm run dev
   ```
6. **Done!** Browser opens automatically

---

## 🆘 Troubleshooting

### Same as Create React App version, but:
- Use `npm run dev` instead of `npm start`
- Build folder is `dist/` instead of `build/`
- HTML is in root, not `public/`

---

## 🎉 Benefits of This Version

✅ **Familiar** - Same commands as KaBudget
✅ **Fast** - Vite is lightning fast
✅ **Modern** - Industry standard
✅ **Simple** - Same workflow you know

---

**Use this version if you want the same experience as KaBudget!**
# Report email setup

The monthly report email uses a server-side Nodemailer/Gmail SMTP endpoint. For local
development, put `GMAIL_USER` and a newly generated `GMAIL_APP_PASS` in `.env.local`;
the Vite development server exposes `/api/reports/email`. The SMTP password is never
sent to the browser. Do not commit `.env.local`.

The endpoint verifies the Supabase access token and requires an approved `admin`
profile. The authenticated admin's name is used as the sender display name and their
profile email is set as Reply-To; Gmail's authenticated mailbox remains the sender
address. The generated signed PDF is attached.

For production, run `npm run email-api` as a separate Node service with
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GMAIL_USER`, and `GMAIL_APP_PASS`
configured as server secrets. Set `REPORT_EMAIL_ALLOWED_ORIGINS` to the exact
frontend origin(s), and set `VITE_REPORT_EMAIL_API_URL` at frontend build time to
`https://<api-host>/api/reports/email`. Static hosting alone cannot run the SMTP API.

## BHW welcome email setup

Creating a BHW account sends its temporary password and NutriGrid sign-in/install link
through the `create-bhw-account` Supabase Edge Function using Mailjet.

1. In Mailjet, create an API key and verify the sender email address or domain you
   plan to send from.
2. In the Supabase Dashboard, open **Edge Functions → Secrets** and add:
   - `MAILJET_API_KEY` — the Mailjet API key
   - `MAILJET_SECRET_KEY` — the matching Mailjet secret key
   - `EMAIL_FROM_ADDRESS` — the verified sender email address
   - `NUTRIGRID_APP_URL` — optional HTTPS origin override; defaults to
     `https://nutrigridsystem.vercel.app`
3. From the repository root, deploy the function:
   `supabase functions deploy create-bhw-account --project-ref <PROJECT_REF>`
4. Create a test BHW account using an email address you can access and confirm the
   welcome message arrives.

BHW account email addresses must end in `@gmail.com`.

Keep both Mailjet keys in Supabase Edge Function secrets only; never put them in
frontend code or commit them to the repository. Account creation is rolled back if
the welcome email cannot be sent.

## Record edit activity logs

Run `supabase-record-activity-logs.sql` in the Supabase SQL Editor to enable the
Admin Activity Logs and BHW edit notifications. Re-run the script after updates
to apply schema additions such as the editor role. The app keeps unsynced edit-log
entries on the device and retries them when the BHW is online. Activity logs
include before-and-after values for changed fields and are readable only by approved
admins. Only edits made after this feature is deployed are recorded.

Admin record edits submitted offline are saved on the device and marked as drafts.
When the connection returns, they are highlighted as ready to reopen and save.
PWA sign-in can restore an existing Supabase session offline after that account's
approved profile has been cached on the device. Location is requested after sign-in
and once per account until the user signs out.

Health records show a per-record synchronization state: Pending Sync, Syncing,
Synced, or Sync Failed. A failed record remains saved locally for a later retry;
failure details are visible only on the device where the sync attempt failed.
Admin dashboards show the state available in Supabase or their local cache; a
BHW device's failed state is not remotely visible and changes to Synced after a
successful retry.

On installed PWAs with Background Sync support, offline health records can sync
while the app is closed and show a notification after Supabase accepts them.
Record uploads from the app and service worker are serialized to prevent a
foreground sync from racing with background sync.
This requires notification permission and a saved refreshable sign-in session.
If Background Sync is unavailable or the saved session is revoked, the record
must be synced when the PWA is next open and online, or after the user signs in
again. The browser and operating system control when background sync runs and
may delay or prevent it, so this behavior is best-effort rather than guaranteed.

The PWA saves each signed-in user's current dashboard, records category, or
profile view in session storage and restores it after a page refresh. Temporary
data-entry and password-reset screens are not restored.

The signed-in BHW PWA listens for Supabase Realtime changes to that user's
health records and updates the local record cache when an Admin Dashboard edit
arrives. If the PWA is offline or Realtime is unavailable, the next successful
record sync/pull refreshes the local copy.

## Sync log permissions

If Supabase reports `permission denied for table sync_log`, run
`supabase-fix-sync-log-permissions.sql` in the Supabase SQL Editor for the
project used by the app. It grants authenticated users permission to insert
only their own sync log entries. A sync-log write failure is queued for retry
and no longer reported as a failed health-record upload.

## Live Admin/PWA record updates

Run `supabase-records-realtime.sql` in the current Supabase project's SQL Editor
to enable live insert, edit, and delete notifications for health records and
activity logs. Re-run it after switching Supabase projects. The script adds the
tables to the Realtime publication and configures full old-row data so deletions
can be matched to the local record. Realtime changes are applied to the local
cache directly; a full record reload is only used as a fallback.
