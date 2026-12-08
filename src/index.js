import { esc, hashPassword, verifyPassword, newToken, getUser, setCookie, clearCookie, page, redirect, html } from './lib.js';

const OWNER_USERNAME = 'David';
const OWNER_PASSWORD = 'INTB-XAG6-CQH9-5T53';
const SECTIONS = [
  { key:'board', title:'Board', desc:'Official area — staff posts only.', icon:'📌' },
  { key:'general', title:'General', desc:'Open discussion for everyone.', icon:'💬' },
  { key:'tips', title:'Tips', desc:'Homework, revision & help.', icon:'🎓' },
];

const MAX_IMG_BYTES = 1 * 1024 * 1024; // 1MB per image
const MAX_VID_BYTES = 5 * 1024 * 1024; // 5MB per video

async function ensureOwner(env) {
  const existing = await env.DB.prepare('SELECT id FROM users WHERE username_l=?').bind(OWNER_USERNAME.toLowerCase()).first();
  if (existing) return;
  const { hash, salt } = await hashPassword(OWNER_PASSWORD);
  await env.DB.prepare('INSERT INTO users (username, username_l, password_hash, salt, is_owner, created_at) VALUES (?,?,?,?,1,?)')
    .bind(OWNER_USERNAME, OWNER_USERNAME.toLowerCase(), hash, salt, Date.now()).run();
}

async function catsBySection(env, section) {
  return (await env.DB.prepare('SELECT * FROM categories WHERE section=? ORDER BY position').bind(section).all()).results;
}

export default {
  async fetch(req, env) {
    try {
      await ensureOwner(env);
      const url = new URL(req.url);
      const path = url.pathname;
      const user = await getUser(req, env);

      if (path === '/' && req.method === 'GET') return home(env, user);
      if (path === '/login') return req.method === 'POST' ? doLogin(req, env) : loginPage(user);
      if (path === '/register') return req.method === 'POST' ? doRegister(req, env) : registerPage(user);
      if (path === '/logout') return redirect('/', clearCookie);
      if (path === '/settings') return settingsRouter(req, env, user);
      if (path === '/me/threads') return myThreads(req, env, user);
      if (path === '/admin') return adminPage(req, env, user);
      if (path === '/admin/ban' && req.method === 'POST') return adminBan(req, env, user);
      if (path === '/admin/unban' && req.method === 'POST') return adminUnban(req, env, user);

      let m;
      if ((m = path.match(/^\/c\/([a-z0-9-]+)$/))) return categoryPage(env, user, m[1]);
      if ((m = path.match(/^\/c\/([a-z0-9-]+)\/new$/))) return req.method === 'POST' ? createThread(req, env, user, m[1]) : newThreadPage(env, user, m[1]);
      if ((m = path.match(/^\/t\/(\d+)$/))) return threadPage(env, user, +m[1]);
      if ((m = path.match(/^\/t\/(\d+)\/reply$/)) && req.method === 'POST') return reply(req, env, user, +m[1]);
      if ((m = path.match(/^\/t\/(\d+)\/delete$/)) && req.method === 'POST') return deleteThread(req, env, user, +m[1]);
      if ((m = path.match(/^\/media\/(.+)$/))) return serveMedia(env, m[1]);

      return html(page({ title:'Not found', user, body:'<h2>404 Not found</h2><a href="/">Go home</a>' }), null, 404);
    } catch (err) {
      return html(page({ title:'Error', user:null, body:`<div class="error">Something went wrong: ${esc(err.message)}</div><a href="/">Go home</a>` }), null, 500);
    }
  }
};

// ---------- media — stored as base64 in D1 ----------

