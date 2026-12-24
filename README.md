# Weigh-in

A private weight tracker that installs on an iPhone. No build step, no dependencies.

- **App:** plain HTML, CSS and JavaScript, hosted free on GitHub Pages.
- **Data:** saved on the phone first, then synced to a free Supabase database.

## Setup

1. **Database.** Create a free project at supabase.com. In the SQL Editor, run `supabase/schema.sql`.
2. **Your login.** Authentication > Users > Add user > Create new user. Enter your email and a password, and tick Auto Confirm.
   Then in the Authentication sign-in settings, turn off "Allow new users to sign up".
3. **Connect.** Put the project URL and the *publishable* key in `config.js`. Never use a secret or `service_role` key: this file is public.
4. **Publish.** Push to a public GitHub repository, then Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
5. **Install.** On the iPhone open the github.io address in Safari > Share > Add to Home Screen. Open it from the icon and sign in there.

## Run locally

    node dev-server.mjs

## Good to know

- The code is public, the weigh-ins are not: row level security limits each login to its own rows.
- Free Supabase projects pause after about a week without use. Nothing is lost; press Restore in the dashboard.
- **7-day average:** each day's weigh-ins are averaged first, then the last 7 days are averaged.
- **Last 30 days:** the lowest and highest single weigh-ins. Logging a new one below that low shows a celebration.
- **Target average:** the schedule starts at your highest 7-day average when you set the plan and drops by your weekly goal. The target is that schedule averaged over the same days you weighed in, because a 7-day average trails your real weight. A new high doesn't reset it.
- **Fasting goal:** none on pace; a shorter fast (14 hours) when above it, a longer one (16) when more than 2 lb above. Pick a start time from now to midnight (late in the evening, up to 6 hours ahead), or skip the day. A "fast" here means very light eating, healthy protein and fat only. Lengths can be changed on the Plan screen, from 8 to 24 hours, and there are always 4 hours between fasts.
- **During a fast:** the card shows one stop at a time (1 hour, 2, 4, then every 3, with the night as one stretch to 7 AM) and a small reward for reaching it. "I'm hungry" suggests a drink and a 15-minute wait, then a light bite from your list on the Plan screen. "I ate something" keeps the fast going, starts it over or stops it. What happened is kept in the fast's `log`.
- The rules are in `stats.js`. Test them with `node --test tests/stats.test.mjs`.
- If you add a new app file, add it to the list in `sw.js` so it works offline.
