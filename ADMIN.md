# Gamers Cave: admin page (draft)

**Admin page:** https://gdotaim.github.io/gamers-cave/admin/ (not listed on Google, not linked from the site)

1. Open the page on your phone, enter your email, tap **Email me a sign-in link**.
2. Open the email on the same device and tap the link. You land on the **Dashboard**.
3. Pick a tab:
   - **Details**: tagline, address, map search, opening hours, WhatsApp and phone, social media, age policy, points note, station counts, Mission Gaming price, and an optional announcement banner at the top of the site.
   - **Games**: edit title, category, price, points, unit label, tag, provisional, shown/hidden. Add, delete (asks to confirm), reorder with ↑ ↓.
   - **Combos**: name, what it includes, price with Doritos, price with Switch Energy Drink, shown/hidden, reorder, delete.
   - **Membership**: name, price, period, rules (one per line).
   - **Tournaments**: add or edit title, game, date and time (SAST), entry fee, prize, status. **Close** / **Reopen**, publish / hide, delete, set max players, and **Open registration** / **Close registration**. Each tournament lists its registrations (name, gamer tag, WhatsApp tap-to-chat link, time in SAST); you can mark one cancelled, restore it or delete it, and **Export CSV** downloads the list. While no published tournament exists, the website shows "coming soon". Registration closes by itself when the start time is reached, and the website then shows "Registration closed".
   - **Photos**: choose a photo (it is shrunk on your device to max 1600 px and saved as WebP), add caption and alt text, upload. Edit caption/alt with **Save text**, reorder, hide/show, delete.
4. Saved changes show on the website straight away. Open pages pick them up when the visitor comes back to the tab, and at least every 5 minutes.
5. **View site** opens the website in a new tab.

## Who can edit
Only accounts in the `public.gc_admins` table. This list is separate from the other site's admins. Anyone else who signs in sees "Not authorised" and cannot change anything (enforced by row-level security, not just the page).

Current Gamers Cave admins: Hilda (maintainer).

### Adding another admin
In the Supabase dashboard → Authentication → Users → **Add user** → *Create new user* (tick *Auto Confirm User*), then in the SQL editor:

```sql
insert into public.gc_admins (user_id)
select id from auth.users where email = 'new.person@example.com';
```

### Removing an admin
```sql
delete from public.gc_admins where user_id = (select id from auth.users where email = 'old.person@example.com');
```

## One-time dashboard setting (needed for the sign-in link)
The admin page asks Supabase to send people back to the admin page they signed in from (`emailRedirectTo`). Supabase only honours addresses on its allow list; otherwise it falls back to the project's Site URL.

Supabase dashboard → Authentication → **URL Configuration** → **Redirect URLs** (do not change the Site URL):
- add `https://gdotaim.github.io/gamers-cave/admin/`
- add `https://gdotaim.github.io/gamers-cave/admin/**`
- optional, for local testing only: `http://localhost:8822/admin/`

## Security notes
- Only the publishable key is in this repo (`supabase-config.js`). Never add the service_role / secret key.
- The Supabase library is vendored (`admin/vendor/`, v2.120.0) so the admin page has no third-party script dependency.
- Photos: the `gamers-cave` bucket is public to view, max 5 MB per file, JPG/PNG/WebP only. Only Gamers Cave admins can upload, replace or delete.
