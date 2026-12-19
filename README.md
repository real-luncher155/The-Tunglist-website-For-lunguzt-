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

## Connect Supabase

1. Create a Supabase project at https://supabase.com/.
2. Open your project's **Connect** dialog (or **Project Settings -> API Keys**) and copy your Project URL and publishable key. Use the publishable key that starts with `sb_publishable_`; do not use the secret key.
3. Copy \`supabase-config.example.js\` to a new file named \`supabase-config.js\`.
4. Put your Project URL in \`url\` and your publishable/anon key in \`anonKey\`.
5. Do **not** put a service_role or secret key in browser code. The publishable/anon key is designed for public clients; database access must be protected by RLS.
6. In the Supabase dashboard, open **SQL Editor**, paste the contents of \`supabase/schema.sql\`, and run it.
7. In **Authentication -> URL Configuration**, set your local development URL (for example \`http://127.0.0.1:5500\`) and your deployed website URL as allowed redirect/site URLs.
8. Serve the project with VS Code Live Server, then create an account. If email confirmation is enabled, verify the email before signing in.
9. After creating your own account, assign the first admin role in the SQL Editor:
   \`update public.profiles set role = 'admin' where username = 'your_username';\`

The local \`supabase-config.js\` file is ignored by Git. Keep it on your machine and configure it separately in every deployment environment.

## Local development

Open the folder in VS Code and run \`index.html\` with the Live Server extension. No npm installation or build step is required.

## Important limitations

**This is not a production-ready list yet.** The new Supabase integration handles accounts and player profiles. The leaderboard, level edits, run submissions and moderation decisions still use browser localStorage in this milestone. They are not shared across visitors and are not protected database operations yet. Do not use the local moderation panel to make official decisions.

The next backend milestone should move levels and run submissions into Supabase tables with RLS policies, and make moderator actions run only through authorized database policies or trusted server-side functions.

## License

This repository is licensed under CC BY-NC. See the repository's license terms before reusing or distributing it.
