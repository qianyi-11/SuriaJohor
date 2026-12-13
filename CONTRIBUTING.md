# Working on SuriaJohor as a team

`main` is the version we demo and deploy. Nobody pushes to it directly: every change goes through a pull
request, passes the automatic checks, and is reviewed before it is merged.

## 1. Start from the latest main

```powershell
git switch main
git pull
git switch -c feature/short-name
```

Branch names say what kind of change it is:

| Prefix | For | Example |
|---|---|---|
| `feature/` | Something new users can do | `feature/group-quotes` |
| `fix/` | A bug | `fix/map-search-empty-result` |
| `docs/` | README, guides, pitch material | `docs/demo-script` |
| `chore/` | Setup, tools, dependencies | `chore/team-workflow` |

Keep one branch for one topic. A small pull request gets reviewed faster than a big one.

## 2. Commit in small steps

Each commit message starts with its kind, then says what changed in plain words:

```
feat: neighbours card on the roof map
fix(map): hide storage tanks from the roof totals
docs: 3-minute demo script
chore: run tests on every pull request
```

Kinds: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`. An optional area goes in brackets: `(map)`, `(design)`,
`(report)`, `(backend)`.

Never commit `.env` files, API keys, passwords or database files (`backend/*.db`). `.gitignore` already
leaves them out; check `git status` before every commit.

## 3. Check your work before pushing

```powershell
cd backend
.venv\Scripts\python -m pytest
cd ..\frontend
npm run lint
npx tsc --noEmit
npm test
```

Tests use a temporary database. Never test against the real `backend/suriajohor.db`.

## 4. Push and open a pull request

```powershell
git push -u origin feature/short-name
gh pr create --fill
```

Fill in the template: what changed, why, how you tested it, and screenshots for anything people can see.
GitHub then runs the checks (backend tests, frontend lint, types, tests and build).

## 5. Review and merge

- At least one other person reads the change and approves it, or asks for changes in comments.
- The author answers every comment, by a change or a reply.
- When the checks are green and it is approved, merge with **Squash and merge**, then delete the branch.

## 6. After a merge

Everyone updates their copy before starting new work:

```powershell
git switch main
git pull
```
