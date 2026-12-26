# Private finance dashboard setup

The portfolio is a Vite/React application. `/user-exp-sav` is handled as a private client-side route; it is deliberately not linked from the public portfolio. Deployments must serve `index.html` for that path. The login is only the first gate: the database tables enforce ownership with Supabase Row Level Security on every query.

## 1. Configure Supabase

1. Create a Supabase project and run [`migrations/202612260001_private_finance.sql`](./migrations/202612260001_private_finance.sql) in the SQL editor.
2. In Authentication, create the owner's user manually; do not enable public sign-ups. Add `username` to the user's metadata (for example `{"username":"davit"}`). The database trigger creates the matching private profile.
   If the Auth user was created **before** the migration/trigger was installed, create or update their profile once manually in SQL Editor:

   ```sql
   insert into public.profiles (id, username, email)
   select
     id,
     lower(coalesce(nullif(raw_user_meta_data ->> 'username', ''), split_part(email, '@', 1))),
     email
   from auth.users
   where email = 'owner@example.com'
   on conflict (id) do update
   set username = excluded.username,
       email = excluded.email;
   ```

   Replace the email and run this with the dashboard SQL Editor. The username must match what the login form uses and must be lowercase.

3. Keep the Supabase project URL and publishable/anon key in `.env.local` using `.env.example` as a template. These are public client configuration values; never put the service-role key in a `VITE_` variable or browser code.
4. Deploy the Edge Function and set its server-side secrets:

   ```sh
   supabase functions deploy username-login --no-verify-jwt
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```

   `SUPABASE_URL` and `SUPABASE_ANON_KEY` are provided to Supabase Edge Functions by default. Keep the service-role key only in Supabase Function secrets.
   `--no-verify-jwt` is intentional for this username-login flow: the function performs password verification itself and must accept the public login request. Do not use this setting for functions that should require an authenticated Supabase user.

5. Build and deploy the Vite app as usual. On GitHub Pages, configure the site to return the SPA entry point for `/user-exp-sav`; the existing Cloudflare deployment should use its SPA fallback.

Username login resolves the username to the email address inside the Edge Function and then delegates password verification and throttling to Supabase Auth. The function always returns a generic invalid-credentials response and never returns the resolved email.

### If the browser says "Failed to send a request"

This is usually a connectivity, deployment, or browser CORS/preflight problem rather than evidence that the Supabase Auth user was created incorrectly.

1. In Supabase Dashboard, open **Edge Functions**, confirm `username-login` is deployed and has no deployment error.
2. Open the Function logs and retry. A successfully reached function shows an invocation/log entry; a "Failed to send" browser error may happen before it reaches the function.
3. Confirm the frontend deployment build has `VITE_SUPABASE_URL` set to the exact project URL (for example `https://PROJECT_REF.supabase.co`) and `VITE_SUPABASE_ANON_KEY` set to that project's public publishable/anon key.
4. Redeploy the function after updating CORS headers. The deployed function must permit `authorization`, `apikey`, `content-type`, `x-client-info`, and `x-supabase-api-version`.
5. Check the browser **Network** tab: a request to `/functions/v1/username-login` should appear. If it is blocked or absent, verify DNS/ad blockers/VPN/firewall and that the project URL is reachable. If it returns an OPTIONS/CORS error, redeploy the updated function and ensure no proxy or CDN is stripping CORS headers.
6. Confirm `SUPABASE_SERVICE_ROLE_KEY` is set to the target project's secret and not exposed in `VITE_` variables.
7. Confirm the migration ran and `profiles.username` for the account exists and is lowercase. Creating only an Auth user does not create a profile if the trigger was not installed or the migration trigger did not run. For an existing Auth user, use the manual profile SQL above.

## 2. Data and monthly totals

Every financial table has a `user_id` tied to `auth.users`; its RLS policy allows authenticated access only when `user_id = auth.uid()`. The credit-card transaction foreign key also requires the card and transaction to have the same owner. Profile rows are selectable only by their owner.

The dashboard's monthly expense total is internet bills + electricity bills + card purchases recorded for the month. Card payments are not treated as expenses. Avoid entering the same bill both as a utility bill and as a card purchase if you do not want that spending counted twice. Available balance is income less expenses and positive savings deposits for the selected month.

## 3. Nightly Supabase keepalive

The repository includes [the keepalive Edge Function](./functions/keepalive/index.ts) and [a GitHub Actions workflow](../.github/workflows/supabase_keepalive.yml). The workflow runs nightly at 18:17 UTC and can also be triggered manually.

Deploy the function:

```sh
supabase functions deploy keepalive
supabase secrets set KEEPALIVE_TOKEN=replace-with-a-long-random-secret
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be available as Supabase Function secrets; the project URL and service-role key should be from the same project. `SUPABASE_SERVICE_ROLE_KEY` is server-side only.

Add these GitHub repository secrets under **Settings → Secrets and variables → Actions**:

| Secret              | Value                                                               |
| ------------------- | ------------------------------------------------------------------- |
| `SUPABASE_URL`      | `https://YOUR_PROJECT_REF.supabase.co`                              |
| `SUPABASE_ANON_KEY` | the target project's public/anon key                                |
| `KEEPALIVE_TOKEN`   | the exact value set with `supabase secrets set KEEPALIVE_TOKEN=...` |

GitHub Actions invokes the deployed function, which validates the token and executes a real read from `public.profiles`.

This creates regular database/API activity. It does not guarantee that Supabase will never pause a project: inactivity rules, plan changes, and enforcement are controlled by Supabase. Check the current Supabase plan/project policy; if automated pausing prevention is prohibited or regular activity does not count, use a plan/support option offered by Supabase instead..
