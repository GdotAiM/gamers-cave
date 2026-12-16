/* GAMERS CAVE: renders prices and details from window.GC_DATA (live from Supabase via gc-data.js,
   or the static prices.js fallback) and wires WhatsApp links, menu and filters. */
(function () {
  "use strict";
  var started = false;

  var WA_MSG = {
    book: "Hi Gamers Cave, I'd like to book a session",
    general: "Hi Gamers Cave, I have a question",
    mission: "Hi Gamers Cave, I'd like to know more about Mission Gaming",
    membership: "Hi Gamers Cave, I'd like to join the Weekday Membership",
    tournament: "Hi Gamers Cave, I'd like to join the tournament interest list",
    combo: "Hi Gamers Cave, I'd like a combo"
  };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function rand(n) { n = Number(n); return "R" + (isFinite(n) ? (Math.round(n * 100) / 100).toString() : ""); }
  function pts(n) { return n + (Number(n) === 1 ? " point" : " points"); }
  function $(id) { return document.getElementById(id); }
  function setText(sel, text) { document.querySelectorAll(sel).forEach(function (el) { el.textContent = text; }); }

  function render() {
    var D = window.GC_DATA || {};
    var C = D.contact || { whatsapp: "27685330489" };
    var S = D.settings || null;
    function wa(msg) { return "https://wa.me/" + C.whatsapp + "?text=" + encodeURIComponent(msg); }

    // WhatsApp CTAs
    document.querySelectorAll("[data-wa]").forEach(function (a) {
      var key = a.getAttribute("data-wa");
      a.href = wa(a.getAttribute("data-wa-msg") || WA_MSG[key] || WA_MSG.general);
      a.target = "_blank"; a.rel = "noopener";
    });

    // Phone links
    if (C.tel && C.display) {
      document.querySelectorAll('a[href^="tel:"]').forEach(function (a) {
        a.href = "tel:" + C.tel;
        if (/^Call 068/.test(a.textContent)) a.textContent = "Call " + C.display;
        else if (/^\d[\d ]+$/.test(a.textContent.trim())) a.textContent = C.display;
        if (a.hasAttribute("aria-label")) a.setAttribute("aria-label", "Call " + C.display);
      });
    }

    // Game menu
    var grid = $("game-grid");
    var CAT = { quick: "Quick game", mission: "Mission", racing: "Racing" };
    if (grid && D.games) {
      grid.innerHTML = D.games.map(function (g) {
        var points = g.points === null || g.points === undefined ? "" : '<div class="g-pts"><span aria-hidden="true">◆</span> ' + esc(pts(g.points)) + '</div>';
        return '<li class="game" data-cat="' + esc(g.cat) + '">' +
          '<div><h3>' + esc(g.name) + (g.provisional ? '<span class="star" aria-label="provisional price">*</span>' : '') + '</h3>' +
          '<div class="g-meta"><span class="g-cat">' + esc(g.label || CAT[g.cat] || g.tag) + '</span>' + (g.tag ? '<span>' + esc(g.tag) + '</span>' : '') +
          (g.provisional ? '<span class="g-cat g-prov">Provisional price</span>' : '') + '</div></div>' +
          '<div class="g-right"><div class="g-price">' + rand(g.price) + '</div>' + points + '</div></li>';
      }).join("");
      applyFilter();
    }

    // Provisional note
    var pn = $("prov-note");
    if (pn && D.games && S) {
      var prov = D.games.filter(function (g) { return g.provisional; }).map(function (g) { return g.name; });
      if (!prov.length) pn.hidden = true;
      else {
        pn.hidden = false;
        var names = prov.length > 1 ? prov.slice(0, -1).join(", ") + " and " + prov[prov.length - 1] : prov[0];
        pn.innerHTML = '<span class="star">*</span> ' + esc(names) + (prov.length > 1 ? " prices are" : " price is") + " provisional.";
      }
    }
    if (S && S.pointsNote) { var pnote = $("points-note"); if (pnote) pnote.innerHTML = '<span class="pts-ico" aria-hidden="true">◆</span> Points are shown as listed. <b>' + esc(S.pointsNote) + '</b>'; }

    // Mission
    var ml = $("mission-list");
    if (ml && D.mission) {
      ml.innerHTML = D.mission.games.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
      $("mission-price").textContent = D.mission.price;
      $("mission-points").textContent = D.mission.points;
    }

    // Combos
    var cg = $("combo-grid");
    if (cg && D.combos) {
      cg.innerHTML = D.combos.map(function (c) {
        var msg = "Hi Gamers Cave, I'd like the " + c.name;
        return '<article class="combo">' +
          '<h3>' + esc(c.name) + '</h3><p class="c-inc">' + esc(c.includes) + '</p>' +
          '<p class="c-choice">Choose one</p>' +
          '<div class="c-opts">' +
          '<div class="c-opt"><b>' + rand(c.doritos) + '</b><span>with Doritos</span></div>' +
          '<div class="c-opt is-alt"><b>' + rand(c.switch) + '</b><span>with Switch Energy Drink</span></div>' +
          '</div>' +
          '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + wa(msg) + '">Get this combo</a>' +
          '</article>';
      }).join("");
    }

    // Membership
    if (D.membership) {
      var mp = $("mc-price"); if (mp && D.membership.price != null) mp.textContent = D.membership.price;
      var mr = $("mc-rules");
      if (mr && D.membership.rules) mr.innerHTML = D.membership.rules.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("");
      if (D.membership.name) { var mn = $("mc-name"); if (mn) mn.textContent = "Gamers Cave " + D.membership.name; }
      if (D.membership.period) { var mper = document.querySelector(".mc-price small"); if (mper) mper.textContent = "/ " + D.membership.period; }
    }

    // Live-only parts (settings, tournaments, photos). The static fallback leaves the HTML as written.
    if (S) {
      if (S.tagline) {
        var parts = S.tagline.split(/\.\s+/).filter(Boolean);
        var tg = document.querySelector(".tagline");
        if (tg && parts.length) tg.innerHTML = parts.map(function (p, i) { var t = esc(p) + (/[.!?]$/.test(p) ? "" : "."); return i === 0 ? t : "<span>" + t + "</span>"; }).join("<br>");
        setText(".foot-in > div:first-child > p:not(.f-name)", S.tagline);
      }
      if (S.addressLines && S.addressLines.length) {
        var ad = document.querySelector("#visit address");
        if (ad) ad.innerHTML = S.addressLines.map(esc).join("<br>");
      }
      if (S.mapQuery) {
        var q = encodeURIComponent(S.mapQuery).replace(/%20/g, "+");
        var links = document.querySelectorAll("#visit .visit-links a");
        if (links[0]) links[0].href = "https://www.google.com/maps/search/?api=1&query=" + q;
        if (links[1]) links[1].href = "https://www.google.com/maps/dir/?api=1&destination=" + q;
        var fr = document.querySelector("#visit .map iframe");
        if (fr) { var src = "https://www.google.com/maps?q=" + q + "&output=embed"; if (fr.getAttribute("src") !== src) fr.setAttribute("src", src); fr.title = "Map showing " + (S.address || "Gamers Cave"); }
      }
      var vh = document.querySelector("#visit .visit-hours");
      if (vh && S.hoursTime) vh.innerHTML = "<b>" + esc(S.hoursTime) + "</b>" + (S.hoursDays ? " · " + esc(S.hoursDays) : "");
      [["socials", S.socials], ["age", S.agePolicy]].forEach(function (pair) {
        var dd = document.querySelector('#visit [data-setting="' + pair[0] + '"]');
        if (!dd) return;
        if (pair[1]) { dd.textContent = pair[1]; dd.classList.remove("tbc"); } else { dd.textContent = "To be confirmed"; dd.classList.add("tbc"); }
      });
      var ban = $("announce");
      if (ban) { if (S.announcement) { ban.textContent = S.announcement; ban.hidden = false; } else { ban.hidden = true; } }
      var st = D.stations || {};
      var stats = document.querySelectorAll(".stats li b");
      if (stats.length === 4) {
        if (st.playstationStations != null) stats[0].textContent = st.playstationStations;
        if (st.tvStations != null) stats[1].textContent = st.tvStations;
      }
    }

    // Tournaments: list published ones when there are any, otherwise keep "coming soon".
    var tl = $("tour-list");
    if (tl && D.tournaments) {
      var sec = document.querySelector("#tournaments .tour");
      if (D.tournaments.length) {
        tl.innerHTML = D.tournaments.map(function (t) {
          var when = "";
          if (t.startsAt) {
            try { when = new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t.startsAt)) + " SAST"; } catch (e) { when = ""; }
          }
          var meta = [];
          if (t.game) meta.push(esc(t.game));
          if (when) meta.push(esc(when));
          if (t.entryFee != null) meta.push("Entry " + rand(t.entryFee));
          if (t.prize) meta.push("Prize: " + esc(t.prize));
          return '<li class="tour-item' + (t.status === "closed" ? " is-closed" : "") + '"><h3>' + esc(t.title) + '</h3>' +
            (meta.length ? '<p>' + meta.join(" · ") + '</p>' : '') +
            '<span class="badge' + (t.status === "closed" ? " badge-closed" : "") + '">' + (t.status === "closed" ? "Closed" : "Upcoming") + '</span></li>';
        }).join("");
        tl.hidden = false; if (sec) sec.classList.add("has-list");
      } else { tl.hidden = true; tl.innerHTML = ""; if (sec) sec.classList.remove("has-list"); }
    }

    // Photos
    var gal = document.querySelector("#setup .gallery");
    if (gal && D.photos && D.photos.length) {
      gal.innerHTML = D.photos.map(function (p) {
        return '<figure class="hud in"><img src="' + esc(p.src) + '"' + (p.width && p.height ? ' width="' + p.width + '" height="' + p.height + '"' : '') +
          ' loading="lazy" alt="' + esc(p.alt || p.caption || "Gamers Cave setup") + '">' + (p.caption ? '<figcaption>' + esc(p.caption) + '</figcaption>' : '') + '</figure>';
      }).join("");
    }

    document.documentElement.setAttribute("data-gc-source", D.source || "static");
  }

  // Filters
  var currentFilter = "all";
  function applyFilter() {
    var shown = 0;
    document.querySelectorAll("#game-grid .game").forEach(function (li) {
      var ok = currentFilter === "all" || li.getAttribute("data-cat") === currentFilter;
      li.classList.toggle("is-hidden", !ok); if (ok) shown++;
    });
    return shown;
  }
  var status = $("filter-status");
  document.querySelectorAll("#filters .chip").forEach(function (btn) {
    btn.addEventListener("click", function () {
      currentFilter = btn.getAttribute("data-filter");
      document.querySelectorAll("#filters .chip").forEach(function (b) {
        var on = b === btn; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      var shown = applyFilter();
      if (status) status.textContent = shown + " games shown";
    });
  });

  // Mobile menu
  var burger = $("burger"), menu = $("menu");
  function setMenu(open) { burger.setAttribute("aria-expanded", open ? "true" : "false"); burger.setAttribute("aria-label", open ? "Close menu" : "Open menu"); menu.hidden = !open; }
  if (burger && menu) {
    burger.addEventListener("click", function () { setMenu(menu.hidden); });
    menu.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { setMenu(false); burger.focus(); } });
  }

  function reveal() {
    var els = document.querySelectorAll(".section .sec-head, .game, .combo, .member-card, .tour, .steps li, .gallery figure");
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
      }, { rootMargin: "0px 0px -8% 0px" });
      els.forEach(function (el) { if (!el.classList.contains("reveal")) { el.classList.add("reveal"); io.observe(el); } });
    }
  }

  function start(first) {
    render();
    if (first !== false) reveal();
    else document.querySelectorAll(".reveal").forEach(function (el) { el.classList.add("in"); });
    started = true;
  }

  if (window.GC_SUPABASE && document.querySelector('script[src="gc-data.js"]')) {
    document.addEventListener("gc:data", function (e) { start(e.detail && e.detail.first); });
    // Safety net: if the loader never reports back, render the static data.
    setTimeout(function () { if (!started) start(true); }, 8000);
  } else {
    start(true);
  }
})();