async function storeMedia(env, f) {
  const imgFiles = f.getAll('images').filter(x => x && x.size);
  const vidFiles = f.getAll('videos').filter(x => x && x.size);
  if (imgFiles.length > 5) throw new Error('Max 5 images allowed.');
  if (vidFiles.length > 2) throw new Error('Max 2 videos allowed.');
  const images = [];
  const videos = [];
  for (const file of imgFiles) {
    if (file.size > MAX_IMG_BYTES) throw new Error('Each image must be under 1MB.');
    const buf = await file.arrayBuffer();
    const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
    const mime = file.type || 'image/jpeg';
    const r = await env.DB.prepare('INSERT INTO media (mime, data, created_at) VALUES (?,?,?)').bind(mime, b64, Date.now()).run();
    images.push(`/media/${r.meta.last_row_id}`);
  }
  for (const file of vidFiles) {
    if (file.size > MAX_VID_BYTES) throw new Error('Each video must be under 5MB.');
    const buf = await file.arrayBuffer();
    const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
    const mime = file.type || 'video/mp4';
    const r = await env.DB.prepare('INSERT INTO media (mime, data, created_at) VALUES (?,?,?)').bind(mime, b64, Date.now()).run();
    videos.push(`/media/${r.meta.last_row_id}`);
  }
  return { images, videos };
}

async function serveMedia(env, key) {
  const id = parseInt(key, 10);
  if (!id) return new Response('Not found', { status: 404 });
  const row = await env.DB.prepare('SELECT mime, data FROM media WHERE id=?').bind(id).first();
  if (!row) return new Response('Not found', { status: 404 });
  const bytes = Uint8Array.from(atob(row.data), c => c.charCodeAt(0));
  return new Response(bytes, {
    headers: {
      'Content-Type': row.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
    }
  });
}

// ---------- pages ----------

async function home(env, user) {
  let body = '';
  for (const sec of SECTIONS) {
    const cats = await catsBySection(env, sec.key);
    body += `<div class="section-label">${esc(sec.title)}</div><div class="card">`;
    for (const c of cats) {
      body += `<div class="cat-row"><div class="cat-icon">${sec.icon}</div><div><p class="cat-title"><a href="/c/${c.slug}">${esc(c.name)}</a></p><p class="cat-desc">${esc(c.description||'')}</p></div></div>`;
    }
    body += `</div>`;
  }
  return html(page({ title:'Home', user, body }));
}

function loginPage(user, error) {
  const body = `<div class="auth-box"><h2>Welcome!</h2><div class="auth-sub">Login to LMS-FORUM.</div>
  ${error?`<div class="error">${esc(error)}</div>`:''}
  <form method="post" action="/login">
    <label>Username</label><input type="text" name="username" required>
    <label>Password</label><input type="password" name="password" required>
    <button class="btn" style="width:100%" type="submit">Continue</button>
  </form>
  <p style="text-align:center;font-size:13px;color:var(--muted);margin-top:14px">No account? <a href="/register" style="color:var(--accent)">Register</a></p>
  </div>`;
  return html(page({ title:'Login', user, body }));
}

function registerPage(user, error) {
  const body = `<div class="auth-box"><h2>Register</h2><div class="auth-sub">Here is the right decision!</div>
  ${error?`<div class="error">${esc(error)}</div>`:''}
  <form method="post" action="/register">
    <label>Username</label><input type="text" name="username" required maxlength="24">
    <label>Password</label><input type="password" name="password" required minlength="6">
    <label>Confirm password</label><input type="password" name="password2" required minlength="6">
    <button class="btn" style="width:100%" type="submit">Go on, register</button>
  </form>
  <p style="text-align:center;font-size:13px;color:var(--muted);margin-top:14px">Already have an account? <a href="/login" style="color:var(--accent)">Login</a></p>
  </div>`;
  return html(page({ title:'Register', user, body }));
}

async function doLogin(req, env) {
  const f = await req.formData();
  const username = (f.get('username')||'').trim();
  const password = f.get('password')||'';
  const u = await env.DB.prepare('SELECT * FROM users WHERE username_l=?').bind(username.toLowerCase()).first();
  if (!u || !(await verifyPassword(password, u.salt, u.password_hash))) return loginPage(null, 'Invalid username or password.');
  if (u.banned) return loginPage(null, 'This account has been banned.');
  const token = newToken();
  const expires = Date.now() + 1000*60*60*24*30;
  await env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').bind(token, u.id, expires).run();
  return redirect('/', setCookie(token, 30));
}

