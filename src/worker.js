const MAX_UPLOAD = 5 * 1024 * 1024;
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf' };

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const SESSION = '__Host-session';
const STATE = '__Host-state';
const enc = new TextEncoder();

const cookie = (name, value, maxAge) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const readCookie = (request, name) =>
  (request.headers.get('cookie') || '').split('; ').find(c => c.startsWith(name + '='))?.slice(name.length + 1);
const hmacKey = env => crypto.subtle.importKey('raw', enc.encode('session:' + env.GITHUB_CLIENT_SECRET),
  { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

function redirect(location, ...cookies) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  cookies.forEach(c => headers.append('Set-Cookie', c));
  return new Response(null, { status: 302, headers });
}

// The session cookie is "user.expiry.signature", signed so it cannot be forged
async function isAdmin(request, env) {
  const host = new URL(request.url).hostname;
  // Local testing only: needs DEV_BYPASS in .dev.vars AND a localhost address
  if (env.DEV_BYPASS === '1' && (host === 'localhost' || host === '127.0.0.1')) return true;
  if (!env.GITHUB_CLIENT_SECRET || !env.ADMIN_LOGIN) return false;

  const [user, expiry, sig] = (readCookie(request, SESSION) || '').split('.');
  if (!/^[0-9a-f]{64}$/.test(sig || '') || !(Number(expiry) > Date.now())) return false;
  if (user !== env.ADMIN_LOGIN.toLowerCase()) return false;
  const bytes = Uint8Array.from(sig.match(/../g), h => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', await hmacKey(env), bytes, enc.encode(`${user}.${expiry}`));
}

async function authRoute(request, env, url) {
  if (url.pathname === '/auth/logout') return redirect('/', cookie(SESSION, '', 0));
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return new Response('GitHub login is not set up yet: add the client ID and secret.', { status: 500 });
  }
  const redirectUri = `${url.origin}/auth/callback`;

  if (url.pathname === '/auth/login') {
    const state = crypto.randomUUID();
    const query = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: redirectUri, state });
    return redirect(`https://github.com/login/oauth/authorize?${query}`, cookie(STATE, state, 600));
  }

  if (url.pathname === '/auth/callback') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (!code || !state || state !== readCookie(request, STATE)) {
      return new Response('Sign-in expired. Open /admin and try again.', { status: 400 });
    }
    const { access_token } = await (await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: redirectUri }),
    })).json();
    if (!access_token) return new Response('GitHub sign-in failed. Check the client secret.', { status: 403 });

    const { login } = await (await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${access_token}`, 'User-Agent': 'portfolio-admin' },
    })).json();
    const user = String(login).toLowerCase();
    if (user !== String(env.ADMIN_LOGIN).toLowerCase()) return new Response('This GitHub account is not allowed.', { status: 403 });

    const value = `${user}.${Date.now() + 8 * 3600 * 1000}`;
    const signature = await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(value));
    const hex = [...new Uint8Array(signature)].map(b => b.toString(16).padStart(2, '0')).join('');
    return redirect('/admin/', cookie(SESSION, `${value}.${hex}`, 8 * 3600), cookie(STATE, '', 0));
  }

  return new Response('Not found', { status: 404 });
}

// Saved content, or the data.json shipped with the site until the first save
async function readContent(request, env) {
  const saved = await env.CONTENT.get('content');
  if (saved) return saved;
  const file = await env.ASSETS.fetch(new URL('/data.json', request.url));
  return file.text();
}

function validContent(d) {
  return d && typeof d.profile === 'object' &&
    ['experience', 'projects', 'stacks', 'education'].every(k => Array.isArray(d[k])) &&
    ['nav', 'buttons', 'sections', 'labels'].every(k => d[k] && typeof d[k] === 'object');
}

async function adminApi(request, env, path) {
  const { method } = request;

  // Refuse writes sent from other websites
  if (method !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin) {
    return json({ error: 'Wrong origin' }, 403);
  }

  if (path === '/admin/api/content' && method === 'GET') {
    return json(JSON.parse(await readContent(request, env)));
  }

  if (path === '/admin/api/content' && method === 'PUT') {
    const text = await request.text();
    let data;
    try { data = JSON.parse(text); } catch { return json({ error: 'Invalid JSON' }, 400); }
    if (text.length > 500_000 || !validContent(data)) return json({ error: 'Content is incomplete or too large' }, 400);
    await env.CONTENT.put('backup', await readContent(request, env));
    await env.CONTENT.put('content', JSON.stringify(data));
    return json({ ok: true });
  }

  // The version from before your last save
  if (path === '/admin/api/backup' && method === 'GET') {
    const backup = await env.CONTENT.get('backup');
    return backup ? json(JSON.parse(backup)) : json({ error: 'No previous version yet' }, 404);
  }

  if (path === '/admin/api/upload' && method === 'POST') {
    const type = request.headers.get('content-type');
    if (!TYPES[type]) return json({ error: 'Use a JPG, PNG, WebP, GIF or PDF file' }, 400);
    if (Number(request.headers.get('content-length')) > MAX_UPLOAD) return json({ error: 'File is over 5 MB' }, 413);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_UPLOAD) return json({ error: 'File is over 5 MB' }, 413);
    const name = `${crypto.randomUUID()}.${TYPES[type]}`;
    await env.CONTENT.put(`media/${name}`, bytes, { metadata: { type } });
    return json({ path: `media/${name}` });
  }

  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // One main address for Google
    if (url.hostname === 'dipkishor.com.np') {
      return Response.redirect(`https://www.dipkishor.com.np${path}${url.search}`, 301);
    }
    // Old site's pages point to the matching section
    const old = { '/services': '/#stack', '/about': '/#experience', '/projects': '/#work', '/contact': '/#contact' };
    const target = old[path.replace(/\/$/, '')] || (path.startsWith('/projects/') && '/#work');
    if (target) return Response.redirect(url.origin + target, 301);

    if (path.startsWith('/auth/')) return authRoute(request, env, url);

    if (path === '/admin' || path.startsWith('/admin/')) {
      if (!(await isAdmin(request, env))) {
        return path.startsWith('/admin/api/') ? json({ error: 'Signed out. Reload to sign in.' }, 401) : redirect('/auth/login');
      }
      if (path.startsWith('/admin/api/')) return adminApi(request, env, path);
      return env.ASSETS.fetch(request);
    }

    if (path === '/data.json') {
      return new Response(await readContent(request, env), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    }

    if (path.startsWith('/media/')) {
      const { value, metadata } = await env.CONTENT.getWithMetadata(path.slice(1), 'arrayBuffer');
      if (!value) return new Response('Not found', { status: 404 });
      return new Response(value, {
        headers: {
          'Content-Type': metadata?.type || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
