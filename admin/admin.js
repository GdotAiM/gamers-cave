/* Gamers Cave admin: magic-link login, then edit details, games, combos, membership, tournaments and photos.
   Talks to Supabase with the public (publishable) key; row-level security + the gc_admins table decide who may write. */
(() => {
  'use strict';
  const C = window.GC_SUPABASE;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const MAX_PX = 1600, MAX_BYTES = 5 * 1024 * 1024;
  const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
  const PUBLIC_BASE = C.url + '/storage/v1/object/public/' + C.bucket + '/';

  const sb = window.supabase.createClient(C.url, C.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'gc-admin-auth' }
  });

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
  const money = v => v === null || v === undefined ? '' : 'R' + Number(v);
  const lines = v => String(v || '').split('\n').map(s => s.trim()).filter(Boolean);

  // ---------- views & toasts ----------
  const views = ['loading', 'login', 'sent', 'denied', 'app'];
  const show = v => { views.forEach(n => { $('#v-' + n).hidden = n !== v; }); $('#signout').hidden = !(v === 'app' || v === 'denied'); };
  const toastEl = $('#toast'); let toastT;
  function toast(kind, text, keep) {
    clearTimeout(toastT);
    toastEl.className = 'toast ' + kind; toastEl.textContent = text; toastEl.hidden = !text;
    if (text && kind !== 'err' && !keep) toastT = setTimeout(() => { toastEl.hidden = true; }, 4500);
  }
  const errText = e => {
    const m = (e && (e.message || e.error_description)) || '';
    if (/row-level security|permission denied|not authorized|Unauthorized/i.test(m)) return 'You are not allowed to make this change.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'No connection. Check your internet and try again.';
    if (/mime type|not supported/i.test(m)) return 'That file type is not allowed. Use a photo (JPG, PNG or WebP).';
    if (/exceeded the maximum|too large|Payload too large/i.test(m)) return 'That photo is too large (max 5 MB).';
    if (/violates check constraint/i.test(m)) return 'One of the values is not valid. Check the fields and try again.';
    return m || 'Something went wrong. Please try again.';
  };
  const busy = (btn, on, label) => { if (!btn) return; if (!btn.dataset.label) btn.dataset.label = btn.textContent; btn.disabled = on; btn.textContent = on ? (label || 'Saving…') : btn.dataset.label; };

  // ---------- auth ----------
  let routedFor = null;
  async function route(session) {
    if (!session) { routedFor = null; show('login'); return; }
    if (routedFor === session.user.id) return; routedFor = session.user.id;
    show('loading');
    const { data, error } = await sb.from('gc_admins').select('user_id').eq('user_id', session.user.id).maybeSingle();
    if (error) { toast('err', 'Could not check your access: ' + errText(error), true); routedFor = null; show('login'); return; }
    if (!data) { $('#denied-email').textContent = session.user.email || 'this account'; show('denied'); return; }
    $('#who').textContent = session.user.email || 'admin';
    show('app');
    loadAll();
  }

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#email').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('err', 'Please enter a valid email address.'); $('#email').focus(); return; }
    const btn = $('#login-btn'); busy(btn, true, 'Sending…'); toast('info', '');
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: REDIRECT, shouldCreateUser: false } });
    busy(btn, false);
    if (error) {
      const m = /signups? not allowed|otp_disabled|not found/i.test(error.message || '') ? "That email isn't set up for this site. Ask Hilda to add you." : /rate|seconds|too many/i.test(error.message || '') ? 'Too many tries. Wait a minute, then try again.' : errText(error);
      toast('err', m); return;
    }
    toast('info', ''); $('#sent-to').textContent = email; show('sent');
  });
  $('#sent-back').addEventListener('click', () => { toast('info', ''); show('login'); $('#email').focus(); });
  const signOut = async () => { routedFor = null; await sb.auth.signOut(); toast('info', ''); show('login'); };
  $('#signout').addEventListener('click', signOut); $('#denied-out').addEventListener('click', signOut);

  // ---------- tabs ----------
  const tabs = $$('.tabs [role=tab]');
  function selectTab(tab, focus) {
    tabs.forEach(t => { const on = t === tab; t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
    if (focus) tab.focus();
    try { history.replaceState(null, '', location.pathname + '#' + tab.id.replace('tab-', '')); } catch (e) {}
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t));
    t.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); selectTab(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });
  function tabFromHash() { const h = location.hash.replace('#', ''); const t = tabs.find(x => x.id === 'tab-' + h); if (t) selectTab(t); }

  // ---------- data ----------
  const D = { settings: null, games: [], combos: [], membership: null, tournaments: [], photos: [], registrations: [] };
  async function loadAll() {
    const res = await Promise.all([
      sb.from('gc_settings').select('*').eq('id', 1).maybeSingle(),
      sb.from('gc_games').select('*').order('sort_order').order('created_at'),
      sb.from('gc_combos').select('*').order('sort_order').order('created_at'),
      sb.from('gc_membership').select('*').eq('id', 1).maybeSingle(),
      sb.from('gc_tournaments').select('*').order('sort_order').order('created_at'),
      sb.from('gc_photos').select('*').order('sort_order').order('created_at'),
      sb.from('gc_registrations').select('*').order('created_at')
    ]);
    const bad = res.find(r => r.error);
    if (res.slice(0, 6).find(r => r.error)) { toast('err', 'Could not load the data: ' + errText(res.slice(0, 6).find(r => r.error).error), true); return; }
    if (res[6].error) toast('err', 'Could not load registrations: ' + errText(res[6].error), true);
    D.settings = res[0].data; D.games = res[1].data || []; D.combos = res[2].data || [];
    D.membership = res[3].data; D.tournaments = res[4].data || []; D.photos = res[5].data || []; D.registrations = res[6].data || [];
    fillSettings(); renderGames(); renderCombos(); fillMembership(); renderTournaments(); renderPhotos();
    tabFromHash();
  }

  // ---------- details ----------
  function fillSettings() {
    const s = D.settings; if (!s) return;
    const L = s.address_lines || [];
    $('#s-tagline').value = s.tagline || '';
    $('#s-addr1').value = L[0] || ''; $('#s-addr2').value = L[1] || ''; $('#s-addr3').value = L[2] || '';
    $('#s-map').value = s.map_query || '';
    $('#s-htime').value = s.hours_time || ''; $('#s-hdays').value = s.hours_days || ''; $('#s-hours').value = s.hours || '';
    $('#s-wa').value = s.whatsapp || ''; $('#s-phone').value = s.phone_display || '';
    $('#s-socials').value = s.socials || ''; $('#s-age').value = s.age_policy || '';
    $('#s-points').value = s.points_note || '';
    $('#s-ps').value = s.playstation_stations ?? ''; $('#s-console').value = s.console || ''; $('#s-tv').value = s.tv_stations ?? '';
    $('#s-mprice').value = s.mission_price ?? ''; $('#s-mpoints').value = s.mission_points ?? '';
    $('#s-mgames').value = (s.mission_games || []).join('\n');
    $('#s-ann').value = s.announcement || ''; $('#s-ann-on').checked = !!s.announcement_enabled;
  }
  $('#f-settings').addEventListener('submit', async e => {
    e.preventDefault();
    const wa = $('#s-wa').value.replace(/[\s+()-]/g, '');
    if (!/^[0-9]{8,15}$/.test(wa)) { toast('err', 'WhatsApp number must be digits with the country code, e.g. 27685330489.'); $('#s-wa').focus(); return; }
    const tagline = $('#s-tagline').value.trim();
    if (!tagline) { toast('err', 'Tagline cannot be empty.'); return; }
    const addrLines = [$('#s-addr1').value, $('#s-addr2').value, $('#s-addr3').value].map(s => s.trim()).filter(Boolean);
    if (!addrLines.length) { toast('err', 'Address cannot be empty.'); return; }
    const mp = num($('#s-mprice').value), mpts = num($('#s-mpoints').value);
    if (mp === null || mp < 0 || mpts === null || mpts < 0) { toast('err', 'Mission Gaming price and points must be 0 or more.'); return; }
    const intOrNull = v => (v === '' ? null : Math.max(0, parseInt(v, 10) || 0));
    const row = {
      tagline, address_lines: addrLines, address: addrLines.join(', '),
      map_query: $('#s-map').value.trim() || addrLines.join(' '),
      hours_time: $('#s-htime').value.trim(), hours_days: $('#s-hdays').value.trim(), hours: $('#s-hours').value.trim(),
      whatsapp: wa, phone_display: $('#s-phone').value.trim(),
      socials: $('#s-socials').value.trim() || null, age_policy: $('#s-age').value.trim() || null,
      points_note: $('#s-points').value.trim() || null,
      playstation_stations: intOrNull($('#s-ps').value), console: $('#s-console').value.trim() || null, tv_stations: intOrNull($('#s-tv').value),
      mission_price: mp, mission_points: mpts, mission_games: lines($('#s-mgames').value),
      announcement: $('#s-ann').value.trim() || null, announcement_enabled: $('#s-ann-on').checked
    };
    if (!row.hours_time) { toast('err', 'Opening hours time cannot be empty.'); return; }
    if (row.announcement_enabled && !row.announcement) { toast('err', 'Write a banner message, or untick "Show the banner".'); return; }
    const btn = $('#s-save'); busy(btn, true);
    const { data, error } = await sb.from('gc_settings').update(row).eq('id', 1).select().maybeSingle();
    busy(btn, false);
    if (error || !data) { toast('err', 'Could not save details: ' + (error ? errText(error) : 'no change was saved.'), true); return; }
    D.settings = data; fillSettings(); toast('ok', 'Details saved. The website is updated.');
  });

  // ---------- generic list helpers ----------
  function moveButtons(i, n, kind) {
    return '<button type="button" class="icon" data-act="up" data-kind="' + kind + '" data-i="' + i + '" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="icon" data-act="down" data-kind="' + kind + '" data-i="' + i + '" aria-label="Move down"' + (i === n - 1 ? ' disabled' : '') + '>↓</button>';
  }
  async function reorder(table, list, i, dir, reload) {
    const j = i + dir; if (j < 0 || j >= list.length) return;
    const arr = list.slice(); const [x] = arr.splice(i, 1); arr.splice(j, 0, x);
    const updates = arr.map((r, k) => ({ id: r.id, sort_order: (k + 1) * 10 })).filter((u, k) => arr[k].sort_order !== u.sort_order);
    for (const u of updates) {
      const { error } = await sb.from(table).update({ sort_order: u.sort_order }).eq('id', u.id);
      if (error) { toast('err', 'Could not change the order: ' + errText(error), true); break; }
    }
    await reload(); toast('ok', 'Order saved.');
  }
  async function reloadTable(table, key, render) {
    const { data, error } = await sb.from(table).select('*').order('sort_order').order('created_at');
    if (error) { toast('err', 'Could not reload: ' + errText(error), true); return; }
    D[key] = data || []; render();
  }
  const reloadGames = () => reloadTable('gc_games', 'games', renderGames);
  const reloadCombos = () => reloadTable('gc_combos', 'combos', renderCombos);
  const reloadTournaments = () => reloadTable('gc_tournaments', 'tournaments', renderTournaments);
  const reloadPhotos = () => reloadTable('gc_photos', 'photos', renderPhotos);
  const nextSort = list => (list.length ? Math.max(...list.map(r => r.sort_order)) + 10 : 10);

  // ---------- games ----------
  const CATS = { quick: 'Quick game', mission: 'Mission', racing: 'Racing' };
  function renderGames() {
    $('#g-list').innerHTML = D.games.map((g, i) => '<li class="item' + (g.published ? '' : ' off') + '">' +
      '<div class="item-main"><h3>' + esc(g.title) + (g.provisional ? '<span class="star">*</span>' : '') + '</h3>' +
      '<p class="meta">' + esc(g.unit_label || CATS[g.category] || g.category) + (g.tag ? ' · ' + esc(g.tag) : '') + (g.provisional ? ' · Provisional' : '') + '</p>' +
      (g.published ? '' : '<span class="badge">Hidden</span>') + '</div>' +
      '<div class="item-price"><b>' + money(g.price) + '</b><span>' + (g.points == null ? '' : Number(g.points) + ' pts') + '</span></div>' +
      '<div class="acts">' + moveButtons(i, D.games.length, 'games') +
      '<button type="button" data-act="edit" data-kind="games" data-i="' + i + '">Edit</button>' +
      '<button type="button" data-act="toggle" data-kind="games" data-i="' + i + '">' + (g.published ? 'Hide' : 'Show') + '</button>' +
      '<button type="button" class="del" data-act="del" data-kind="games" data-i="' + i + '">Delete</button></div></li>').join('') || '<li class="muted">No games yet.</li>';
  }
  function gameForm(g) {
    g = g || { title: '', category: 'quick', price: '', points: '', unit_label: '', tag: '', provisional: false, published: true };
    const f = $('#g-form');
    f.dataset.id = g.id || '';
    f.innerHTML = '<h3>' + (g.id ? 'Edit game' : 'Add game') + '</h3>' +
      '<label for="gf-title">Title</label><input id="gf-title" maxlength="80" value="' + esc(g.title) + '">' +
      '<div class="row2"><div><label for="gf-cat">Category (filter)</label><select id="gf-cat">' +
      Object.keys(CATS).map(k => '<option value="' + k + '"' + (g.category === k ? ' selected' : '') + '>' + (k === 'quick' ? 'Quick games' : CATS[k]) + '</option>').join('') + '</select></div>' +
      '<div><label for="gf-unit">Unit label <span class="opt">(optional, e.g. Session)</span></label><input id="gf-unit" maxlength="30" value="' + esc(g.unit_label || '') + '"></div></div>' +
      '<div class="row2"><div><label for="gf-price">Price (R)</label><input id="gf-price" type="number" min="0" step="0.5" inputmode="decimal" value="' + esc(g.price) + '"></div>' +
      '<div><label for="gf-points">Points</label><input id="gf-points" type="number" min="0" step="0.1" inputmode="decimal" value="' + esc(g.points ?? '') + '"></div></div>' +
      '<label for="gf-tag">Tag <span class="opt">(e.g. Fighting, Football)</span></label><input id="gf-tag" maxlength="40" value="' + esc(g.tag || '') + '">' +
      '<label class="check"><input type="checkbox" id="gf-prov"' + (g.provisional ? ' checked' : '') + '> Provisional price (shows *)</label>' +
      '<label class="check"><input type="checkbox" id="gf-pub"' + (g.published ? ' checked' : '') + '> Show on the website</label>' +
      '<div class="form-acts"><button class="primary" type="submit">Save game</button><button class="ghost" type="button" data-cancel="g-form">Cancel</button></div>';
    f.hidden = false; $('#gf-title').focus(); f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  $('#g-add').addEventListener('click', () => gameForm(null));
  $('#g-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, id = f.dataset.id;
    const title = $('#gf-title').value.trim(), price = num($('#gf-price').value), points = num($('#gf-points').value);
    if (!title) { toast('err', 'Enter a title.'); $('#gf-title').focus(); return; }
    if (price === null || price < 0) { toast('err', 'Enter a price of 0 or more.'); $('#gf-price').focus(); return; }
    if (points !== null && points < 0) { toast('err', 'Points must be 0 or more.'); return; }
    const row = { title, category: $('#gf-cat').value, price, points, unit_label: $('#gf-unit').value.trim() || null, tag: $('#gf-tag').value.trim() || null, provisional: $('#gf-prov').checked, published: $('#gf-pub').checked };
    const btn = f.querySelector('button[type=submit]'); busy(btn, true);
    let error;
    if (id) ({ error } = await sb.from('gc_games').update(row).eq('id', id));
    else ({ error } = await sb.from('gc_games').insert({ ...row, sort_order: nextSort(D.games) }));
    busy(btn, false);
    if (error) { toast('err', 'Could not save the game: ' + errText(error), true); return; }
    f.hidden = true; await reloadGames(); toast('ok', (id ? 'Saved ' : 'Added ') + title + '.');
  });

  // ---------- combos ----------
  function renderCombos() {
    $('#c-list').innerHTML = D.combos.map((c, i) => '<li class="item' + (c.published ? '' : ' off') + '">' +
      '<div class="item-main"><h3>' + esc(c.name) + '</h3><p class="meta">' + esc(c.description || '') + '</p>' + (c.published ? '' : '<span class="badge">Hidden</span>') + '</div>' +
      '<div class="item-price"><b>' + money(c.snack_price) + '</b><span>snack</span><b>' + money(c.drink_price) + '</b><span>drink</span></div>' +
      '<div class="acts">' + moveButtons(i, D.combos.length, 'combos') +
      '<button type="button" data-act="edit" data-kind="combos" data-i="' + i + '">Edit</button>' +
      '<button type="button" data-act="toggle" data-kind="combos" data-i="' + i + '">' + (c.published ? 'Hide' : 'Show') + '</button>' +
      '<button type="button" class="del" data-act="del" data-kind="combos" data-i="' + i + '">Delete</button></div></li>').join('') || '<li class="muted">No combos yet.</li>';
  }
  function comboForm(c) {
    c = c || { name: '', description: '', snack_price: '', drink_price: '', published: true };
    const f = $('#c-form'); f.dataset.id = c.id || '';
    f.innerHTML = '<h3>' + (c.id ? 'Edit combo' : 'Add combo') + '</h3>' +
      '<label for="cf-name">Name</label><input id="cf-name" maxlength="80" value="' + esc(c.name) + '">' +
      '<label for="cf-desc">What it includes</label><input id="cf-desc" maxlength="200" value="' + esc(c.description || '') + '">' +
      '<div class="row2"><div><label for="cf-snack">Price with Doritos (R)</label><input id="cf-snack" type="number" min="0" step="0.5" inputmode="decimal" value="' + esc(c.snack_price) + '"></div>' +
      '<div><label for="cf-drink">Price with Switch Energy Drink (R)</label><input id="cf-drink" type="number" min="0" step="0.5" inputmode="decimal" value="' + esc(c.drink_price) + '"></div></div>' +
      '<label class="check"><input type="checkbox" id="cf-pub"' + (c.published ? ' checked' : '') + '> Show on the website</label>' +
      '<div class="form-acts"><button class="primary" type="submit">Save combo</button><button class="ghost" type="button" data-cancel="c-form">Cancel</button></div>';
    f.hidden = false; $('#cf-name').focus(); f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  $('#c-add').addEventListener('click', () => comboForm(null));
  $('#c-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, id = f.dataset.id;
    const name = $('#cf-name').value.trim(), sp = num($('#cf-snack').value), dp = num($('#cf-drink').value);
    if (!name) { toast('err', 'Enter a name.'); return; }
    if (sp === null || sp < 0 || dp === null || dp < 0) { toast('err', 'Enter both prices (0 or more).'); return; }
    const row = { name, description: $('#cf-desc').value.trim() || null, snack_price: sp, drink_price: dp, published: $('#cf-pub').checked };
    const btn = f.querySelector('button[type=submit]'); busy(btn, true);
    let error;
    if (id) ({ error } = await sb.from('gc_combos').update(row).eq('id', id));
    else ({ error } = await sb.from('gc_combos').insert({ ...row, sort_order: nextSort(D.combos) }));
    busy(btn, false);
    if (error) { toast('err', 'Could not save the combo: ' + errText(error), true); return; }
    f.hidden = true; await reloadCombos(); toast('ok', (id ? 'Saved ' : 'Added ') + name + '.');
  });

  // ---------- membership ----------
  function fillMembership() {
    const m = D.membership; if (!m) return;
    $('#m-name').value = m.name || ''; $('#m-price').value = m.price ?? ''; $('#m-period').value = m.period || 'month';
    $('#m-rules').value = (m.rules || []).join('\n');
  }
  $('#f-member').addEventListener('submit', async e => {
    e.preventDefault();
    const price = num($('#m-price').value), name = $('#m-name').value.trim(), rules = lines($('#m-rules').value);
    if (!name) { toast('err', 'Enter the membership name.'); return; }
    if (price === null || price < 0) { toast('err', 'Enter a price of 0 or more.'); return; }
    if (!rules.length) { toast('err', 'Add at least one rule.'); return; }
    const btn = $('#m-save'); busy(btn, true);
    const { data, error } = await sb.from('gc_membership').update({ name, price, period: $('#m-period').value.trim() || 'month', rules }).eq('id', 1).select().maybeSingle();
    busy(btn, false);
    if (error || !data) { toast('err', 'Could not save membership: ' + (error ? errText(error) : 'no change was saved.'), true); return; }
    D.membership = data; fillMembership(); toast('ok', 'Membership saved. The website is updated.');
  });

  // ---------- tournaments ----------
  const fmtWhen = iso => { if (!iso) return ''; try { return new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' SAST'; } catch (e) { return ''; } };
  // datetime-local <-> ISO, always in SAST (UTC+2, no daylight saving)
  const toLocalInput = iso => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 2 * 3600e3); return d.toISOString().slice(0, 16); };
  const fromLocalInput = v => (v ? new Date(v + ':00+02:00').toISOString() : null);
  const fmtDay = d => { if (!d) return ''; try { return new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d + 'T12:00:00+02:00')); } catch (e) { return d; } };
  const fmtShort = iso => { try { return new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' SAST'; } catch (e) { return ''; } };
  const regsFor = tid => D.registrations.filter(r => r.tournament_id === tid);
  const waDigits = p => String(p || '').replace(/[^0-9]/g, '');
  function regState(t) {
    if (t.status === 'closed' || t.registration_open === false) return 'closed';
    if (t.starts_at && Date.now() >= new Date(t.starts_at).getTime()) return 'closed';
    return 'open';
  }
  function renderTournaments() {
    $('#t-list').innerHTML = D.tournaments.map((t, i) => {
      const regs = regsFor(t.id), active = regs.filter(r => r.status === 'registered').length, max = t.max_players || 8;
      const when = t.starts_at ? fmtWhen(t.starts_at) : (t.event_date ? fmtDay(t.event_date) + ' · start time not set' : '');
      return '<li class="item tour-admin' + (t.published ? '' : ' off') + '">' +
      '<div class="item-main"><h3>' + esc(t.title) + '</h3><p class="meta">' + [t.game, t.format, when, t.entry_fee != null ? 'Entry ' + money(t.entry_fee) : 'Entry fee not set', t.prize ? 'Prize: ' + t.prize : 'Prize not set'].filter(Boolean).map(esc).join(' · ') + '</p>' +
      '<span class="badge' + (t.status === 'closed' ? ' closed' : '') + '">' + (t.status === 'closed' ? 'Closed' : 'Upcoming') + '</span>' + (t.published ? '' : ' <span class="badge">Hidden</span>') +
      ' <span class="badge' + (regState(t) === 'closed' ? ' closed' : '') + '">' + (regState(t) === 'closed' ? 'Registration closed' : 'Registration open') + '</span>' +
      ' <span class="badge">' + active + ' of ' + max + ' registered</span></div>' +
      '<div class="acts t-acts">' + moveButtons(i, D.tournaments.length, 'tournaments') +
      '<button type="button" data-act="edit" data-kind="tournaments" data-i="' + i + '">Edit</button>' +
      '<button type="button" data-act="regtoggle" data-kind="tournaments" data-i="' + i + '">' + (t.registration_open === false ? 'Open registration' : 'Close registration') + '</button>' +
      '<button type="button" data-act="close" data-kind="tournaments" data-i="' + i + '">' + (t.status === 'closed' ? 'Reopen' : 'Close') + '</button>' +
      '<button type="button" data-act="toggle" data-kind="tournaments" data-i="' + i + '">' + (t.published ? 'Hide' : 'Publish') + '</button>' +
      '<button type="button" class="del" data-act="del" data-kind="tournaments" data-i="' + i + '">Delete</button></div>' +
      '<div class="regs"><div class="regs-head"><h4>Registrations (' + regs.length + ')</h4>' +
      '<button type="button" class="ghost small-btn" data-act="csv" data-kind="tournaments" data-i="' + i + '"' + (regs.length ? '' : ' disabled') + '>Export CSV</button></div>' +
      (regs.length ? '<ul class="reg-list">' + regs.map(r => '<li class="reg' + (r.status !== 'registered' ? ' off' : '') + '">' +
        '<div class="reg-main"><b>' + esc(r.player_name) + '</b>' + (r.gamer_tag ? ' <span class="meta">(' + esc(r.gamer_tag) + ')</span>' : '') +
        '<div class="meta"><a href="https://wa.me/' + esc(waDigits(r.whatsapp)) + '" target="_blank" rel="noopener">' + esc(r.whatsapp) + '</a> · ' + esc(fmtShort(r.created_at)) + (r.status !== 'registered' ? ' · ' + esc(r.status) : '') + '</div></div>' +
        '<div class="reg-acts">' +
        (r.status === 'cancelled' ? '<button type="button" data-reg="restore" data-id="' + esc(r.id) + '">Restore</button>' : '<button type="button" data-reg="cancel" data-id="' + esc(r.id) + '">Mark cancelled</button>') +
        '<button type="button" class="del" data-reg="delete" data-id="' + esc(r.id) + '">Delete</button></div></li>').join('') + '</ul>'
        : '<p class="muted small">No registrations yet.</p>') + '</div></li>';
    }).join('') || '<li class="muted">No tournaments yet. The website shows "coming soon".</li>';
  }
  async function reloadRegistrations() {
    const { data, error } = await sb.from('gc_registrations').select('*').order('created_at');
    if (error) { toast('err', 'Could not reload registrations: ' + errText(error), true); return; }
    D.registrations = data || []; renderTournaments();
  }
  function exportCsv(t) {
    const regs = regsFor(t.id);
    const cell = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) || /^[=+\-@]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = [['Spot', 'Name', 'Gamer tag', 'WhatsApp', 'Status', 'Registered at (SAST)', 'Consent']];
    let spot = 0;
    regs.forEach(r => { if (r.status === 'registered') spot++; rows.push([r.status === 'registered' ? spot : '', r.player_name, r.gamer_tag || '', r.whatsapp, r.status, fmtShort(r.created_at), r.consent ? 'yes' : 'no']); });
    const csv = '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = (t.title || 'tournament').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-registrations.csv';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('ok', 'CSV exported.');
  }
  function tourForm(t) {
    t = t || { title: '', game: '', starts_at: null, entry_fee: null, prize: '', status: 'upcoming', published: false, event_date: null, format: '', max_players: 8, registration_open: true };
    const f = $('#t-form'); f.dataset.id = t.id || '';
    f.innerHTML = '<h3>' + (t.id ? 'Edit tournament' : 'Add tournament') + '</h3>' +
      '<label for="tf-title">Title</label><input id="tf-title" maxlength="120" value="' + esc(t.title) + '">' +
      '<div class="row2"><div><label for="tf-game">Game</label><input id="tf-game" maxlength="80" value="' + esc(t.game || '') + '"></div>' +
      '<div><label for="tf-when">Date and time (SAST)</label><input id="tf-when" type="datetime-local" value="' + toLocalInput(t.starts_at) + '"></div></div>' +
      '<div class="row2"><div><label for="tf-fee">Entry fee (R)</label><input id="tf-fee" type="number" min="0" step="1" inputmode="decimal" value="' + esc(t.entry_fee ?? '') + '"></div>' +
      '<div><label for="tf-prize">Prize</label><input id="tf-prize" maxlength="200" value="' + esc(t.prize || '') + '"></div></div>' +
      '<div class="row2"><div><label for="tf-date">Date <span class="opt">(if no start time yet)</span></label><input id="tf-date" type="date" value="' + esc(t.event_date || '') + '"></div>' +
      '<div><label for="tf-format">Format <span class="opt">(e.g. 8 players, knockout)</span></label><input id="tf-format" maxlength="60" value="' + esc(t.format || '') + '"></div></div>' +
      '<div class="row2"><div><label for="tf-max">Max players</label><input id="tf-max" type="number" min="1" max="256" step="1" inputmode="numeric" value="' + esc(t.max_players || 8) + '"></div>' +
      '<div><label class="check" style="margin-top:34px"><input type="checkbox" id="tf-regopen"' + (t.registration_open === false ? '' : ' checked') + '> Registration open</label></div></div>' +
      '<label for="tf-status">Status</label><select id="tf-status"><option value="upcoming"' + (t.status !== 'closed' ? ' selected' : '') + '>Upcoming</option><option value="closed"' + (t.status === 'closed' ? ' selected' : '') + '>Closed</option></select>' +
      '<label class="check"><input type="checkbox" id="tf-pub"' + (t.published ? ' checked' : '') + '> Show on the website</label>' +
      '<div class="form-acts"><button class="primary" type="submit">Save tournament</button><button class="ghost" type="button" data-cancel="t-form">Cancel</button></div>';
    f.hidden = false; $('#tf-title').focus(); f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  $('#t-add').addEventListener('click', () => tourForm(null));
  $('#t-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, id = f.dataset.id;
    const title = $('#tf-title').value.trim(), fee = num($('#tf-fee').value);
    if (!title) { toast('err', 'Enter a title.'); return; }
    if (fee !== null && fee < 0) { toast('err', 'Entry fee must be 0 or more.'); return; }
    const maxP = parseInt($('#tf-max').value, 10);
    if (!(maxP >= 1 && maxP <= 256)) { toast('err', 'Max players must be between 1 and 256.'); return; }
    const starts = fromLocalInput($('#tf-when').value);
    const row = { title, game: $('#tf-game').value.trim() || null, starts_at: starts, entry_fee: fee, prize: $('#tf-prize').value.trim() || null, status: $('#tf-status').value, published: $('#tf-pub').checked,
      event_date: starts ? new Date(new Date(starts).getTime() + 2 * 3600e3).toISOString().slice(0, 10) : ($('#tf-date').value || null), format: $('#tf-format').value.trim() || null, max_players: maxP, registration_open: $('#tf-regopen').checked };
    const btn = f.querySelector('button[type=submit]'); busy(btn, true);
    let error;
    if (id) ({ error } = await sb.from('gc_tournaments').update(row).eq('id', id));
    else ({ error } = await sb.from('gc_tournaments').insert({ ...row, sort_order: nextSort(D.tournaments) }));
    busy(btn, false);
    if (error) { toast('err', 'Could not save the tournament: ' + errText(error), true); return; }
    f.hidden = true; await reloadTournaments(); toast('ok', (id ? 'Saved ' : 'Added ') + title + '.');
  });

  // ---------- photos ----------
  const photoSrc = p => /^https?:\/\//i.test(p) ? p : p.indexOf('local:') === 0 ? '../' + p.slice(6) : PUBLIC_BASE + p.split('/').map(encodeURIComponent).join('/');
  function renderPhotos() {
    $('#ph-list').innerHTML = D.photos.map((p, i) => '<li class="item photo' + (p.published ? '' : ' off') + '">' +
      '<img src="' + esc(photoSrc(p.image_path)) + '" alt="" loading="lazy">' +
      '<div class="item-main"><label class="sr" for="pc-' + i + '">Caption</label><input id="pc-' + i + '" data-ph="caption" data-i="' + i + '" maxlength="160" value="' + esc(p.caption || '') + '" placeholder="Caption">' +
      '<label class="sr" for="pa-' + i + '">Alt text</label><input id="pa-' + i + '" data-ph="alt" data-i="' + i + '" maxlength="300" value="' + esc(p.alt || '') + '" placeholder="Alt text">' +
      (p.published ? '' : '<span class="badge">Hidden</span>') + '</div>' +
      '<div class="acts">' + moveButtons(i, D.photos.length, 'photos') +
      '<button type="button" data-act="save" data-kind="photos" data-i="' + i + '">Save text</button>' +
      '<button type="button" data-act="toggle" data-kind="photos" data-i="' + i + '">' + (p.published ? 'Hide' : 'Show') + '</button>' +
      '<button type="button" class="del" data-act="del" data-kind="photos" data-i="' + i + '">Delete</button></div></li>').join('') || '<li class="muted">No photos yet.</li>';
  }

  async function toBitmap(file) {
    if ('createImageBitmap' in window) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* fall through */ } }
    return await new Promise((res, rej) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => rej(new Error('That file could not be read as a photo.')); i.src = u; });
  }
  async function compress(file) {
    const bmp = await toBitmap(file), w0 = bmp.width, h0 = bmp.height, k = Math.min(1, MAX_PX / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d'); ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    let b = await new Promise(r => cv.toBlob(r, 'image/webp', 0.82)), ext = 'webp';
    if (!b || b.type !== 'image/webp') { b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85)); ext = 'jpg'; }
    if (b && b.size > MAX_BYTES) b = await new Promise(r => cv.toBlob(r, b.type, 0.6));
    if (!b || b.size > MAX_BYTES) throw new Error('That photo is still too large after shrinking. Try a different one.');
    return { blob: b, ext, width: w, height: h };
  }
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

  const phFile = $('#ph-file'); let prepared = null, prevUrl = null;
  phFile.addEventListener('change', async () => {
    prepared = null; if (prevUrl) { URL.revokeObjectURL(prevUrl); prevUrl = null; }
    const f = phFile.files && phFile.files[0];
    const info = $('#ph-info');
    if (!f) { $('#ph-preview').hidden = true; $('#ph-empty').hidden = false; info.hidden = true; return; }
    if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { toast('err', 'Please choose a photo (JPG, PNG, WebP or HEIC).'); phFile.value = ''; return; }
    info.hidden = false; info.textContent = 'Preparing photo…';
    try {
      prepared = await compress(f);
      prevUrl = URL.createObjectURL(prepared.blob); $('#ph-preview').src = prevUrl; $('#ph-preview').hidden = false; $('#ph-empty').hidden = true;
      info.textContent = 'Ready: ' + prepared.width + '×' + prepared.height + ', ' + Math.round(prepared.blob.size / 1024) + ' KB (shrunk to upload fast).';
    } catch (e) { $('#ph-preview').hidden = true; $('#ph-empty').hidden = false; info.hidden = true; phFile.value = ''; toast('err', errText(e), true); }
  });
  $('#ph-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!phFile.files[0]) { toast('err', 'Please choose a photo first.'); return; }
    if (!prepared) { toast('err', 'The photo is still being prepared. Wait a moment and try again.'); return; }
    const btn = $('#ph-upload'); busy(btn, true, 'Uploading…'); toast('info', 'Uploading photo…', true);
    const path = 'uploads/' + uuid() + '.' + prepared.ext;
    const up = await sb.storage.from(C.bucket).upload(path, prepared.blob, { contentType: prepared.blob.type, cacheControl: '31536000', upsert: false });
    if (up.error) { busy(btn, false); toast('err', 'Could not upload the photo: ' + errText(up.error), true); return; }
    const caption = $('#ph-caption').value.trim() || null, alt = $('#ph-alt').value.trim() || null;
    const { error } = await sb.from('gc_photos').insert({ image_path: path, caption, alt, width: prepared.width, height: prepared.height, sort_order: nextSort(D.photos), published: true });
    busy(btn, false);
    if (error) { await sb.storage.from(C.bucket).remove([path]); toast('err', 'Could not save the photo: ' + errText(error), true); return; }
    phFile.value = ''; prepared = null; $('#ph-preview').hidden = true; $('#ph-empty').hidden = false; $('#ph-info').hidden = true; $('#ph-caption').value = ''; $('#ph-alt').value = '';
    await reloadPhotos(); toast('ok', 'Photo uploaded and published.');
  });

  // ---------- list actions (delegated) ----------
  const KINDS = {
    games: { table: 'gc_games', list: () => D.games, reload: reloadGames, form: gameForm, label: g => g.title, noun: 'game' },
    combos: { table: 'gc_combos', list: () => D.combos, reload: reloadCombos, form: comboForm, label: c => c.name, noun: 'combo' },
    tournaments: { table: 'gc_tournaments', list: () => D.tournaments, reload: reloadTournaments, form: tourForm, label: t => t.title, noun: 'tournament' },
    photos: { table: 'gc_photos', list: () => D.photos, reload: reloadPhotos, label: p => p.caption || 'this photo', noun: 'photo' }
  };
  document.addEventListener('click', async e => {
    const rb = e.target.closest('[data-reg]');
    if (rb) {
      const r = D.registrations.find(x => x.id === rb.dataset.id); if (!r) return;
      const what = rb.dataset.reg;
      if (what === 'delete') {
        if (!confirm('Delete the registration for "' + r.player_name + '"? This cannot be undone.')) return;
        const { error } = await sb.from('gc_registrations').delete().eq('id', r.id);
        if (error) { toast('err', 'Could not delete: ' + errText(error), true); return; }
        await reloadRegistrations(); toast('ok', 'Deleted the registration for ' + r.player_name + '.'); return;
      }
      const status = what === 'restore' ? 'registered' : 'cancelled';
      if (status === 'cancelled' && !confirm('Mark "' + r.player_name + '" as cancelled? Their spot becomes free.')) return;
      const { error } = await sb.from('gc_registrations').update({ status }).eq('id', r.id);
      if (error) { toast('err', 'Could not update: ' + errText(error) + (/duplicate|unique/i.test(error.message || '') ? ' (this number already has an active registration)' : ''), true); return; }
      await reloadRegistrations(); toast('ok', (status === 'cancelled' ? 'Cancelled ' : 'Restored ') + r.player_name + '.');
      return;
    }
    const cancel = e.target.closest('[data-cancel]');
    if (cancel) { $('#' + cancel.dataset.cancel).hidden = true; return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const K = KINDS[b.dataset.kind], i = Number(b.dataset.i), row = K.list()[i]; if (!row) return;
    const act = b.dataset.act;
    if (act === 'up' || act === 'down') { b.disabled = true; await reorder(K.table, K.list(), i, act === 'up' ? -1 : 1, K.reload); return; }
    if (act === 'edit') { K.form(row); return; }
    if (act === 'toggle') {
      const { error } = await sb.from(K.table).update({ published: !row.published }).eq('id', row.id);
      if (error) { toast('err', 'Could not change visibility: ' + errText(error), true); return; }
      await K.reload(); toast('ok', (row.published ? 'Hidden from' : 'Now shown on') + ' the website: ' + K.label(row) + '.');
      return;
    }
    if (act === 'regtoggle') {
      const open = row.registration_open === false;
      const { error } = await sb.from('gc_tournaments').update({ registration_open: open }).eq('id', row.id);
      if (error) { toast('err', 'Could not update registration: ' + errText(error), true); return; }
      await reloadTournaments(); toast('ok', 'Registration ' + (open ? 'opened' : 'closed') + ' for ' + row.title + '.');
      return;
    }
    if (act === 'csv') { exportCsv(row); return; }
    if (act === 'close') {
      const next = row.status === 'closed' ? 'upcoming' : 'closed';
      const { error } = await sb.from('gc_tournaments').update({ status: next }).eq('id', row.id);
      if (error) { toast('err', 'Could not update the tournament: ' + errText(error), true); return; }
      await reloadTournaments(); toast('ok', (next === 'closed' ? 'Closed ' : 'Reopened ') + row.title + '.');
      return;
    }
    if (act === 'save') {
      const li = b.closest('.item');
      const caption = li.querySelector('[data-ph=caption]').value.trim() || null, alt = li.querySelector('[data-ph=alt]').value.trim() || null;
      const { error } = await sb.from('gc_photos').update({ caption, alt }).eq('id', row.id);
      if (error) { toast('err', 'Could not save the photo text: ' + errText(error), true); return; }
      row.caption = caption; row.alt = alt; toast('ok', 'Photo text saved.');
      return;
    }
    if (act === 'del') {
      if (!confirm('Delete ' + K.noun + ' "' + K.label(row) + '"? This cannot be undone.')) return;
      const { error } = await sb.from(K.table).delete().eq('id', row.id);
      if (error) { toast('err', 'Could not delete: ' + errText(error), true); return; }
      if (K.table === 'gc_photos' && row.image_path.indexOf('local:') !== 0) await sb.storage.from(C.bucket).remove([row.image_path]);
      await K.reload(); toast('ok', 'Deleted ' + K.label(row) + '.');
    }
  });

  // ---------- start ----------
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_IN') { if (location.hash && /access_token=/.test(location.hash)) history.replaceState(null, '', location.pathname); setTimeout(() => route(session), 0); }
    if (ev === 'SIGNED_OUT') { routedFor = null; show('login'); }
  });
  (async () => {
    const qs = new URLSearchParams(location.hash.replace(/^#/, '') || location.search);
    if (qs.get('error_description')) { toast('err', 'That sign-in link did not work: ' + qs.get('error_description').replace(/\+/g, ' ') + '. Request a new one.', true); history.replaceState(null, '', location.pathname); }
    const { data } = await sb.auth.getSession();
    if (data.session) route(data.session); else if (!/access_token=/.test(location.hash)) show('login');
  })();
})();
