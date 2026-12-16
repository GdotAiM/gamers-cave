/* GAMERS CAVE: tournament cards with a spots counter and a registration form.
   Registration goes through the public RPC gc_register; the spots counter comes from gc_tournament_spots.
   Neither returns other players' details. Times are shown in SAST. */
(function () {
  "use strict";
  var S = window.GC_SUPABASE;
  var list = document.getElementById("tour-list");
  if (!list) return;
  var spots = {};      // id -> {taken, max_players, state}
  var done = {};       // id -> {spot, name}
  var errors = {};     // id -> message
  var busy = {};
  var renderedKey = "";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function rand(n) { n = Number(n); return "R" + (isFinite(n) ? (Math.round(n * 100) / 100).toString() : ""); }
  function contact() { return (window.GC_DATA && window.GC_DATA.contact) || { whatsapp: "27685330489" }; }
  function tournaments() { var d = window.GC_DATA || {}; return d.source === "supabase" && d.tournaments ? d.tournaments : []; }

  function fmtDate(isoDate) {
    if (!isoDate) return "";
    try { return new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(isoDate + "T12:00:00+02:00")); } catch (e) { return isoDate; }
  }
  function fmtWhen(t) {
    if (t.startsAt) {
      try { return new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t.startsAt)) + " SAST"; } catch (e) { return ""; }
    }
    return t.eventDate ? fmtDate(t.eventDate) + " · start time to be confirmed" : "";
  }
  function startedOrPast(t) {
    if (t.startsAt) return Date.now() >= new Date(t.startsAt).getTime();
    if (t.eventDate) {
      var today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date());
      return t.eventDate < today;
    }
    return false;
  }
  // state: open | full | closed
  function stateOf(t) {
    var sp = spots[t.id];
    if (t.status === "closed" || t.registrationOpen === false || startedOrPast(t)) return "closed";
    if (sp && sp.state === "closed") return "closed";
    var max = (sp && sp.max_players) || t.maxPlayers || 8;
    if (sp && (sp.state === "full" || sp.taken >= max)) return "full";
    return "open";
  }

  function rpc(name, body) {
    return fetch(S.url + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: { apikey: S.key, Authorization: "Bearer " + S.key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }

  function loadSpots() {
    var ts = tournaments();
    if (!S || !ts.length) return Promise.resolve();
    return Promise.all(ts.map(function (t) {
      return rpc("gc_tournament_spots", { p_tournament_id: t.id }).then(function (r) { if (r) spots[t.id] = r; }, function () { /* keep last known */ });
    })).then(function () { paint(); });
  }

  function card(t) {
    var st = stateOf(t), sp = spots[t.id];
    var max = (sp && sp.max_players) || t.maxPlayers || 8;
    var id = esc(t.id);
    var meta = [];
    if (t.game) meta.push(esc(t.game));
    if (t.format) meta.push(esc(t.format));
    var when = fmtWhen(t);
    var badge = st === "closed" ? '<span class="badge badge-closed">Registration closed</span>' : st === "full" ? '<span class="badge badge-closed">Tournament full</span>' : t.status === "closed" ? '<span class="badge badge-closed">Closed</span>' : '<span class="badge">Upcoming</span>';
    var h = '<li class="tour-item tour-card' + (st !== "open" ? " is-closed" : "") + '" data-tid="' + id + '">';
    h += '<div class="tc-head"><h3>' + esc(t.title) + '</h3>' + badge + '</div>';
    if (meta.length) h += '<p class="tc-meta">' + meta.join(" · ") + '</p>';
    h += '<dl class="tc-facts">';
    if (when) h += '<div><dt>When</dt><dd>' + esc(when) + '</dd></div>';
    if (t.entryFee != null) h += '<div><dt>Entry fee</dt><dd>' + rand(t.entryFee) + ' per player</dd></div>';
    if (t.prize) h += '<div><dt>Prize</dt><dd>' + esc(t.prize) + '</dd></div>';
    h += '</dl>';
    h += '<p class="tc-spots" aria-live="polite">' + (sp ? '<b>' + sp.taken + ' of ' + max + '</b> spots taken' : '<span class="muted">Checking spots…</span>') + '</p>';
    if (sp) h += '<div class="tc-bar" aria-hidden="true"><span style="width:' + Math.min(100, Math.round(100 * sp.taken / max)) + '%"></span></div>';
    if (t.entryFee != null) h += '<p class="tc-pay">Pay ' + rand(t.entryFee) + ' entry at Gamers Cave before kick-off.</p>';

    if (done[t.id]) {
      var msg = "Hi Gamers Cave, I registered for the " + t.title + " as " + done[t.id].name;
      h += '<div class="tc-success" role="status"><p><b>You\'re registered!</b> Your spot number is <b>' + esc(done[t.id].spot) + '</b> of ' + max + '.</p>' +
        (t.entryFee != null ? '<p>Pay ' + rand(t.entryFee) + ' entry at Gamers Cave before kick-off, or arrange it with us on WhatsApp.</p>' : '') +
        '<a class="btn btn-primary" target="_blank" rel="noopener" href="https://wa.me/' + esc(contact().whatsapp) + '?text=' + encodeURIComponent(msg) + '">Confirm on WhatsApp</a></div>';
    } else if (st === "full") {
      h += '<p class="tc-state">Tournament full. All ' + max + ' spots are taken.</p>';
    } else if (st === "closed") {
      h += '<p class="tc-state">Registration closed.</p>';
    } else {
      h += '<form class="tc-form" data-tid="' + id + '" novalidate>' +
        '<p class="tc-form-h">Register to play</p>' +
        '<label for="rg-name-' + id + '">Your name</label><input id="rg-name-' + id + '" name="name" autocomplete="name" maxlength="60" required>' +
        '<label for="rg-tag-' + id + '">Gamer tag <span class="opt">(optional)</span></label><input id="rg-tag-' + id + '" name="tag" maxlength="40" autocomplete="off">' +
        '<label for="rg-wa-' + id + '">WhatsApp number</label><input id="rg-wa-' + id + '" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="e.g. 068 533 0489" required>' +
        '<label class="tc-consent"><input type="checkbox" name="consent" required> <span>I agree that Gamers Cave may use my name and number to contact me about this tournament</span></label>' +
        '<p class="tc-error" role="alert"' + (errors[t.id] ? '' : ' hidden') + '>' + esc(errors[t.id] || '') + '</p>' +
        '<button class="btn btn-primary" type="submit"' + (busy[t.id] ? ' disabled' : '') + '>' + (busy[t.id] ? 'Registering…' : 'Register') + '</button>' +
        '</form>';
    }
    return h + '</li>';
  }

  function snapshotForms() {
    var vals = {};
    list.querySelectorAll("form.tc-form").forEach(function (f) {
      vals[f.getAttribute("data-tid")] = { name: f.elements.name.value, tag: f.elements.tag.value, whatsapp: f.elements.whatsapp.value, consent: f.elements.consent.checked };
    });
    return vals;
  }
  function restoreForms(vals) {
    list.querySelectorAll("form.tc-form").forEach(function (f) {
      var v = vals[f.getAttribute("data-tid")]; if (!v) return;
      f.elements.name.value = v.name; f.elements.tag.value = v.tag; f.elements.whatsapp.value = v.whatsapp; f.elements.consent.checked = v.consent;
    });
  }

  function paint(force) {
    var ts = tournaments();
    var sec = document.querySelector("#tournaments .tour");
    if (!ts.length) {
      if (renderedKey !== "") { list.hidden = true; list.innerHTML = ""; renderedKey = ""; }
      if (sec) sec.classList.remove("has-list");
      return;
    }
    var key = JSON.stringify([ts, ts.map(function (t) { return [spots[t.id], done[t.id], errors[t.id], busy[t.id], stateOf(t)]; })]);
    if (!force && key === renderedKey) return;
    var active = document.activeElement, focusId = active && list.contains(active) ? active.id : null;
    var selStart = focusId && active.selectionStart != null ? active.selectionStart : null;
    var vals = snapshotForms();
    list.innerHTML = ts.map(card).join("");
    list.hidden = false;
    if (sec) sec.classList.add("has-list");
    restoreForms(vals);
    if (focusId) { var el = document.getElementById(focusId); if (el) { el.focus(); try { if (selStart != null) el.setSelectionRange(selStart, selStart); } catch (e) {} } }
    renderedKey = key;
  }

  function normalisePhone(p) {
    var d = String(p || "").replace(/[^0-9+]/g, "");
    if (/^\+27[0-9]{9}$/.test(d)) return d;
    d = d.replace(/\+/g, "");
    if (/^0027[0-9]{9}$/.test(d)) return "+" + d.slice(2);
    if (/^27[0-9]{9}$/.test(d)) return "+" + d;
    if (/^0[0-9]{9}$/.test(d)) return "+27" + d.slice(1);
    return null;
  }

  list.addEventListener("submit", function (e) {
    var f = e.target.closest("form.tc-form"); if (!f) return;
    e.preventDefault();
    var id = f.getAttribute("data-tid");
    var t = tournaments().filter(function (x) { return x.id === id; })[0]; if (!t) return;
    var name = f.elements.name.value.replace(/\s+/g, " ").trim();
    var tag = f.elements.tag.value.trim();
    var phone = normalisePhone(f.elements.whatsapp.value);
    var consent = f.elements.consent.checked;
    var err = "";
    if (name.length < 2 || name.length > 60) err = "Please enter your name (2 to 60 characters).";
    else if (!phone) err = "Please enter a valid South African WhatsApp number, e.g. 068 533 0489.";
    else if (!consent) err = "Please tick the box to agree that we may contact you about this tournament.";
    if (err) { errors[id] = err; paint(true); return; }
    errors[id] = ""; busy[id] = true; paint(true);
    rpc("gc_register", { p_tournament_id: id, p_name: name, p_gamer_tag: tag || null, p_whatsapp: phone, p_consent: true }).then(function (r) {
      busy[id] = false;
      if (r && r.ok) { done[id] = { spot: r.spot, name: name }; }
      else {
        errors[id] = (r && r.message) || "Could not register. Please try again.";
        if (r && r.code === "full") spots[id] = { taken: (spots[id] && spots[id].max_players) || t.maxPlayers || 8, max_players: (spots[id] && spots[id].max_players) || t.maxPlayers || 8, state: "full" };
        if (r && r.code === "closed") spots[id] = Object.assign({}, spots[id] || { taken: 0, max_players: t.maxPlayers || 8 }, { state: "closed" });
      }
      paint(true);
      loadSpots();
      var box = list.querySelector('.tour-card[data-tid="' + id + '"] .tc-success, .tour-card[data-tid="' + id + '"] .tc-state');
      if (box && box.scrollIntoView) box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, function () {
      busy[id] = false; errors[id] = "Could not register. Check your connection and try again."; paint(true);
    });
  });

  document.addEventListener("gc:data", function () { paint(); loadSpots(); });
  if (window.GC_DATA) { paint(); loadSpots(); }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") loadSpots(); });
  setInterval(function () { if (document.visibilityState === "visible") { paint(); loadSpots(); } }, 60 * 1000);
})();