async function doRegister(req, env) {
  const f = await req.formData();
  const username = (f.get('username')||'').trim();
  const password = f.get('password')||'';
  const password2 = f.get('password2')||'';
  if (!username || username.length > 24) return registerPage(null, 'Please choose a valid username.');
  if (password.length < 6) return registerPage(null, 'Password must be at least 6 characters.');
  if (password !== password2) return registerPage(null, 'Passwords do not match.');
  const exists = await env.DB.prepare('SELECT id FROM users WHERE username_l=?').bind(username.toLowerCase()).first();
  if (exists) return registerPage(null, 'That username is already taken.');
  const { hash, salt } = await hashPassword(password);
  const r = await env.DB.prepare('INSERT INTO users (username, username_l, password_hash, salt, created_at) VALUES (?,?,?,?,?)')
    .bind(username, username.toLowerCase(), hash, salt, Date.now()).run();
  const token = newToken();
  const expires = Date.now() + 1000*60*60*24*30;
  await env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').bind(token, r.meta.last_row_id, expires).run();
  return redirect('/', setCookie(token, 30));
}

async function categoryPage(env, user, slug) {
  const cat = await env.DB.prepare('SELECT * FROM categories WHERE slug=?').bind(slug).first();
  if (!cat) return html(page({ title:'Not found', user, body:'<h2>Category not found</h2>' }), null, 404);
  const threads = (await env.DB.prepare(`SELECT t.*, u.username, (SELECT COUNT(*) FROM posts p WHERE p.thread_id=t.id) as replies
    FROM threads t JOIN users u ON u.id=t.user_id WHERE t.category_id=? ORDER BY t.created_at DESC`).bind(cat.id).all()).results;
  const canPost = user && (cat.section !== 'board' || user.is_owner);
  let body = `<a class="back-link" href="/">&larr; Back to forum</a>
  <div class="top-actions"><h2 style="margin:0">${esc(cat.name)}</h2>
  ${canPost ? `<a class="btn" href="/c/${cat.slug}/new">New Thread</a>` : (cat.section==='board' ? '<span class="meta">Staff-only posting</span>':'')}</div>
  <div class="card">`;
  if (!threads.length) body += `<div class="cat-row"><p class="cat-desc">No threads yet.</p></div>`;
  for (const t of threads) {
    body += `<div class="thread-row"><div><a class="ttl" href="/t/${t.id}">${esc(t.title)}</a><div class="meta">by ${esc(t.username)}</div></div><div class="meta">${t.replies} repl${t.replies===1?'y':'ies'}</div></div>`;
  }
  body += `</div>`;
  return html(page({ title:cat.name, user, body }));
}

async function newThreadPage(env, user, slug) {
  const cat = await env.DB.prepare('SELECT * FROM categories WHERE slug=?').bind(slug).first();
  if (!cat) return html(page({ title:'Not found', user, body:'<h2>Not found</h2>' }), null, 404);
  if (!user || (cat.section==='board' && !user.is_owner)) return redirect('/login');
  const body = `<a class="back-link" href="/c/${cat.slug}">&larr; Back to ${esc(cat.name)}</a>
  <h2>New thread in ${esc(cat.name)}</h2>
  <form method="post" action="/c/${cat.slug}/new" enctype="multipart/form-data">
    <label>Title</label><input type="text" name="title" required maxlength="120">
    <label>Message</label><textarea name="body" required></textarea>
    <label>Images (max 5, 1MB each)</label><input type="file" name="images" accept="image/*" multiple>
    <label>Videos (max 2, 5MB each)</label><input type="file" name="videos" accept="video/*" multiple>
    <button class="btn" type="submit">Post Thread</button>
  </form>`;
  return html(page({ title:'New thread', user, body }));
}

