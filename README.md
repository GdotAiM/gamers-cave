# Gamers Cave website

Static site (plain HTML, CSS and JS) on GitHub Pages, with content loaded from Supabase and a small admin page for updating it.

- **Website:** https://gdotaim.github.io/gamers-cave/ (preview, hidden from search engines with `noindex`)
- **Admin page:** https://gdotaim.github.io/gamers-cave/admin/ (see [`ADMIN.md`](ADMIN.md))

## Screenshots

| Desktop | Mobile |
|---|---|
| ![Desktop home](docs/screenshots/desktop-home.jpg) | ![Mobile home](docs/screenshots/mobile-home.jpg) |

![Mobile overview: hero, prices, combos, membership, visit](docs/screenshots/mobile-overview.jpg)

| Prices | Visit |
|---|---|
| ![Desktop prices](docs/screenshots/desktop-prices.jpg) | ![Visit section](docs/screenshots/visit.jpg) |

| Admin login | Admin: games |
|---|---|
| ![Admin login](docs/screenshots/admin-login.jpg) | ![Admin games tab](docs/screenshots/admin-games.jpg) |

More admin screens: [Details](docs/screenshots/admin-details.jpg), [Photos](docs/screenshots/admin-photos.jpg).

## Files
- `index.html`, `styles.css`: the public page.
- `prices.js`: static copy of prices, points, combos, membership and contact details. Used as the fallback if Supabase can't be reached.
- `supabase-config.js`: Supabase URL, publishable key and bucket name. Public by design; never add the service_role / secret key.
- `gc-data.js`: loads the `gc_` tables (published rows only) and maps them to the page data. Falls back to `prices.js` on any error or after 6 seconds. Re-checks when the page comes back into focus and every 5 minutes while visible.
- `app.js`: renders the page.
- `admin/`: admin dashboard (see [`ADMIN.md`](ADMIN.md)). `admin/vendor/` holds supabase-js v2.120.0.
- `supabase/schema.sql`: the Gamers Cave tables, policies and bucket. `supabase/seed.sql`: the starting data.
- `docs/screenshots/`: screenshots used in this README.

## Backend
Supabase project shared with another site, but Gamers Cave uses only its own objects:
- Tables: `gc_settings`, `gc_games`, `gc_combos`, `gc_membership`, `gc_tournaments`, `gc_photos`, `gc_admins`, `gc_registrations`. All have row-level security. Tournament registration uses `gc_register` and `gc_tournament_spots` (see `supabase/registrations.sql`); the public cannot read registrations directly.
- Public visitors can read published rows only. Writes need `gc_private.is_gc_admin()` (security definer, fixed search_path, in a schema that isn't exposed to the API).
- Storage bucket `gamers-cave`: public read, Gamers Cave admins only for writes, 5 MB limit, image/webp, image/jpeg, image/png.

## Run locally
```bash
python3 -m http.server 8822 --bind 127.0.0.1
# site:  http://localhost:8822/
# admin: http://localhost:8822/admin/
```

## Before go-live
- The admin redirect URLs listed in `ADMIN.md` must be in the Supabase dashboard.
- Remove the `noindex` tags once the site is approved.
- Still to confirm with the owner: social media, age policy, what points are for, Tekken 7 and Skate prices, and the Google Maps pin.
