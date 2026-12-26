# Private finance dashboard setup

The portfolio is a Vite/React application. `/user-exp-sav` is handled as a private client-side route; it is deliberately not linked from the public portfolio. Deployments must serve `index.html` for that path. The login is only the first gate: the database tables enforce ownership with Supabase Row Level Security on every query.

## 1. Configure Supabase

1. Create a Supabase project and run [`migrations/202612260001_private_finance.sql`](./migrations/202612260001_private_finance.sql) in the SQL editor.
2. In Authentication, create the owner's user manually; do not enable public sign-ups. Add `username` to the user's metadata (for example `{"username":"davit"}`). The database trigger creates the matching private profile.
3. Keep the Supabase project URL and publishable/anon key in `.env.local` using `.env.example` as a template. These are public client configuration values; never put the service-role key in a `VITE_` variable or browser code.
4. Deploy the Edge Function and set its server-side secrets:

   ```sh
   supabase functions deploy username-login
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ```

   `SUPABASE_URL` and `SUPABASE_ANON_KEY` are provided to Supabase Edge Functions by default. Keep the service-role key only in Supabase Function secrets.
5. Build and deploy the Vite app as usual. On GitHub Pages, configure the site to return the SPA entry point for `/user-exp-sav`; the existing Cloudflare deployment should use its SPA fallback.

Username login resolves the username to the email address inside the Edge Function and then delegates password verification and throttling to Supabase Auth. The function always returns a generic invalid-credentials response and never returns the resolved email.

## 2. Data and monthly totals

Every financial table has a `user_id` tied to `auth.users`; its RLS policy allows authenticated access only when `user_id = auth.uid()`. The credit-card transaction foreign key also requires the card and transaction to have the same owner. Profile rows are selectable only by their owner.

The dashboard's monthly expense total is internet bills + electricity bills + card purchases recorded for the month. Card payments are not treated as expenses. Avoid entering the same bill both as a utility bill and as a card purchase if you do not want that spending counted twice. Available balance is income less expenses and positive savings deposits for the selected month.
