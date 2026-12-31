# MindWave

MindWave is a responsive study workspace combining focus timers, music, task planning, notes, analytics, cloud sync and AI-powered self-tests from uploaded study material.

## Local development
1. Install Node.js LTS.
2. Run `npm install`.
3. Create `.env.local` using the variables below.
4. Run `npm run dev` for Vite and `npm run ai` for the local Gemini API server.

## Environment variables
- `GEMINI_API_KEY` — server-only Gemini API key (required for AI endpoints)
- `GEMINI_MODEL` — optional primary Gemini model
- `GEMINI_FALLBACK_MODELS` — optional comma-separated fallback models
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase publishable/anon key
- `VITE_SPOTIFY_CLIENT_ID` — Spotify app client ID

Never commit `.env.local` or real secrets. `VITE_` values are embedded in the frontend at build time; `GEMINI_API_KEY` must remain server-side.

## Render deployment
Create a Node Web Service with build command `npm install && npm run build` and start command `npm start`. Add environment variables in Render before the build. The Express server serves both the built Vite app and `/api` endpoints.

After deployment, add the exact public HTTPS URL to Supabase Auth URL Configuration and Spotify Redirect URIs. Run `supabase/mindwave_schema.sql` once in Supabase SQL Editor if the cloud-sync table has not already been created.
