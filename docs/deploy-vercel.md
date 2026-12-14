# Putting SuriaJohor online (Vercel + Supabase, free plans)

Two Vercel projects come from the same GitHub repo: one for the website, one for the backend.
Supabase holds the database. See `supabase-setup.md` for creating Supabase and copying the data.

## Order
1. Merge this PR into `main` (Vercel builds from `main`).
2. Copy the data to Supabase (`supabase-setup.md`, step 2). Do this **before** the backend goes online.
3. Deploy the **backend** project and copy its address.
4. Deploy the **website** project using that address.
5. Go back to the backend and set `CORS_ORIGINS` to the website's address, then redeploy the backend.

## Backend project
**Add New → Project → the SuriaJohor repo.**
- **Root Directory:** `backend`. Vercel detects FastAPI from `requirements.txt` and starts `app/main.py`.
- **Python:** 3.12, set by `backend/.python-version`.
- **Region:** Tokyo (`hnd1`), set by `backend/vercel.json`. It matches the Supabase project
  (`ap-northeast-1`, Tokyo), so each database question doesn't cross the Pacific. If you ever move
  Supabase, change this to match (Singapore is `sin1`).
- **Environment Variables:**

| Name | Value |
|---|---|
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | the Supabase **Session pooler** URI, with your password |
| `JWT_SECRET` | a long random value (see below) |
| `DEMO_LOGIN` | optional. Leave it out to keep the one-click "View as" switch on. Set to `false` to turn it off (for example after the competition). |
| `ANTHROPIC_API_KEY` | your Claude key |
| `CORS_ORIGINS` | the website's address, e.g. `https://suriajohor.vercel.app` (no `/` at the end) |

To make a `JWT_SECRET`, run this in PowerShell and paste what it prints:
```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

Check it works: open `https://<backend address>/health`. It should show `"database": "postgres"`.

## Website project
**Add New → Project → the same repo** again.
- **Root Directory:** `frontend`. Vercel detects Next.js.
- **Environment Variables:** `NEXT_PUBLIC_API_URL` = the backend's address (no `/` at the end).
- This value is built into the website. After changing it, **Redeploy**.

## Limits to know
- **Uploads:** Vercel refuses requests above 4.5 MB. The website shrinks bill photos to about
  2000 px before sending, and the backend accepts up to 4 MB. A PDF above 4 MB is refused with a clear message.
- **Disk:** Vercel's disk is read-only. The solar-data cache is kept in memory there instead.
- **Supabase pauses** after 7 days unused. Open the site the day before the pitch, and before sending the link.
- **Test the link in an incognito window** before you submit it.
