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
- **Target pace:** starts at your highest 7-day average when you set the plan, and drops by your weekly goal. A new high doesn't reset it.
- **Fasting goal:** none on pace; 8 PM to 10 AM when above it; 6 PM to 10 AM when more than 2 lb above. It locks at the earlier start time each evening. All four numbers can be changed on the Plan screen, with fasts of up to 20 hours.
- The rules are in `stats.js`. Test them with `node --test tests/stats.test.mjs`.
- If you add a new app file, add it to the list in `sw.js` so it works offline.