async function createThread(req, env, user, slug) {
  const cat = await env.DB.prepare('SELECT * FROM categories WHERE slug=?').bind(slug).first();
  if (!cat) return html('Not found', null, 404);
  if (!user || (cat.section==='board' && !user.is_owner)) return redirect('/login');
  const f = await req.formData();
  const title = (f.get('title')||'').trim().slice(0,120);
  const bodyText = (f.get('body')||'').trim();
  if (!title || !bodyText) return redirect(`/c/${cat.slug}/new`);
  const { images, videos } = await storeMedia(env, f);
  const now = Date.now();
  const r = await env.DB.prepare('INSERT INTO threads (category_id, user_id, title, created_at) VALUES (?,?,?,?)')
    .bind(cat.id, user.id, title, now).run();
  const threadId = r.meta.last_row_id;
  await env.DB.prepare('INSERT INTO posts (thread_id, user_id, body, images, videos, created_at) VALUES (?,?,?,?,?,?)')
    .bind(threadId, user.id, bodyText, JSON.stringify(images), JSON.stringify(videos), now).run();
  return redirect(`/t/${threadId}`);
}

async function threadPage(env, user, id) {
  const t = await env.DB.prepare('SELECT t.*, u.username, c.slug as cslug, c.name as cname, c.section FROM threads t JOIN users u ON u.id=t.user_id JOIN categories c ON c.id=t.category_id WHERE t.id=?').bind(id).first();
  if (!t) return html(page({ title:'Not found', user, body:'<h2>Thread not found</h2>' }), null, 404);
  const posts = (await env.DB.prepare('SELECT p.*, u.username, u.pfp_url, u.is_owner FROM posts p JOIN users u ON u.id=p.user_id WHERE p.thread_id=? ORDER BY p.created_at ASC').bind(id).all()).results;
  const canModerate = user && user.is_owner;
  const canReply = user && (t.section !== 'board' || user.is_owner);
  let body = `<a class="back-link" href="/c/${t.cslug}">&larr; Back to ${esc(t.cname)}</a>
  <div class="top-actions"><h2 style="margin:0">${esc(t.title)}</h2>
  ${canModerate ? `<form method="post" action="/t/${t.id}/delete" onsubmit="return confirm('Delete this thread?')"><button class="btn danger" type="submit">Delete Thread</button></form>` : ''}</div>`;
  for (const p of posts) {
    const images = JSON.parse(p.images||'[]');
    const videos = JSON.parse(p.videos||'[]');
    body += `<div class="post"><div class="ph">${p.pfp_url?`<img src="${esc(p.pfp_url)}">`:''}<b>${esc(p.username)}</b>${p.is_owner?'<span class="badge">OWNER</span>':''}<span class="meta">${new Date(p.created_at).toLocaleString()}</span></div>
    <div class="body">${esc(p.body)}</div>
    ${(images.length||videos.length) ? `<div class="media">${images.map(i=>`<img src="${esc(i)}">`).join('')}${videos.map(v=>`<video src="${esc(v)}" controls></video>`).join('')}</div>`:''}
    </div>`;
  }
  if (canReply) {
    body += `<form method="post" action="/t/${t.id}/reply" enctype="multipart/form-data">
    <label>Reply</label><textarea name="body" required></textarea>
    <label>Images (max 5, 1MB each)</label><input type="file" name="images" accept="image/*" multiple>
    <label>Videos (max 2, 5MB each)</label><input type="file" name="videos" accept="video/*" multiple>
    <button class="btn" type="submit">Reply</button></form>`;
  } else if (!user) {
    body += `<div class="notice">Log in to reply to this thread.</div>`;
  } else {
    body += `<div class="notice">Only staff can post in the Board section.</div>`;
  }
  return html(page({ title:t.title, user, body }));
}

