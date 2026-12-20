import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jsonResponse = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const isValidPhoneNumber = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return /^[0-9+() -]+$/.test(value) && digits.length >= 7 && digits.length <= 15;
};

const getErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message } = error;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return 'Could not create BHW account.';
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse(405, { error: 'Method not allowed.' });

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return jsonResponse(401, { error: 'Sign in as an admin to create BHW accounts.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const mailjetApiKey = Deno.env.get('MAILJET_API_KEY');
  const mailjetSecretKey = Deno.env.get('MAILJET_SECRET_KEY');
  const fromAddress = Deno.env.get('EMAIL_FROM_ADDRESS');
  const configuredAppUrl = Deno.env.get('NUTRIGRID_APP_URL') || 'https://nutrigridsystem.vercel.app';
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Missing Supabase environment variables for BHW account creation.');
    return jsonResponse(500, { error: 'BHW account creation is not configured on the server.' });
  }
  if (!mailjetApiKey || !mailjetSecretKey || !fromAddress) {
    return jsonResponse(503, {
      error: 'BHW welcome email is not configured. Set MAILJET_API_KEY, MAILJET_SECRET_KEY, and EMAIL_FROM_ADDRESS.',
    });
  }
  let appUrl: string;
  try {
    const parsedAppUrl = new URL(configuredAppUrl);
    if (
      parsedAppUrl.username ||
      parsedAppUrl.password ||
      (parsedAppUrl.protocol !== 'https:' &&
        parsedAppUrl.hostname !== 'localhost' &&
        parsedAppUrl.hostname !== '127.0.0.1')
    ) {
      throw new Error('Invalid application URL.');
    }
    appUrl = parsedAppUrl.origin;
  } catch {
    return jsonResponse(500, { error: 'The NutriGrid app URL is invalid. Configure NUTRIGRID_APP_URL.' });
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let createdAuthUserId: string | null = null;
  let insertedAllowlist = false;
  let insertedAllowlistEmail = '';

  try {
    const token = authorization.slice('Bearer '.length);
    const { data: userData, error: userError } = await callerClient.auth.getUser(token);
    if (userError || !userData.user) return jsonResponse(401, { error: 'Your admin session is invalid.' });

    const { data: callerProfile, error: callerProfileError } = await adminClient
      .from('profiles')
      .select('role, approved')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (callerProfileError) throw callerProfileError;
    if (!callerProfile || !callerProfile.approved || String(callerProfile.role).toLowerCase() !== 'admin') {
      return jsonResponse(403, { error: 'Only an approved admin can create BHW accounts.' });
    }

    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return jsonResponse(400, { error: 'The request body must be a JSON object.' });
    }
    const fullName = String(payload.full_name || '').trim();
    const email = String(payload.email || '').trim().toLowerCase();
    const usernameName = fullName
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '') || 'worker';
    const username = `bhw.${usernameName}.${crypto.randomUUID().slice(0, 8)}`;
    const password = String(payload.temporary_password || '');
    const contactNumber = String(payload.contact_number || '').trim();
    const designation = 'Barangay Health Worker';
    const assignedPurok = String(payload.assigned_purok || '');

    if (!fullName) return jsonResponse(400, { error: 'Full name is required.' });
    if (!/^[^\s@]+@gmail\.com$/.test(email)) {
      return jsonResponse(400, { error: 'Enter a valid Gmail address ending in @gmail.com.' });
    }
    if (!/^bhw\.[a-z0-9._-]{2,}$/.test(username)) {
      return jsonResponse(400, { error: 'Username must start with "bhw." followed by at least 2 characters.' });
    }
    if (password.length < 8) return jsonResponse(400, { error: 'Temporary password must be at least 8 characters.' });
    if (!isValidPhoneNumber(contactNumber)) {
      return jsonResponse(400, { error: 'Contact number must contain 7 to 15 digits and no letters.' });
    }
    if (!/^Purok ([1-5]|[6-8][AB]|9|10)$/.test(assignedPurok)) {
      return jsonResponse(400, { error: 'Choose Purok 1 to 5, 6A, 6B, 7A, 7B, 8A, 8B, 9, or 10.' });
    }

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, username, role: 'field_worker' },
    });
    if (createError) throw createError;
    if (!created.user) throw new Error('Supabase did not return the new user.');
    createdAuthUserId = created.user.id;

    const { error: profileError } = await adminClient.from('profiles').insert({
      id: created.user.id,
      email,
      full_name: fullName,
      username,
      contact_number: contactNumber,
      designation: designation || null,
      assigned_purok: assignedPurok,
      role: 'field_worker',
      approved: true,
      created_by_user_id: userData.user.id,
    });
    if (profileError) throw profileError;

    const { data: allowlistedEmail, error: allowlistReadError } = await adminClient
      .from('allowed_emails')
      .select('email')
      .ilike('email', email)
      .maybeSingle();
    if (allowlistReadError) throw allowlistReadError;
    if (!allowlistedEmail) {
      const { error: allowlistInsertError } = await adminClient
        .from('allowed_emails')
        .insert({ email });
      if (allowlistInsertError) throw allowlistInsertError;
      insertedAllowlist = true;
      insertedAllowlistEmail = email;
    }

    const htmlEntities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    };
    const escapeHtml = (value: string) =>
      value.replace(/[&<>"']/g, (character) => htmlEntities[character] || character);
    const safeName = escapeHtml(fullName);
    const safePassword = escapeHtml(password);
    const safeAppUrl = escapeHtml(appUrl);
    const emailResponse = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${mailjetApiKey}:${mailjetSecretKey}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        Messages: [{
          From: { Email: fromAddress, Name: 'NutriGrid' },
          To: [{ Email: email, Name: fullName }],
          Subject: 'Welcome to NutriGrid — Your BHW Account Is Ready',
          TextPart: [
            `Hi ${fullName},`,
            '',
            'Welcome to NutriGrid! Your BHW account is now ready.',
            '',
            `Your temporary password is: ${password}`,
            '',
            'This is just temporary and you can change your password anytime after signing in.',
            '',
            'Here is the link to NutriGrid—you can install it on your device:',
            appUrl,
            '',
            'Sign in to start your new visit!',
          ].join('\n'),
          HTMLPart: `<p>Hi ${safeName},</p>
            <p>Welcome to NutriGrid! Your BHW account is now ready.</p>
            <p>Your temporary password is: ${safePassword}</p>
            <p>This is just temporary and you can change your password anytime after signing in.</p>
            <p>Here is the link to NutriGrid—you can install it on your device:<br>
              <a href="${safeAppUrl}">${safeAppUrl}</a>
            </p>
            <p>Sign in to start your new visit!</p>`,
        }],
      }),
    });
    const emailResult = await emailResponse.json() as { Messages?: Array<{ Status?: string }> };
    const emailStatus = emailResult.Messages?.[0]?.Status;
    if (!emailResponse.ok || emailStatus !== 'success') {
      console.error('Mailjet rejected BHW welcome email:', emailResponse.status, emailStatus || 'missing status');
      throw new Error('The BHW account was not completed because its welcome email could not be sent.');
    }

    return jsonResponse(201, {
      account: {
        id: created.user.id,
        full_name: fullName,
        email,
        username,
        contact_number: contactNumber,
        designation,
        assigned_purok: assignedPurok,
        approved: true,
      },
    });
  } catch (error) {
    console.error('BHW account creation failed:', error);
    if (createdAuthUserId) {
      if (insertedAllowlist) {
        const { error: allowlistCleanupError } = await adminClient
          .from('allowed_emails')
          .delete()
          .ilike('email', insertedAllowlistEmail);
        if (allowlistCleanupError) {
          console.error('Could not roll back the incomplete BHW email allowlist entry:', allowlistCleanupError);
        }
      }
      const { error: profileCleanupError } = await adminClient
        .from('profiles')
        .delete()
        .eq('id', createdAuthUserId);
      if (profileCleanupError) {
        console.error('Could not roll back the incomplete BHW profile:', profileCleanupError);
      }
      const { error: cleanupError } = await adminClient.auth.admin.deleteUser(createdAuthUserId);
      if (cleanupError) {
        console.error('Could not roll back the incomplete BHW Auth user:', cleanupError);
      }
    }
    return jsonResponse(500, { error: getErrorMessage(error) });
  }
});
