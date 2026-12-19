# The Tunglist

A Geometry Dash extreme demon list website.

## Current milestone: frontend prototype

This first version is a static HTML/CSS/JavaScript prototype. It includes:

- A responsive leaderboard with search and Top 10 / Top 25 filters.
- A level insertion form. The level array order is the ranking, so inserting at position n automatically moves every existing level at n and below down one position.
- A run submission form that accepts an HTTPS video URL.
- A moderation queue with accept/reject actions.
- A sample staff directory.

## Run it locally

No build tools or package installation are needed.

1. Clone or download this repository.
2. Open index.html in a browser, or use VS Code's Live Server extension.
3. Try adding a level at position 1 or 4, then check how the ranking changes.
4. Submit a test run and open the Moderation tab to review it.

## Important prototype limitations

This is **not production-ready**:

- Levels and submissions are stored in the browser's localStorage, so they are only visible in that browser.
- There is no real account system or moderator authentication. The demo moderation and level-management controls are not protected.
- Video proof is a link; files are not uploaded.
- The leaderboard and staff profiles are sample data, not an official ranking or real staff roster.

The planned next milestone is Supabase: database-backed levels and submissions, user accounts, moderator roles enforced with Row Level Security, and secure video storage.

## License

This repository is licensed under CC BY-NC. See the repository's license terms before reusing or distributing it.
