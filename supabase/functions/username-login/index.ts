import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Username login function is missing required Supabase secrets.');
    return json({ error: 'Sign-in is temporarily unavailable.' }, 500);
  }

  let credentials: { username?: string; password?: string };
  try {
    credentials = await request.json();
  } catch {
    return json({ error: 'Username and password are required.' }, 400);
  }

  if (!credentials || typeof credentials !== 'object') {
    return json({ error: 'Username and password are required.' }, 400);
  }

  const username = credentials.username?.trim().toLowerCase();
  const password = credentials.password;
  if (!username || !password || username.length > 128 || password.length > 1024) {
    return json({ error: 'Username and password are required.' }, 400);
  }

  try {
    const profileUrl = new URL('/rest/v1/profiles', supabaseUrl);
    profileUrl.searchParams.set('select', 'email');
    profileUrl.searchParams.set('username', `eq.${username}`);
    profileUrl.searchParams.set('limit', '1');
    const profileResponse = await fetch(profileUrl, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    });
    if (!profileResponse.ok) {
      console.error('Username lookup failed with status', profileResponse.status);
      return json({ error: 'Sign-in is temporarily unavailable.' }, 500);
    }

    const profiles: Array<{ email: string }> = await profileResponse.json();
    const email = profiles[0]?.email || 'invalid-finance-account@invalid.example';
    const authResponse = await fetch(new URL('/auth/v1/token?grant_type=password', supabaseUrl), {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const result = await authResponse.json();
    if (!authResponse.ok) return json({ error: 'Invalid username or password.' }, 401);
    return json({
      access_token: result.access_token,
      refresh_token: result.refresh_token,
      token_type: result.token_type,
      expires_in: result.expires_in,
      expires_at: result.expires_at,
      user: result.user,
    });
  } catch (error) {
    console.error('Username login request failed:', error);
    return json({ error: 'Sign-in is temporarily unavailable.' }, 500);
  }
});
