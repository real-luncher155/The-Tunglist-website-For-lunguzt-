# The Tunglist

A Geometry Dash extreme demon list website.

## Current milestone

The static HTML/CSS/JavaScript frontend includes a responsive leaderboard, level insertion prototype, run-submission prototype, moderation preview and staff directory.

The account system is prepared for Supabase Auth:

- Email/password registration and login.
- User sessions and logout.
- A public player profile with a unique username and display name.
- Database-managed roles: player, helper, moderator and admin.
- Staff directory populated from real profiles in Supabase.
- Profile edits are restricted to username and display name; players cannot edit their role.

## Supabase account setup

The frontend is configured for the Supabase project connected to this repository. The public browser configuration is in `supabase-config.js`. It contains only the Supabase project URL and publishable key. Publishable keys are designed to be public; database access is protected by Row Level Security. Never add a Supabase secret or service-role key to browser code.

The profile schema is in `supabase/schema.sql`. It creates public player profiles, profile ownership policies, a signup trigger, and database-enforced role restrictions. The first admin must be promoted manually by the project owner after creating an account:

```sql
update public.profiles set role = 'admin' where username = 'your_username';
```

For local testing, configure Authentication -> URL Configuration in the Supabase dashboard with your development URL (for example `http://127.0.0.1:5500/**`) and your deployed website URL.

## Local development

Open the folder in VS Code and run \`index.html\` with the Live Server extension. No npm installation or build step is required.

## Important limitations

**This is not a production-ready list yet.** The new Supabase integration handles accounts and player profiles. The leaderboard, level edits, run submissions and moderation decisions still use browser localStorage in this milestone. They are not shared across visitors and are not protected database operations yet. Do not use the local moderation panel to make official decisions.

The next backend milestone should move levels and run submissions into Supabase tables with RLS policies, and make moderator actions run only through authorized database policies or trusted server-side functions.

## License

This repository is licensed under CC BY-NC. See the repository's license terms before reusing or distributing it.
