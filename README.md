# Susu Savings Vault

Susu savings app built with React, TypeScript, and Vite.

## Paystack hosted checkout

Member contributions use Paystack's hosted checkout and return to `/payment/return` for server-side verification. Configure these server-only Vercel environment variables:

- `PAYSTACK_SECRET_KEY`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Never expose the service-role or Paystack secret key in a `VITE_` variable.

## Agent and Super Admin password recovery

Both agent and Super Admin sign-in use Supabase Auth. Set `VITE_SUPER_ADMIN_EMAIL` to the Super Admin’s email, then create that email as a user in **Supabase → Authentication → Users**. The app grants the Super Admin role only to a signed-in Supabase user whose email matches this setting; no row in the public `users` table is required.

The sign-in page links to `/forgot-password`. Set `VITE_APP_URL` to the canonical production origin so reset emails from Vercel preview deployments return to production. In Supabase, add `${VITE_APP_URL}/reset-password` to **Authentication → URL Configuration → Redirect URLs**. Super Admin password reset emails are sent to the configured admin email.