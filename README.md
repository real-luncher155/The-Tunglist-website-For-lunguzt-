# The Tunglist

A Geometry Dash extreme demon list website.

## Current milestone

The static HTML/CSS/JavaScript frontend includes a responsive leaderboard with shared database-backed level insertion, deletion and reordering, database-backed run submissions and moderation queue, public player statistics, profile customization, and a staff directory.

The account system uses Supabase Auth:

- Email/password registration and login.
- User sessions and logout.
- A public player profile with a unique username and display name.
- Database-managed roles: player, helper, moderator and admin.
- Staff directory populated from real profiles in Supabase.
- Moderators and administrators can insert, delete, and move shared leaderboard levels. The database shifts affected ranks and recalculates each level's points; player totals refresh to follow the new positions.
- Players can customize their public profile with a preset emoji avatar and accent color. The allowed choices are validated by the database and edits remain restricted to the signed-in user's own profile.
- Each level has a Geometry Dash level ID stored as a digit-only text value. Existing levels can keep an empty ID until their real IDs are added.
- Public player stats rank accounts by points from accepted completions. A level counts once per player, and points automatically follow the level’s current list value.
- Admin-only staff management page with player search and role changes.
- Role changes run through a protected database RPC; the last administrator cannot be demoted.
- Profile edits are restricted to username, display name, and the approved avatar choices; players cannot edit their role.

## Supabase account setup

The frontend is configured for the Supabase project connected to this repository. The public browser configuration is in `supabase-config.js`. It contains only the Supabase project URL and publishable key. Publishable keys are designed to be public; database access is protected by Row Level Security. Never add a Supabase secret or service-role key to browser code.

The profile schema is in `supabase/schema.sql`. It creates public player profiles, profile ownership policies, a signup trigger, and database-enforced role restrictions. After the player-stats setup, apply `supabase/level-reordering-profile-customization.sql` to add secure level movement, automatic position-to-points synchronization, and profile avatar choices. Admin role management is provided by `public.admin_set_profile_role(uuid, text)`, defined in the Supabase migration `admin_staff_management`; only authenticated administrators can execute it. The first admin must be promoted manually by the project owner after creating an account:

```sql
update public.profiles set role = 'admin' where username = 'your_username';
```

For local testing, configure Authentication -> URL Configuration in the Supabase dashboard with your development URL (for example `http://127.0.0.1:5500/**`) and your deployed website URL.

## Local development

Open the folder in VS Code and run \`index.html\` with the Live Server extension. No npm installation or build step is required.

## Run submissions and moderation

Run proofs are submitted by signed-in players as HTTPS video links. Each record is stored in `public.run_submissions` with the submitting profile, selected level snapshot, notes, status and review metadata. Public player profiles show pending and accepted runs with their proof links; rejected runs disappear from public history. This is served through a separate public-history mirror table that contains only display fields, while the original submissions table keeps its existing owner/moderator access and private notes/review details. Admins and moderators can read the pending queue and decide each run once. Row Level Security enforces these rules in the database; hiding the moderation tab is only a UI convenience.

Apply `supabase/run-submissions.sql` in the Supabase SQL Editor if the migration has not already been applied. For an existing installation, apply `supabase/public-player-runs.sql` to enable public profile history. The schema grants access explicitly because automatic Data API grants are disabled. Direct video uploads are not included yet; this version stores public HTTPS video links.

## Important limitations

**The full list is not production-ready yet.** The leaderboard, level edits, run submissions and moderator decisions are database-backed. Direct video uploads, notifications, and a complete audit/history interface are future improvements.

## License

This repository is licensed under CC BY-NC. See the repository's license terms before reusing or distributing it.
