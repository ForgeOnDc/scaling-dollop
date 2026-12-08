export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

export function b64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

export async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', salt, iterations:100000, hash:'SHA-256'}, keyMaterial, 256);
  return { hash: bytesToHex(new Uint8Array(bits)), salt: bytesToHex(salt) };
}

export async function verifyPassword(password, saltHex, hashHex) {
  const { hash } = await hashPassword(password, saltHex);
  return hash === hashHex;
}

function bytesToHex(bytes) { return [...bytes].map(b => b.toString(16).padStart(2,'0')).join(''); }
function hexToBytes(hex) { const a = new Uint8Array(hex.length/2); for (let i=0;i<a.length;i++) a[i]=parseInt(hex.substr(i*2,2),16); return a; }

export function newToken() { return bytesToHex(crypto.getRandomValues(new Uint8Array(32))); }

export function parseCookies(req) {
  const h = req.headers.get('Cookie') || '';
  const out = {};
  h.split(';').forEach(p => { const i = p.indexOf('='); if (i>-1) out[p.slice(0,i).trim()] = decodeURIComponent(p.slice(i+1).trim()); });
  return out;
}

export async function getUser(req, env) {
  const cookies = parseCookies(req);
  const token = cookies['session'];
  if (!token) return null;
  const sess = await env.DB.prepare('SELECT * FROM sessions WHERE token=? AND expires_at>?').bind(token, Date.now()).first();
  if (!sess) return null;
  const user = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(sess.user_id).first();
  if (!user || user.banned) return null;
  return user;
}

export function setCookie(token, days) {
  const maxAge = days*24*60*60;
  return `session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export const clearCookie = 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';

export function page({ title, user, body, extraStyle='' }) {
  const color = user?.theme_color || '#7c5cff';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · LMS-FORUM</title>
<style>
:root{--accent:${esc(color)};--accent2:#4e7cff;--bg:#15151a;--bg2:#1c1c22;--bg3:#232329;--text:#e7e7ea;--muted:#9a9aa5;--border:#2c2c34;}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;}
a{color:inherit;text-decoration:none}
.navbar{display:flex;align-items:center;justify-content:center;position:relative;padding:16px;border-bottom:1px solid var(--border);background:var(--bg2)}
.navbar .brand{font-weight:800;letter-spacing:.5px;font-size:20px;cursor:pointer}
.navbar .right{position:absolute;right:16px;top:50%;transform:translateY(-50%);display:flex;gap:10px;align-items:center;font-size:14px}
.navbar .right img{width:28px;height:28px;border-radius:50%;object-fit:cover}
.wrap{max-width:760px;margin:0 auto;padding:20px 14px}
.card{background:var(--bg2);border:1px solid var(--border);border-radius:10px;overflow:hidden;margin-bottom:16px}
.cat-row{display:flex;gap:14px;align-items:flex-start;padding:16px;border-bottom:1px solid var(--border)}
.cat-row:last-child{border-bottom:none}
.cat-icon{width:40px;height:40px;border-radius:50%;background:var(--bg3);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:18px}
.cat-title{font-weight:700;margin:0 0 2px}
.cat-desc{color:var(--muted);font-size:13.5px;margin:0}
.chan-row{display:flex;gap:16px;flex-wrap:wrap;padding:10px 16px;background:var(--bg3);font-size:13.5px}
.chan-row a{color:var(--muted)}
.chan-row a:hover{color:var(--text)}
.section-label{font-size:12px;letter-spacing:1px;color:var(--muted);text-transform:uppercase;margin:22px 0 8px}
.btn{display:inline-block;background:linear-gradient(90deg,var(--accent),var(--accent2));color:#fff;border:none;padding:11px 18px;border-radius:8px;font-weight:600;cursor:pointer;font-size:14px}
.btn.secondary{background:var(--bg3);color:var(--text)}
.btn.danger{background:#b33a3a}
input[type=text],input[type=password],input[type=color],textarea,select,input[type=file]{width:100%;background:var(--bg3);border:1px solid var(--border);color:var(--text);padding:11px 12px;border-radius:8px;font-size:14px;margin-bottom:12px;font-family:inherit}
textarea{min-height:120px;resize:vertical}
label{font-size:13px;color:var(--muted);display:block;margin-bottom:4px}
.auth-box{max-width:380px;margin:40px auto;background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:28px}
.auth-box h2{text-align:center;margin-top:0}
.auth-sub{text-align:center;color:var(--muted);font-size:13.5px;margin-bottom:20px}
.thread-row{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid var(--border)}
.thread-row:last-child{border-bottom:none}
.thread-row a.ttl{font-weight:600}
.meta{color:var(--muted);font-size:12.5px}
.post{background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:16px;margin-bottom:14px}
.post .ph{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.post .ph img{width:30px;height:30px;border-radius:50%;object-fit:cover}
.post .body{white-space:pre-wrap;line-height:1.5}
.media{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.media img,.media video{max-width:180px;max-height:180px;border-radius:8px;object-fit:cover}
.error{background:#3a2020;color:#ff9b9b;padding:10px 12px;border-radius:8px;margin-bottom:12px;font-size:13.5px}
.notice{background:#20302a;color:#9bffcf;padding:10px 12px;border-radius:8px;margin-bottom:12px;font-size:13.5px}
.dots{position:relative;display:inline-block}
.dots .dbtn{cursor:pointer;color:var(--muted);font-size:20px;padding:2px 8px;user-select:none}
.dots .menu{display:none;position:absolute;right:0;top:26px;background:var(--bg3);border:1px solid var(--border);border-radius:8px;min-width:150px;z-index:5;overflow:hidden}
.dots.open .menu{display:block}
.dots .menu a,.dots .menu button{display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;color:var(--text);font-size:13.5px;cursor:pointer}
.dots .menu a:hover,.dots .menu button:hover{background:var(--bg2)}
.back-link{display:block;margin-bottom:14px;color:var(--muted);font-size:13.5px}
footer{text-align:center;color:var(--muted);font-size:12px;padding:30px 10px}
.top-actions{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap}
.badge{font-size:11px;background:var(--accent);padding:2px 7px;border-radius:5px;margin-left:6px}
${extraStyle}
</style></head><body>
<div class="navbar">
  <a class="brand" href="/">LMS-FORUM</a>
  <div class="right">
  ${user ? `
    ${user.pfp_url ? `<img src="${esc(user.pfp_url)}">` : ''}
    <a href="/settings">${esc(user.username)}${user.is_owner?'<span class="badge">OWNER</span>':''}</a>
    ${user.is_owner?'<a href="/admin">Admin</a>':''}
    <a href="/me/threads">My Threads</a>
    <a href="/logout">Logout</a>
  ` : `<a href="/login">Login</a><a href="/register">Register</a>`}
  </div>
</div>
<div class="wrap">${body}</div>
<footer>Lady Manners School — LMS-FORUM</footer>
<script>
document.addEventListener('click', function(e){
  document.querySelectorAll('.dots.open').forEach(function(d){ if(!d.contains(e.target)) d.classList.remove('open'); });
  var t = e.target.closest('.dbtn');
  if (t) { var d = t.closest('.dots'); d.classList.toggle('open'); }
});
</script>
</body></html>`;
}

export function redirect(loc, cookie) {
  const h = new Headers({ Location: loc });
  if (cookie) h.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers: h });
}

export function html(body, cookie, status=200) {
  const h = new Headers({ 'Content-Type': 'text/html;charset=utf-8' });
  if (cookie) h.append('Set-Cookie', cookie);
  return new Response(body, { status, headers: h });
}
