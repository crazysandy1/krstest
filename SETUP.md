# Database setup on Vercel (Neon Postgres)

## How it works

- The app keeps its data in a Postgres database. Vercel connects the database
  to the project through environment variables.
- `POST /api/login` checks the username and password against the users stored
  in the database. It returns a session token (valid 12 hours) and the latest data.
- `GET /api/data` and `POST /api/data` read and save the full data document.
  Both need the session token.
- In the browser, the app still keeps a local copy in IndexedDB. Every change is
  sent to the database about 1 second later.
- Live sync between devices: every 15 seconds, and when you switch back to the
  tab, the app loads changes that other users saved and refreshes the screen.
- Two people editing at the same time: the server keeps a version number. If
  someone else saved first, the app merges by record: your added, edited or
  deleted records are kept, and other records take the other person's version.
  If both people edit the same record, the later save wins for that record.
- The status next to your user name shows: saved, saving, unsaved, not saved
  (retries every 10 seconds) or offline (session expired: sign in again).
- Tables (created automatically on first use):
  - `app_state`: one row with the latest data and its version number.
  - `app_snapshots`: one permanent copy per hour, for history.

## 1. Deploy to Vercel

1. Import the GitHub repo in Vercel. Framework preset: **Other**. No build command.
2. Open the project, go to **Storage**, click **Create Database**, choose **Neon**
   (Postgres), and connect it to the project. This adds `DATABASE_URL`.

## 2. Add environment variables

Project > Settings > Environment Variables:

| Name                 | Value                                                       |
|----------------------|-------------------------------------------------------------|
| `AUTH_SECRET`        | Long random string (32+ characters). Signs session tokens.  |
| `BOOTSTRAP_USER`     | Admin username for the first sign-in, e.g. `ADMIN`.         |
| `BOOTSTRAP_PASSWORD` | Strong password for that first sign-in.                     |

Generate a random secret in PowerShell:

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

Redeploy after you add the variables.

## 3. Load your data (one time)

1. Open the Vercel URL.
2. Sign in with `BOOTSTRAP_USER` / `BOOTSTRAP_PASSWORD`. These only work while
   the database is empty.
3. Open **Backup**, click **Restore**, and choose your backup JSON file.
4. The app saves the restored data to the database. The log shows
   "Saved to database".

After this, sign in with the users from your backup. The bootstrap login stops
working because the database now has users.

## Local development

```powershell
npm install
npx vercel link
npx vercel env pull .env.local
npx vercel dev
```

## Sessions

- Sign-in is remembered on the device (all tabs, survives reloads and closing
  the browser). `GET /api/session` resumes it and renews the token.
- The session ends after 20 minutes without activity in any tab. A warning
  shows 2 minutes before. On a sleeping phone or background tab, the app checks
  the time when you come back and signs out if 20 minutes have passed.
- Signing out in one tab signs out every tab on that device.
- A user deleted from the Users list cannot resume a remembered session.
- **⟳ Sync** in the header saves pending changes and loads the latest data from
  the database immediately (automatic sync still runs every 15 seconds).
