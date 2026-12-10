# Cloud storage setup (Vercel Blob + git sync)

How it works:

- `index.html` saves to IndexedDB as before. When the page is served from a URL
  (not `file://`), every save is also sent to `POST /api/data` after 3 seconds.
- On load, the app calls `GET /api/data`. If the cloud copy is newer than the
  local copy, the app uses the cloud copy.
- `api/data.js` stores the latest JSON in Vercel Blob (`latest/`) and keeps one
  permanent snapshot per hour (`snapshots/YYYY-MM-DDTHH.json`).
- `.github/workflows/sync-data.yml` downloads the latest JSON every 6 hours and
  commits it to `data/latest.json`, so git also holds the full history.

## 1. Deploy to Vercel

1. Import this GitHub repo in Vercel (framework preset: Other, no build command).
2. Project > Storage > Create Database > Blob. Connect it to the project. This
   adds the `BLOB_READ_WRITE_TOKEN` env var.
3. Project > Settings > Environment Variables: add `SYNC_KEY` with a long random
   value. Redeploy.

## 2. Seed the cloud with the existing data (one time)

```powershell
$key = "<your SYNC_KEY>"
Invoke-RestMethod -Method Post -Uri "https://<your-app>.vercel.app/api/data" -Headers @{ "x-sync-key" = $key } -ContentType "application/json" -InFile "data/latest.json"
```

## 3. Enable git sync

GitHub repo > Settings > Secrets and variables > Actions. Add:

- `APP_URL` = `https://<your-app>.vercel.app` (no trailing slash)
- `SYNC_KEY` = same value as in Vercel

Run it now from Actions > "Sync data from Vercel to git" > Run workflow.

## 4. Use the app

Open the Vercel URL. The first time, the app asks for the sync key. It stores
the key in the browser. A wrong key is cleared, and the app asks again on reload.