async function reply(req, env, user, threadId) {
  const t = await env.DB.prepare('SELECT t.*, c.section FROM threads t JOIN categories c ON c.id=t.category_id WHERE t.id=?').bind(threadId).first();
  if (!t) return html('Not found', null, 404);
  if (!user || (t.section==='board' && !user.is_owner)) return redirect('/login');
  const f = await req.formData();
  const bodyText = (f.get('body')||'').trim();
  if (!bodyText) return redirect(`/t/${threadId}`);
  const { images, videos } = await storeMedia(env, f);
  await env.DB.prepare('INSERT INTO posts (thread_id, user_id, body, images, videos, created_at) VALUES (?,?,?,?,?,?)')
    .bind(threadId, user.id, bodyText, JSON.stringify(images), JSON.stringify(videos), Date.now()).run();
  return redirect(`/t/${threadId}`);
}

async function deleteThread(req, env, user, threadId) {
  const t = await env.DB.prepare('SELECT * FROM threads WHERE id=?').bind(threadId).first();
  if (!t) return redirect('/');
  const isOwnerAcct = user && user.is_owner;
  const isAuthor = user && user.id === t.user_id;
  if (!isOwnerAcct && !isAuthor) return redirect('/login');
  await env.DB.prepare('DELETE FROM posts WHERE thread_id=?').bind(threadId).run();
  await env.DB.prepare('DELETE FROM threads WHERE id=?').bind(threadId).run();
  return redirect(isAuthor && !isOwnerAcct ? '/me/threads' : '/');
}

async function myThreads(req, env, user) {
  if (!user) return redirect('/login');
  const threads = (await env.DB.prepare(`SELECT t.*, c.slug as cslug, c.name as cname,
    (SELECT COUNT(*) FROM posts p WHERE p.thread_id=t.id) as replies
    FROM threads t JOIN categories c ON c.id=t.category_id WHERE t.user_id=? ORDER BY t.created_at DESC`).bind(user.id).all()).results;
  let body = `<h2>My Threads</h2><div class="card">`;
  if (!threads.length) body += `<div class="cat-row"><p class="cat-desc">You haven't posted any threads yet.</p></div>`;
  for (const t of threads) {
    body += `<div class="thread-row"><div><a class="ttl" href="/t/${t.id}">${esc(t.title)}</a><div class="meta">in ${esc(t.cname)} · ${t.replies} repl${t.replies===1?'y':'ies'}</div></div>
    <div class="dots"><span class="dbtn">&#8942;</span><div class="menu">
      <form method="post" action="/t/${t.id}/delete" onsubmit="return confirm('Delete this thread?')"><button type="submit">Delete thread</button></form>
      <a href="/t/${t.id}">View full thread</a>
      <a href="/me/threads">Go back</a>
    </div></div></div>`;
  }
  body += `</div>`;
  return html(page({ title:'My Threads', user, body }));
}

async function settingsRouter(req, env, user) {
  if (!user) return redirect('/login');
  if (req.method === 'GET') return settingsPage(user);
  const f = await req.formData();
  const action = f.get('action');
  if (action === 'profile') {
    const username = (f.get('username')||'').trim();
    if (!username || username.length>24) return settingsPage(user, 'Invalid username.');
    if (username.toLowerCase() !== user.username.toLowerCase()) {
      const exists = await env.DB.prepare('SELECT id FROM users WHERE username_l=?').bind(username.toLowerCase()).first();
      if (exists) return settingsPage(user, 'That username is already taken.');
    }
    await env.DB.prepare('UPDATE users SET username=?, username_l=? WHERE id=?').bind(username, username.toLowerCase(), user.id).run();
    return redirect('/settings');
  }
  if (action === 'pfp') {
    const file = f.get('pfp');
    if (file && file.size) {
      if (file.size > MAX_IMG_BYTES) return settingsPage(user, 'Profile picture must be under 1MB.');
      const buf = await file.arrayBuffer();
      const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
      const mime = file.type || 'image/jpeg';
      const r = await env.DB.prepare('INSERT INTO media (mime, data, created_at) VALUES (?,?,?)').bind(mime, b64, Date.now()).run();
      await env.DB.prepare('UPDATE users SET pfp_url=? WHERE id=?').bind(`/media/${r.meta.last_row_id}`, user.id).run();
    }
    return redirect('/settings');
  }
  if (action === 'color') {
    const color = (f.get('color')||'#7c5cff').slice(0,7);
    await env.DB.prepare('UPDATE users SET theme_color=? WHERE id=?').bind(color, user.id).run();
    return redirect('/settings');
  }
  return redirect('/settings');
}

