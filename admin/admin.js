(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);

  /** Safe element builder: all text goes through textContent, never innerHTML. */
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const ico = (c) => h('i', { class: 'fa-solid ' + c });
  const fmt = (d) => { const t = new Date(d); return isNaN(t) ? '' : t.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: d.length > 10 ? '2-digit' : undefined, minute: d.length > 10 ? '2-digit' : undefined }); };

  function toast(text, kind = 'ok') {
    const t = h('div', { class: 'toast ' + kind, text });
    $('#toasts').append(t);
    setTimeout(() => t.remove(), 3500);
  }

  async function api(url, { method = 'GET', json, form } = {}) {
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (json) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(json); }
    if (form) opts.body = form;
    const r = await fetch(url, opts);
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && !url.includes('/auth/login')) { showLogin(); throw new Error('Session expired — please sign in again'); }
    if (!r.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  /* ---------- schemas ---------- */
  const SCHEMAS = {
    activities: {
      title: 'Activities', icon: 'fa-bolt', singular: 'activity',
      fields: [
        { name: 'title', label: 'Title', required: true },
        { name: 'category', label: 'Category', hint: 'e.g. Leadership, Event, Learning', list: 'cats' },
        { name: 'date', label: 'Date', type: 'date' },
        { name: 'description', label: 'Description', type: 'textarea' },
        { name: 'link', label: 'Link (optional)', type: 'url', placeholder: 'https://…' },
        { name: 'image', label: 'Photo', type: 'file' },
        { name: 'published', label: 'Show on website', type: 'check', default: true },
      ],
      card: (i) => ({ title: i.title, sub: i.description, meta: [i.category, i.date && fmt(i.date)] }),
    },
    works: {
      title: 'Works', icon: 'fa-briefcase', singular: 'project',
      fields: [
        { name: 'title', label: 'Project title', required: true },
        { name: 'category', label: 'Category', hint: 'e.g. Frontend, WordPress, UI Design' },
        { name: 'description', label: 'Description', type: 'textarea' },
        { name: 'tech', label: 'Tech stack', hint: 'comma separated: HTML, CSS, React', get: (i) => (i.tech || []).join(', ') },
        { name: 'liveUrl', label: 'Live URL', type: 'url', placeholder: 'https://…' },
        { name: 'repoUrl', label: 'GitHub URL', type: 'url', placeholder: 'https://github.com/…' },
        { name: 'image', label: 'Cover image', type: 'file' },
        { name: 'featured', label: 'Featured (shown first)', type: 'check' },
        { name: 'published', label: 'Show on website', type: 'check', default: true },
      ],
      card: (i) => ({ title: i.title, sub: i.description, meta: [i.category, i.featured && '★ Featured', ...(i.tech || []).slice(0, 3)] }),
    },
    gallery: {
      title: 'Gallery', icon: 'fa-images', singular: 'photo',
      fields: [
        { name: 'images', label: 'Photos', type: 'multi', createOnly: true, required: true },
        { name: 'image', label: 'Replace photo', type: 'file', editOnly: true },
        { name: 'caption', label: 'Caption', hint: 'applies to every photo you upload at once' },
        { name: 'category', label: 'Album / category', hint: 'e.g. Events, Travel, Work' },
        { name: 'published', label: 'Show on website', type: 'check', default: true },
      ],
      card: (i) => ({ title: i.caption || 'Untitled photo', sub: '', meta: [i.category, fmt(i.createdAt)] }),
    },
  };

  /* ---------- views ---------- */
  const state = { view: 'overview' };
  const MENU = [
    ['overview', 'Overview', 'fa-chart-pie'],
    ['activities', 'Activities', 'fa-bolt'],
    ['works', 'Works', 'fa-briefcase'],
    ['gallery', 'Gallery', 'fa-images'],
    ['messages', 'Messages', 'fa-inbox'],
    ['profile', 'Profile', 'fa-user'],
    ['settings', 'Settings', 'fa-gear'],
  ];

  function showLogin() { $('#appView').hidden = true; $('#loginView').hidden = false; }
  function showApp() { $('#loginView').hidden = true; $('#appView').hidden = false; go(state.view); }

  async function drawMenu(unread = 0) {
    $('#menu').replaceChildren(...MENU.map(([k, label, ic]) =>
      h('button', { class: k === state.view ? 'on' : '', onclick: () => { $('#side').classList.remove('open'); go(k); } },
        ico(ic), label, k === 'messages' && unread > 0 && h('span', { class: 'count', text: unread }))));
  }

  async function go(view) {
    state.view = view;
    const v = $('#view');
    $('#title').textContent = MENU.find((m) => m[0] === view)[1];
    $('#topActions').replaceChildren();
    v.replaceChildren(h('p', { class: 'muted', text: 'Loading…' }));
    try {
      const stats = await api('/api/admin/stats');
      drawMenu(stats.unread);
      if (view === 'overview') await viewOverview(v, stats);
      else if (SCHEMAS[view]) await viewCollection(v, view);
      else if (view === 'messages') await viewMessages(v);
      else if (view === 'profile') await viewProfile(v);
      else if (view === 'settings') viewSettings(v);
    } catch (e) { v.replaceChildren(h('div', { class: 'empty' }, ico('fa-triangle-exclamation'), e.message)); }
  }

  async function viewOverview(v, s) {
    const tile = (ic, n, label, to) => h('button', { class: 'stat', onclick: () => go(to) }, ico(ic), h('div', {}, h('b', { text: n }), h('span', { text: label })));
    const msgs = (await api('/api/admin/messages')).slice(0, 4);
    v.replaceChildren(
      h('div', { class: 'stats' },
        tile('fa-briefcase', s.works, 'Works', 'works'), tile('fa-bolt', s.activities, 'Activities', 'activities'),
        tile('fa-images', s.gallery, 'Photos', 'gallery'), tile('fa-inbox', s.unread, 'Unread messages', 'messages')),
      h('div', { class: 'panel' }, h('h3', { text: 'Quick add' }),
        h('div', { class: 'quick' },
          h('button', { class: 'btn primary', onclick: () => openForm('activities') }, ico('fa-plus'), 'New activity'),
          h('button', { class: 'btn primary', onclick: () => openForm('works') }, ico('fa-plus'), 'New work'),
          h('button', { class: 'btn primary', onclick: () => openForm('gallery') }, ico('fa-upload'), 'Upload photos'))),
      h('div', { class: 'panel' }, h('h3', { text: 'Latest messages' }),
        msgs.length ? msgs.map((m) => h('p', {}, h('b', { text: m.name }), ' — ', m.message.slice(0, 90) + (m.message.length > 90 ? '…' : ''))) : h('p', { class: 'muted', text: 'No messages yet.' })));
  }

  async function viewCollection(v, name) {
    const S = SCHEMAS[name];
    const items = await api('/api/admin/' + name);
    $('#topActions').replaceChildren(h('button', { class: 'btn primary', onclick: () => openForm(name) }, ico(name === 'gallery' ? 'fa-upload' : 'fa-plus'), name === 'gallery' ? 'Upload photos' : 'Add ' + S.singular));
    if (!items.length) { v.replaceChildren(h('div', { class: 'empty' }, ico(S.icon), `No ${S.title.toLowerCase()} yet. Add your first ${S.singular}!`)); return; }
    v.replaceChildren(h('div', { class: 'items' }, items.map((it) => {
      const c = S.card(it);
      return h('div', { class: 'item' },
        h('div', { class: 'thumb' }, it.image ? h('img', { src: it.image, alt: '', loading: 'lazy' }) : ico(S.icon)),
        h('div', { class: 'body' },
          h('h3', { text: c.title }), c.sub && h('p', { text: c.sub }),
          h('div', { class: 'meta' }, h('span', { class: 'badge ' + (it.published === false ? 'off' : 'ok'), text: it.published === false ? 'Hidden' : 'Live' }), c.meta.filter(Boolean).map((m) => h('span', { text: m })))),
        h('div', { class: 'actions' },
          h('button', { class: 'btn ghost sm', onclick: () => openForm(name, it) }, ico('fa-pen'), 'Edit'),
          h('button', { class: 'btn ghost sm', onclick: () => quickToggle(name, it) }, ico(it.published === false ? 'fa-eye' : 'fa-eye-slash'), it.published === false ? 'Show' : 'Hide'),
          h('button', { class: 'btn danger sm', onclick: () => del(name, it) }, ico('fa-trash'))));
    })));
  }

  async function quickToggle(name, it) {
    const fd = new FormData(); fd.append('published', String(it.published === false));
    try { await api(`/api/admin/${name}/${it.id}`, { method: 'PUT', form: fd }); go(name); } catch (e) { toast(e.message, 'bad'); }
  }
  async function del(name, it) {
    if (!confirm('Delete this item permanently? This also removes its uploaded image.')) return;
    try { await api(`/api/admin/${name}/${it.id}`, { method: 'DELETE' }); toast('Deleted'); go(name); } catch (e) { toast(e.message, 'bad'); }
  }

  /* ---------- modal form ---------- */
  let modalCtx = null;
  function fieldEl(f, item) {
    const val = item ? (f.get ? f.get(item) : item[f.name]) : f.default;
    if (f.type === 'check') {
      const cb = h('input', { type: 'checkbox', name: f.name });
      cb.checked = val === undefined ? !!f.default : val !== false && !!val;
      return h('label', { class: 'check' }, cb, f.label);
    }
    let input;
    if (f.type === 'textarea') input = h('textarea', { name: f.name, rows: 4 }), input.value = val || '';
    else if (f.type === 'file' || f.type === 'multi') {
      input = h('input', { type: 'file', name: f.name, accept: 'image/*', multiple: f.type === 'multi' });
      const prev = h('div', { class: 'previews' });
      input.addEventListener('change', () => prev.replaceChildren(...[...input.files].slice(0, 20).map((file) => h('img', { src: URL.createObjectURL(file), alt: '' }))));
      const cur = item && item.image && f.type === 'file' ? h('div', { class: 'cur-img' }, h('img', { src: item.image, alt: '' }), 'Current image (choose a file to replace it)') : null;
      return h('label', {}, h('span', {}, f.label, f.hint && h('span', { class: 'hint', text: ' — ' + f.hint })), cur, input, prev);
    } else {
      input = h('input', { name: f.name, type: f.type || 'text', placeholder: f.placeholder || '', maxlength: 200 });
      input.value = val || (f.type === 'date' && !item ? new Date().toISOString().slice(0, 10) : '');
    }
    return h('label', {}, h('span', {}, f.label, f.required && ' *', f.hint && h('span', { class: 'hint', text: ' — ' + f.hint })), input);
  }

  function openForm(name, item) {
    const S = SCHEMAS[name];
    modalCtx = { name, item };
    $('#modalTitle').textContent = item ? `Edit ${S.singular}` : name === 'gallery' ? 'Upload photos' : `New ${S.singular}`;
    $('#modalErr').textContent = '';
    $('#modalFields').replaceChildren(...S.fields.filter((f) => !(f.createOnly && item) && !(f.editOnly && !item)).map((f) => fieldEl(f, item)));
    $('#modal').hidden = false;
    $('#modalFields').querySelector('input:not([type=checkbox]),textarea')?.focus();
  }
  const closeModal = () => { $('#modal').hidden = true; modalCtx = null; };
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalCancel').addEventListener('click', closeModal);
  $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

  $('#modalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!modalCtx) return;
    const { name, item } = modalCtx;
    const S = SCHEMAS[name];
    const fd = new FormData();
    for (const f of S.fields) {
      if ((f.createOnly && item) || (f.editOnly && !item)) continue;
      const el = e.target.elements[f.name];
      if (!el) continue;
      if (f.type === 'check') fd.append(f.name, el.checked ? 'true' : 'false');
      else if (f.type === 'file' || f.type === 'multi') for (const file of el.files) fd.append(f.name, file);
      else fd.append(f.name, el.value);
      if (f.required && f.type !== 'multi' && !el.value.trim()) { $('#modalErr').textContent = `"${f.label}" is required`; return; }
      if (f.type === 'multi' && f.required && !el.files.length) { $('#modalErr').textContent = 'Choose at least one photo'; return; }
    }
    const btn = $('#modalSave'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await api(item ? `/api/admin/${name}/${item.id}` : `/api/admin/${name}`, { method: item ? 'PUT' : 'POST', form: fd });
      closeModal(); toast('Saved ✓'); go(state.view);
    } catch (err) { $('#modalErr').textContent = err.message; }
    finally { btn.disabled = false; btn.textContent = 'Save'; }
  });

  /* ---------- messages ---------- */
  async function viewMessages(v) {
    const msgs = await api('/api/admin/messages');
    if (!msgs.length) { v.replaceChildren(h('div', { class: 'empty' }, ico('fa-inbox'), 'No messages yet. They appear here when visitors use your contact form.')); return; }
    v.replaceChildren(...msgs.map((m) => {
      const d = h('details', { class: 'msg' + (m.read ? '' : ' unread') },
        h('summary', {}, !m.read && h('span', { class: 'dotu' }), h('b', { text: m.name }), h('span', { class: 'muted', text: m.service || '' }), h('span', { class: 'when', text: fmt(m.createdAt) })),
        h('div', { class: 'content' },
          h('div', { class: 'info' }, h('span', { text: m.email }), m.phone && h('span', { text: m.phone })),
          h('div', { class: 'text', text: m.message }),
          h('div', { class: 'actions' },
            h('a', { class: 'btn primary sm', href: 'mailto:' + encodeURIComponent(m.email).replace('%40', '@') + '?subject=' + encodeURIComponent('Re: your message') }, ico('fa-reply'), 'Reply'),
            h('button', { class: 'btn ghost sm', onclick: async () => { await api('/api/admin/messages/' + m.id, { method: 'PATCH', json: { read: !m.read } }); go('messages'); } }, ico('fa-check'), m.read ? 'Mark unread' : 'Mark read'),
            h('button', { class: 'btn danger sm', onclick: async () => { if (confirm('Delete this message?')) { await api('/api/admin/messages/' + m.id, { method: 'DELETE' }); go('messages'); } } }, ico('fa-trash')))));
      d.addEventListener('toggle', async () => { if (d.open && !m.read) { m.read = true; d.classList.remove('unread'); d.querySelector('.dotu')?.remove(); await api('/api/admin/messages/' + m.id, { method: 'PATCH', json: { read: true } }).catch(() => {}); drawMenu((await api('/api/admin/stats')).unread); } });
      return d;
    }));
  }

  /* ---------- profile ---------- */
  const PROFILE_FIELDS = [
    ['name', 'Full name'], ['role', 'Role / headline'],
    ['roles', 'Typing animation roles', 'text', 'comma separated', true],
    ['tagline', 'Hero intro', 'textarea', '', true], ['about', 'About me', 'textarea', '', true],
    ['email', 'Email'], ['phone', 'Phone'], ['address', 'Address'], ['experienceYears', 'Years of experience'],
    ['linkedin', 'LinkedIn URL', 'url'], ['github', 'GitHub URL', 'url'], ['facebook', 'Facebook URL', 'url'], ['instagram', 'Instagram URL', 'url'], ['behance', 'Behance URL', 'url'],
  ];
  async function viewProfile(v) {
    const p = await api('/api/admin/profile');
    const form = h('form', { class: 'panel' },
      h('div', { class: 'form-grid' },
        ...PROFILE_FIELDS.map(([k, label, type, hint, full]) => {
          const inp = type === 'textarea' ? h('textarea', { name: k, rows: 4 }) : h('input', { name: k, type: type || 'text', maxlength: 300 });
          inp.value = p[k] || '';
          return h('label', { class: (full || type === 'textarea') ? 'full' : '' }, h('span', {}, label, hint && h('span', { class: 'hint', text: ' — ' + hint })), inp);
        }),
        h('label', { class: 'check full' }, Object.assign(h('input', { type: 'checkbox', name: 'freelance' }), { checked: !!p.freelance }), 'Available for freelance work'),
        h('label', {}, 'Profile photo', p.avatar && h('img', { class: 'avatar-prev', src: p.avatar, alt: '', onerror: (e) => e.target.remove() }), h('input', { type: 'file', name: 'avatar', accept: 'image/*' })),
        h('label', {}, 'CV / Resume (PDF)', p.cv && h('a', { href: p.cv, target: '_blank', rel: 'noopener', class: 'muted', text: 'Current CV ↗' }), h('input', { type: 'file', name: 'cv', accept: 'application/pdf,.pdf' })),
        h('div', { class: 'full' }, h('p', { class: 'err', id: 'pErr' }), h('button', { class: 'btn primary', type: 'submit' }, ico('fa-floppy-disk'), 'Save profile'))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData();
      for (const [k] of PROFILE_FIELDS) fd.append(k, form.elements[k].value);
      fd.append('freelance', form.elements.freelance.checked ? 'true' : 'false');
      for (const k of ['avatar', 'cv']) if (form.elements[k].files[0]) fd.append(k, form.elements[k].files[0]);
      try { await api('/api/admin/profile', { method: 'PUT', form: fd }); toast('Profile saved ✓'); go('profile'); } catch (err) { $('#pErr').textContent = err.message; }
    });
    v.replaceChildren(form);
  }

  /* ---------- settings ---------- */
  function viewSettings(v) {
    const form = h('form', { class: 'panel', style: 'max-width:520px' },
      h('h3', { text: 'Change login details' }),
      h('div', { class: 'form-grid' },
        h('label', { class: 'full' }, 'New username (optional)', h('input', { name: 'username', autocomplete: 'username' })),
        h('label', { class: 'full' }, 'Current password', h('input', { name: 'current', type: 'password', autocomplete: 'current-password', required: true })),
        h('label', { class: 'full' }, h('span', {}, 'New password', h('span', { class: 'hint', text: ' — at least 8 characters' })), h('input', { name: 'next', type: 'password', autocomplete: 'new-password', minlength: 8, required: true })),
        h('div', { class: 'full' }, h('p', { class: 'err', id: 'sErr' }), h('button', { class: 'btn primary', type: 'submit' }, 'Update'))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const j = Object.fromEntries(new FormData(form));
      try { await api('/api/auth/password', { method: 'POST', json: j }); toast('Updated ✓ (other devices were signed out)'); form.reset(); $('#sErr').textContent = ''; } catch (err) { $('#sErr').textContent = err.message; }
    });
    v.replaceChildren(form);
  }

  /* ---------- auth + boot ---------- */
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginErr').textContent = '';
    try { await api('/api/auth/login', { method: 'POST', json: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); showApp(); }
    catch (err) { $('#loginErr').textContent = err.message; }
  });
  $('#logout').addEventListener('click', async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); showLogin(); });
  $('#menuBtn').addEventListener('click', () => $('#side').classList.toggle('open'));

  api('/api/auth/me').then(showApp).catch(showLogin);
})();
