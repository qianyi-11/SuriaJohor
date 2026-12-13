# Moving the database to Supabase (free plan)

The backend keeps working the same way. Only the place the data is saved changes:
from the file `backend/suriajohor.db` to a Postgres database on Supabase.

## 1. Create the project (you)

1. Sign up at supabase.com. **Do not add a card.** With no card on the Free plan, Supabase
   can't charge you. If a limit is reached, the project gets restricted, not billed.
2. **New project.** Region: **Southeast Asia (Singapore)**, closest to Johor.
   Set a database password and save it in your password manager.
3. Click **Connect** at the top, then choose **Session pooler**. Copy the URI. It looks like
   `postgresql://postgres.<project>:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`.
   Use the pooler URI, not "Direct connection". The direct one often fails on home internet.
4. Copy `backend/.env.example` to `backend/.env`. Put the URI, with your password filled in, on the
   `DATABASE_URL=` line. `.env` is never committed. Don't paste the password in chat.

## 2. Copy the data across (from `backend/`)

```
.venv\Scripts\python.exe -m scripts.copy_to_supabase
.venv\Scripts\python.exe -m scripts.db_usage
```

- `suriajohor.db` is opened read-only and stays as the backup.
- The copy stops without writing anything if Supabase already has data, so running it twice is safe.
- Then restart the backend. Its `/health` page shows `"database": "postgres"`.

**Careful:** `python -m scripts.seed --reset` deletes every table in whatever `DATABASE_URL` points
at. Once `.env` points at Supabase, that means the Supabase data.

## 3. Staying inside the free plan

| Free plan limit | What SuriaJohor uses | What to do |
|---|---|---|
| 500 MB database | about 1 MB today (37 reports, 618 roofs) | Run `scripts.db_usage` now and then. The server log warns at 80%. |
| 5 GB data out per month | a few KB per report, ~100 KB per park map | Thousands of page views a month is fine. Check **Usage** in the dashboard. |
| Pauses after 7 days unused | demo only | Open the app the day before the pitch. If paused, click **Restore** in the dashboard. |
| 2 projects | 1 | Don't create a second one for testing. |

- The backend opens at most 5 connections, which stays under the free plan's limit.
- Only the database is used. Bill photos are never stored, and Supabase Storage and Auth are not used.

To go back to the local file at any time, change `DATABASE_URL` back to `sqlite:///./suriajohor.db`.
