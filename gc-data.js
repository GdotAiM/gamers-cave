/* GAMERS CAVE: loads live content from Supabase (gc_ tables, public read of published rows only)
   and hands it to app.js. If anything fails or takes too long, the static prices.js data is used instead.
   Open pages re-check for changes when they come back into focus (and every few minutes while visible). */
(function () {
  "use strict";
  var S = window.GC_SUPABASE;
  var FALLBACK = window.GC_DATA || {};
  var TIMEOUT = 6000, POLL = 5 * 60 * 1000, MIN_GAP = 20 * 1000;
  var lastJson = null, lastCheck = 0, started = false;

  var TABLES = [
    ["settings", "gc_settings?select=*&id=eq.1"],
    ["games", "gc_games?select=title,category,price,points,unit_label,tag,provisional,sort_order,created_at&published=eq.true&order=sort_order.asc,created_at.asc"],
    ["combos", "gc_combos?select=name,description,snack_price,drink_price,sort_order,created_at&published=eq.true&order=sort_order.asc,created_at.asc"],
    ["membership", "gc_membership?select=*&id=eq.1"],
    ["tournaments", "gc_tournaments?select=id,title,game,event_date,format,starts_at,entry_fee,prize,status,max_players,registration_open,sort_order,created_at&published=eq.true&order=sort_order.asc,starts_at.asc.nullslast,created_at.asc"],
    ["photos", "gc_photos?select=image_path,caption,alt,width,height,sort_order,created_at&published=eq.true&order=sort_order.asc,created_at.asc"]
  ];

  function num(v) { return v === null || v === undefined ? null : Number(v); }

  function get(path) {
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT);
    return fetch(S.url + "/rest/v1/" + path, {
      headers: { apikey: S.key, Authorization: "Bearer " + S.key, Accept: "application/json" },
      signal: ctrl ? ctrl.signal : undefined, cache: "no-store"
    }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }, function (e) { clearTimeout(t); throw e; });
  }

  function photoUrl(p) {
    var path = String(p || "");
    if (/^https?:\/\//i.test(path)) return path;
    if (path.indexOf("local:") === 0) return path.slice(6);
    return S.url + "/storage/v1/object/public/" + S.bucket + "/" + path.split("/").map(encodeURIComponent).join("/");
  }

  function map(res) {
    var s = res.settings[0] || {}, m = res.membership[0] || {};
    var games = res.games.map(function (g) {
      return { name: g.title, price: num(g.price), points: num(g.points), cat: g.category, tag: g.tag || "", label: g.unit_label || null, provisional: !!g.provisional };
    });
    // Mission list keeps its own order (settings.mission_games); unpublished titles drop out, new mission titles are added at the end.
    var missionTitles = games.filter(function (g) { return g.cat === "mission"; }).map(function (g) { return g.name; });
    var missionGames = (s.mission_games && s.mission_games.length)
      ? s.mission_games.filter(function (n) { return missionTitles.indexOf(n) !== -1; }).concat(missionTitles.filter(function (n) { return s.mission_games.indexOf(n) === -1; }))
      : missionTitles;
    return {
      source: "supabase",
      contact: {
        whatsapp: s.whatsapp || (FALLBACK.contact && FALLBACK.contact.whatsapp),
        tel: "+" + (s.whatsapp || ""),
        display: s.phone_display || ""
      },
      stations: { playstationStations: s.playstation_stations, console: s.console, tvStations: s.tv_stations, racingSim: s.racing_sim },
      settings: {
        tagline: s.tagline, address: s.address, addressLines: s.address_lines || [], mapQuery: s.map_query,
        hours: s.hours, hoursTime: s.hours_time, hoursDays: s.hours_days,
        socials: s.socials, agePolicy: s.age_policy, pointsNote: s.points_note,
        announcement: s.announcement_enabled ? s.announcement : null
      },
      games: games,
      mission: { price: num(s.mission_price), points: num(s.mission_points), games: missionGames },
      combos: res.combos.map(function (c) { return { name: c.name, includes: c.description || "", doritos: num(c.snack_price), switch: num(c.drink_price) }; }),
      membership: { name: m.name, price: num(m.price), period: m.period, rules: m.rules || [] },
      tournaments: res.tournaments.map(function (t) {
        return { id: t.id, title: t.title, game: t.game, eventDate: t.event_date, format: t.format, startsAt: t.starts_at, entryFee: num(t.entry_fee), prize: t.prize, status: t.status, maxPlayers: t.max_players, registrationOpen: t.registration_open };
      }),
      photos: res.photos.map(function (p) { return { src: photoUrl(p.image_path), caption: p.caption, alt: p.alt, width: p.width, height: p.height }; })
    };
  }

  function load() {
    if (!S || !S.url || !window.fetch) return Promise.reject(new Error("no supabase config"));
    return Promise.all(TABLES.map(function (t) { return get(t[1]); })).then(function (arr) {
      var res = {}; TABLES.forEach(function (t, i) { res[t[0]] = arr[i]; });
      if (!res.settings.length || !res.games.length) throw new Error("empty data");
      return map(res);
    });
  }

  function deliver(data, json) {
    lastJson = json;
    window.GC_DATA = data;
    if (!started) { started = true; document.dispatchEvent(new CustomEvent("gc:data", { detail: { first: true } })); }
    else document.dispatchEvent(new CustomEvent("gc:data", { detail: { first: false } }));
  }

  function fallback() {
    var d = FALLBACK; d.source = "static";
    deliver(d, null);
  }

  function refresh(force) {
    var now = Date.now();
    if (!force && now - lastCheck < MIN_GAP) return;
    lastCheck = now;
    load().then(function (d) {
      var json = JSON.stringify(d);
      if (json !== lastJson) deliver(d, json);
    }).catch(function () { /* keep what is on screen */ });
  }

  load().then(function (d) { lastCheck = Date.now(); deliver(d, JSON.stringify(d)); }, fallback);

  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && started && lastJson) refresh(false); });
  window.addEventListener("focus", function () { if (started && lastJson) refresh(false); });
  setInterval(function () { if (document.visibilityState === "visible" && started && lastJson) refresh(true); }, POLL);
})();