function settingsPage(user, error, notice) {
  const body = `<h2>Settings</h2>
  ${error?`<div class="error">${esc(error)}</div>`:''}
  ${notice?`<div class="notice">${esc(notice)}</div>`:''}
  <div class="card" style="padding:16px">
    <h3>Edit profile</h3>
    <form method="post" action="/settings"><input type="hidden" name="action" value="profile">
      <label>Username</label><input type="text" name="username" value="${esc(user.username)}" maxlength="24" required>
      <button class="btn" type="submit">Save</button>
    </form>
  </div>
  <div class="card" style="padding:16px">
    <h3>Profile picture</h3>
    ${user.pfp_url?`<img src="${esc(user.pfp_url)}" style="width:60px;height:60px;border-radius:50%;object-fit:cover;margin-bottom:10px;display:block">`:''}
    <form method="post" action="/settings" enctype="multipart/form-data"><input type="hidden" name="action" value="pfp">
      <input type="file" name="pfp" accept="image/*" required>
      <button class="btn" type="submit">Upload</button>
    </form>
  </div>
  <div class="card" style="padding:16px">
    <h3>Site color (just for you)</h3>
    <form method="post" action="/settings"><input type="hidden" name="action" value="color">
      <input type="color" name="color" value="${esc(user.theme_color||'#7c5cff')}" style="height:46px;padding:4px">
      <button class="btn" type="submit">Save color</button>
    </form>
  </div>`;
  return html(page({ title:'Settings', user, body }));
}

async function adminPage(req, env, user) {
  if (!user || !user.is_owner) return redirect('/');
  const users = (await env.DB.prepare('SELECT * FROM users ORDER BY created_at DESC').all()).results;
  let body = `<h2>Admin</h2><div class="card">`;
  for (const u of users) {
    body += `<div class="thread-row"><div><b>${esc(u.username)}</b>${u.is_owner?' <span class="badge">OWNER</span>':''}${u.banned?' <span class="meta">(banned)</span>':''}</div>
    <div>${!u.is_owner ? (u.banned ?
      `<form method="post" action="/admin/unban"><input type="hidden" name="user_id" value="${u.id}"><button class="btn secondary" type="submit">Unban</button></form>` :
      `<form method="post" action="/admin/ban" onsubmit="return confirm('Ban this user? All their posts and threads will be deleted.')"><input type="hidden" name="user_id" value="${u.id}"><button class="btn danger" type="submit">Ban</button></form>`
    ) : ''}</div></div>`;
  }
  body += `</div>`;
  return html(page({ title:'Admin', user, body }));
}

async function adminBan(req, env, user) {
  if (!user || !user.is_owner) return redirect('/');
  const f = await req.formData();
  const uid = +f.get('user_id');
  const target = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(uid).first();
  if (target && !target.is_owner) {
    const threadIds = (await env.DB.prepare('SELECT id FROM threads WHERE user_id=?').bind(uid).all()).results.map(r=>r.id);
    for (const tid of threadIds) await env.DB.prepare('DELETE FROM posts WHERE thread_id=?').bind(tid).run();
    await env.DB.prepare('DELETE FROM threads WHERE user_id=?').bind(uid).run();
    await env.DB.prepare('DELETE FROM posts WHERE user_id=?').bind(uid).run();
    await env.DB.prepare('UPDATE users SET banned=1 WHERE id=?').bind(uid).run();
    await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(uid).run();
  }
  return redirect('/admin');
}

async function adminUnban(req, env, user) {
  if (!user || !user.is_owner) return redirect('/');
  const f = await req.formData();
  const uid = +f.get('user_id');
  await env.DB.prepare('UPDATE users SET banned=0 WHERE id=?').bind(uid).run();
  return redirect('/admin');
}
