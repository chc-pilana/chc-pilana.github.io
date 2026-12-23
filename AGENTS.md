# Working on CHC Pilana Staff Attendance

## Run and verify the app

Use Node.js 22. Run `npm install`, then `npm run dev` for the hosted configuration or `npm run dev:demo` for a local sample workspace. Run `npm run build` to verify the production build. For a frontend deployment, configure the variables from `.env.example` and serve the `dist/` output over HTTPS so mobile browsers can use the camera.

This project uses the hosted Supabase service. Use the hosted CLI commands below. Do not start Docker Desktop, Docker services, or a local Supabase stack for this project.

## Hosted database and functions

The hosted project for this checkout is `eyqsdvuotfrszmpijxsp` at `https://eyqsdvuotfrszmpijxsp.supabase.co`. `npx supabase link` records the project reference in the local `supabase/.temp/project-ref` file. Check that the reference matches before running hosted commands. For local interface development with sample data, use `npm run dev:demo`.

The browser reads the hosted URL and publishable key from `.env.local`. Use `.env.example` for new checkouts. Keep management tokens, service API keys, and employee passwords out of tracked files.

Run `npm run supabase:link` to link a checkout using a PAT. The script accepts an existing `SUPABASE_ACCESS_TOKEN` or prompts for one without echoing or persisting it. For later operations, pass `SUPABASE_ACCESS_TOKEN` in the command environment.

```powershell
npx supabase db push --linked --dry-run
npx supabase db push --linked
npx supabase functions deploy create-employee --project-ref eyqsdvuotfrszmpijxsp --use-api
```

Review the linked project and dry-run output before applying a migration. Production sign-ups should remain disabled. The `employees` table uses a database-generated employee number and links each employee to an Auth account. `attendance_admins` grants administrator access by employee number. The Edge Function checks that table before creating a login. An Auth metadata trigger links the login to its existing employee row.

Store employee names and designations in English. The Hindi view derives names locally with the pronunciation rules in `src/hindi-text.js`, which also translates common designations. Use the bilingual employee form preview to check new names. Keep localization out of employee records.

## Staff accounts

The initial register grants administrator access to employee 1, Dr. Sudhir Sharma. `npm run staff:provision` creates logins for the initial 18 employee records, skipping accounts that already exist. It uses a scoped management token or server-side secret key and keeps the generated starter passwords in a Git-ignored, Windows-encrypted archive readable by the original Windows account. Use `npm run staff:password -- 1` in an interactive terminal to view one employee's initial password. Share it privately and have the employee change it from **Your account**.

The staff directory assigns new employee numbers automatically and generates a password when setting up a login. For manual recovery, `npm run staff:activate -- --id 1` creates a login for a roster entry using a locally entered initial password and a server-side secret key. Browser sessions are persisted and refreshed through Supabase Auth. The language preference uses a cookie.

Keep photos in the private bucket. A fresh camera capture is required for each shift action in the portal. Verify that a staff member can only read their own shifts and photos, and that administrator access uses the membership table. Use synthetic data for development checks. Preserve server timestamps, retry-safe attendance writes, overnight shift handling, and IST report boundaries.

## Codex project setup

Copy `.codex/config.example.toml` to `.codex/config.toml` in a fresh checkout and open a new Codex session in the trusted project. Keep the template free of credentials. Use `npm run supabase:link` to enter a PAT through the hidden prompt.

The config also defines a project-scoped read-only Supabase MCP connection. Run `codex mcp login supabase` to authorize that connection. Apply database changes through migrations.
