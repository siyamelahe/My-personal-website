(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /** Build an element safely (no innerHTML → admin-entered text can never inject markup). */
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const safeHref = (u) => {
    if (!u) return '';
    if (u.startsWith('/')) return u;
    try { const p = new URL(u); return /^https?:$/.test(p.protocol) ? u : ''; } catch { return ''; }
  };
  const icon = (c) => h('i', { class: c });
  const fmtDate = (d) => {
    const t = new Date(d);
    return isNaN(t) ? '' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(r)));

  /* ---------- theme ---------- */
  const root = document.documentElement;
  const setTheme = (t) => {
    root.dataset.theme = t;
    $('#theme i').className = t === 'dark' ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
    $('meta[name=theme-color]').content = t === 'dark' ? '#07070d' : '#f6f6fb';
  };
  try { setTheme(localStorage.getItem('theme') || 'dark'); } catch { setTheme('dark'); }
  $('#theme').addEventListener('click', () => {
    const t = root.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(t);
    try { localStorage.setItem('theme', t); } catch {}
  });

  /* ---------- nav ---------- */
  const nav = $('#nav'), links = $('#links');
  $('#burger').addEventListener('click', () => links.classList.toggle('open'));
  links.addEventListener('click', (e) => e.target.closest('a') && links.classList.remove('open'));
  const sections = $$('main section[id]');
  const progress = $('#progress');
  addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', scrollY > 30);
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.width = (max > 0 ? (scrollY / max) * 100 : 0) + '%';
    let cur = '';
    for (const s of sections) if (s.getBoundingClientRect().top < innerHeight * 0.4) cur = s.id;
    $$('a', links).forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + cur));
  }, { passive: true });
  $('#year').textContent = new Date().getFullYear();

  /* ---------- reveal on scroll + counters ---------- */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      $$('[data-count]', e.target).forEach(count);
      io.unobserve(e.target);
    }
  }, { threshold: 0.12 });
  const observe = (el) => io.observe(el);
  $$('.reveal').forEach((el, i) => { el.style.transitionDelay = Math.min(i % 6, 5) * 70 + 'ms'; observe(el); });

  function count(el) {
    if (el.dataset.done) return;
    el.dataset.done = 1;
    const to = +el.dataset.count || 0, suf = el.dataset.suffix || '', t0 = performance.now(), dur = 1400;
    const tick = (t) => {
      const p = Math.min((t - t0) / dur, 1);
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))) + (p === 1 ? suf : '');
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- spotlight hover on cards ---------- */
  document.addEventListener('pointermove', (e) => {
    const c = e.target.closest?.('.service, .work');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', e.clientX - r.left + 'px');
    c.style.setProperty('--my', e.clientY - r.top + 'px');
  });

  /* ---------- skills tabs ---------- */
  $$('.tab').forEach((b) => b.addEventListener('click', () => {
    $$('.tab').forEach((x) => x.classList.toggle('on', x === b));
    $('#tab-design').hidden = b.dataset.tab !== 'design';
    $('#tab-code').hidden = b.dataset.tab !== 'code';
  }));

  /* ---------- typed roles ---------- */
  function startTyping(words) {
    const el = $('#typed');
    if (!words.length) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = words[0]; return; }
    let w = 0, c = 0, del = false;
    (function loop() {
      const word = words[w];
      el.textContent = word.slice(0, c);
      if (!del && c === word.length) { del = true; return setTimeout(loop, 1600); }
      if (del && c === 0) { del = false; w = (w + 1) % words.length; return setTimeout(loop, 350); }
      c += del ? -1 : 1;
      setTimeout(loop, del ? 40 : 85);
    })();
  }

  /* ---------- profile ---------- */
  function renderProfile(p) {
    $$('[data-p]').forEach((el) => { if (p[el.dataset.p] != null && p[el.dataset.p] !== '') el.textContent = p[el.dataset.p]; });
    document.title = `${p.name} — ${p.role}`;
    $('#initials').textContent = p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    const img = $('#avatar');
    if (p.avatar) img.src = p.avatar;
    img.addEventListener('error', () => img.classList.add('broken'));
    $('#availability').textContent = p.freelance ? 'Available for freelance' : 'Currently booked';
    const cv = $('#cvBtn');
    if (p.cv) cv.href = p.cv; else cv.hidden = true;

    const soc = $('#socials');
    soc.replaceChildren();
    [['linkedin', 'fa-brands fa-linkedin-in'], ['github', 'fa-brands fa-github'], ['facebook', 'fa-brands fa-facebook-f'], ['instagram', 'fa-brands fa-instagram'], ['behance', 'fa-brands fa-behance']]
      .forEach(([k, c]) => { const u = safeHref(p[k]); if (u) soc.append(h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', 'aria-label': k }, icon(c))); });

    const facts = [['Name', p.name], ['Experience', p.experienceYears + ' years'], ['Freelance', p.freelance ? 'Available' : 'Not available'], ['Location', p.address]];
    $('#facts').replaceChildren(...facts.map(([k, v]) => h('li', {}, h('small', { text: k }), h('b', { text: v }))));

    $('#cMail').href = 'mailto:' + p.email;
    $('#cPhone').href = 'tel:' + p.phone.replace(/\s+/g, '');
    $('#cAddress').href = 'https://www.google.com/maps/search/' + encodeURIComponent(p.address);
    $('#cAddress').target = '_blank'; $('#cAddress').rel = 'noopener';

    const set = (id, n) => { const el = $(id); el.dataset.count = n; delete el.dataset.done; if (el.closest('.in')) count(el); };
    set('#stProjects', p.stats.projects); set('#stActivities', p.stats.activities);
    startTyping(p.roles);
  }

  /* ---------- filters helper ---------- */
  function buildFilters(box, items, key, onPick) {
    const cats = [...new Set(items.map((i) => i[key]).filter(Boolean))];
    box.replaceChildren();
    if (cats.length < 2) return;
    ['All', ...cats].forEach((c, i) => {
      const b = h('button', { class: 'f-btn' + (i ? '' : ' on'), type: 'button', text: c });
      b.addEventListener('click', () => { $$('.f-btn', box).forEach((x) => x.classList.toggle('on', x === b)); onPick(i ? c : null); });
      box.append(b);
    });
  }
  const emptyMsg = (t) => h('div', { class: 'empty', text: t });
  const appear = (el) => { el.classList.add('reveal'); requestAnimationFrame(() => observe(el)); };

  /* ---------- works ---------- */
  function renderWorks(all) {
    const list = $('#workList');
    const draw = (cat) => {
      const items = cat ? all.filter((w) => w.category === cat) : all;
      list.replaceChildren(...(items.length ? items.map((w) => {
        const live = safeHref(w.liveUrl), repo = safeHref(w.repoUrl);
        const card = h('article', { class: 'card work' },
          w.featured && h('span', { class: 'badge', text: 'FEATURED' }),
          h('div', { class: 'thumb' }, w.image ? h('img', { src: w.image, alt: w.title, loading: 'lazy' }) : icon('fa-solid fa-laptop-code')),
          h('div', { class: 'body' },
            w.category && h('small', { class: 'eyebrow', text: w.category, style: 'margin:0' }),
            h('h3', { text: w.title }),
            w.description && h('p', { text: w.description }),
            w.tech?.length && h('div', { class: 'tags' }, w.tech.map((t) => h('span', { text: t }))),
            (live || repo) && h('div', { class: 'links2' },
              live && h('a', { href: live, target: '_blank', rel: 'noopener noreferrer' }, icon('fa-solid fa-arrow-up-right-from-square'), 'Live'),
              repo && h('a', { href: repo, target: '_blank', rel: 'noopener noreferrer' }, icon('fa-brands fa-github'), 'Code'))));
        appear(card);
        return card;
      }) : [emptyMsg('No projects yet — check back soon.')]));
    };
    buildFilters($('#workFilters'), all, 'category', draw);
    draw(null);
  }

  /* ---------- activities ---------- */
  function renderActivities(items) {
    const box = $('#activityList');
    box.replaceChildren(...(items.length ? items.map((a) => {
      const link = safeHref(a.link);
      const el = h('article', { class: 'card act' },
        h('div', { class: 'meta' }, a.category && h('span', { class: 'cat', text: a.category }), a.date && h('span', {}, icon('fa-regular fa-calendar'), ' ' + fmtDate(a.date))),
        h('h3', { text: a.title }),
        a.description && h('p', { text: a.description }),
        a.image && h('img', { src: a.image, alt: a.title, loading: 'lazy', 'data-lb': '' }),
        link && h('a', { class: 'more', href: link, target: '_blank', rel: 'noopener noreferrer' }, 'Read more ', icon('fa-solid fa-arrow-right')));
      appear(el);
      return el;
    }) : [emptyMsg('Nothing posted yet.')]));
  }

  /* ---------- gallery + lightbox ---------- */
  let shown = [], lbIndex = 0;
  function renderGallery(all) {
    const box = $('#galleryList');
    const draw = (cat) => {
      shown = cat ? all.filter((g) => g.category === cat) : all;
      box.replaceChildren(...(shown.length ? shown.map((g, i) => {
        const fig = h('figure', { class: 'shot', 'data-i': i }, h('img', { src: g.image, alt: g.caption || 'Gallery photo', loading: 'lazy' }), g.caption && h('figcaption', { text: g.caption }));
        appear(fig);
        return fig;
      }) : [emptyMsg('Photos coming soon.')]));
    };
    buildFilters($('#galleryFilters'), all, 'category', draw);
    draw(null);
  }
  const lb = $('#lightbox');
  function openLb(i) {
    lbIndex = (i + shown.length) % shown.length;
    const g = shown[lbIndex];
    $('#lbImg').src = g.image; $('#lbImg').alt = g.caption || '';
    $('#lbCap').textContent = g.caption || '';
    lb.hidden = false; document.body.style.overflow = 'hidden';
    $$('.lb-nav', lb).forEach((b) => (b.style.display = shown.length > 1 ? '' : 'none'));
  }
  const closeLb = () => { lb.hidden = true; document.body.style.overflow = ''; };
  $('#galleryList').addEventListener('click', (e) => { const s = e.target.closest('.shot'); if (s) openLb(+s.dataset.i); });
  $('#activityList').addEventListener('click', (e) => {
    const img = e.target.closest('img[data-lb]');
    if (img) { shown = [{ image: img.src, caption: img.alt }]; openLb(0); }
  });
  $('.lb-close', lb).addEventListener('click', closeLb);
  $('.lb-prev', lb).addEventListener('click', () => openLb(lbIndex - 1));
  $('.lb-next', lb).addEventListener('click', () => openLb(lbIndex + 1));
  lb.addEventListener('click', (e) => { if (e.target === lb) closeLb(); });
  addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') closeLb();
    if (e.key === 'ArrowLeft') openLb(lbIndex - 1);
    if (e.key === 'ArrowRight') openLb(lbIndex + 1);
  });

  /* ---------- contact form ---------- */
  const form = $('#contactForm'), msg = $('#formMsg'), btn = $('#sendBtn');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.className = 'form-msg'; msg.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    if (!data.name.trim() || !/^\S+@\S+\.\S+$/.test(data.email) || data.message.trim().length < 5) {
      msg.classList.add('err'); msg.textContent = 'Please add your name, a valid email and a short message.'; return;
    }
    btn.disabled = true;
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Something went wrong');
      form.reset(); msg.classList.add('ok'); msg.textContent = "Thanks! Your message is in — I'll reply soon.";
    } catch (err) {
      msg.classList.add('err'); msg.textContent = err.message;
    } finally { btn.disabled = false; }
  });

  /* ---------- boot ---------- */
  get('/api/profile').then(renderProfile).catch(() => startTyping(['Web Designer', 'Frontend Developer']));
  get('/api/works').then(renderWorks).catch(() => ($('#workList').replaceChildren(emptyMsg('Could not load projects.'))));
  get('/api/activities').then(renderActivities).catch(() => ($('#activityList').replaceChildren(emptyMsg('Could not load activities.'))));
  get('/api/gallery').then(renderGallery).catch(() => ($('#galleryList').replaceChildren(emptyMsg('Could not load gallery.'))));
})();
