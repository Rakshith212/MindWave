const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string;
const REDIRECT_URI = (import.meta.env.VITE_SPOTIFY_REDIRECT_URI as string | undefined)?.trim() || `${window.location.origin}/`;
const SCOPES = "playlist-read-private playlist-read-collaborative user-read-private streaming user-modify-playback-state user-read-playback-state";
const VERIFIER_KEY = "studyspace_spotify_verifier";
const STATE_KEY = "studyspace_spotify_state";
const TOKEN_KEY = "mindwave_spotify_tokens_v2";
type StoredTokens = { access_token: string; refresh_token: string; expires_at: number };
let finishPromise: Promise<string | null> | null = null;
function saveTokens(data: {access_token:string;refresh_token?:string;expires_in?:number}) {
  const previous = readTokens();
  const tokens: StoredTokens = { access_token: data.access_token, refresh_token: data.refresh_token || previous?.refresh_token || "", expires_at: Date.now() + Math.max(60, data.expires_in || 3600) * 1000 };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens)); return tokens.access_token;
}
function readTokens(): StoredTokens | null {
  try { const value = localStorage.getItem(TOKEN_KEY); if (!value) return null; const parsed = JSON.parse(value) as StoredTokens; return parsed.access_token && parsed.refresh_token && Number.isFinite(parsed.expires_at) ? parsed : null; } catch { return null; }
}
export function clearSpotifyTokens() { localStorage.removeItem(TOKEN_KEY); }
export async function getSpotifyAccessToken(): Promise<string | null> {
  const tokens = readTokens(); if (!tokens) return null;
  if (Date.now() < tokens.expires_at - 60_000) return tokens.access_token;
  const body = new URLSearchParams({ client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: tokens.refresh_token });
  const response = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.error_description || data.error || `HTTP ${response.status}`;
    if (response.status === 400 || response.status === 401) {
      clearSpotifyTokens();
      throw new Error("Your Spotify session expired. Please connect Spotify again.");
    }
    throw new Error(`Spotify token refresh failed: ${detail}. Try again shortly.`);
  }
  return saveTokens(data);
}
function base64url(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""); }
async function challenge(verifier: string) { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)); return base64url(new Uint8Array(digest)); }
export async function beginSpotifyLogin() {
  if (!CLIENT_ID) throw new Error("Spotify Client ID is missing. Check your environment variables.");
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(64))); const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(VERIFIER_KEY, verifier); localStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({ client_id: CLIENT_ID, response_type: "code", redirect_uri: REDIRECT_URI, scope: SCOPES, state, code_challenge_method: "S256", code_challenge: await challenge(verifier) });
  window.location.assign("https://accounts.spotify.com/authorize?" + params.toString());
}
export function finishSpotifyLogin(): Promise<string | null> {
  if (finishPromise) return finishPromise;
  finishPromise = (async (): Promise<string | null> => {
    const params = new URLSearchParams(window.location.search); const cleanUrl = () => window.history.replaceState({}, document.title, window.location.pathname);
    const spotifyError = params.get("error");
    if (spotifyError) { cleanUrl(); throw new Error(spotifyError === "access_denied" ? "Spotify access was declined. Click Connect Spotify and choose Agree again." : `Spotify authorization error: ${spotifyError}`); }
    const code = params.get("code"); if (!code) return null;
    const state = params.get("state"); const verifier = localStorage.getItem(VERIFIER_KEY);
    if (!state || state !== localStorage.getItem(STATE_KEY) || !verifier) { cleanUrl(); localStorage.removeItem(VERIFIER_KEY); localStorage.removeItem(STATE_KEY); throw new Error("Spotify sign-in session is invalid or expired. Click Connect Spotify and approve again."); }
    const body = new URLSearchParams({ client_id: CLIENT_ID, grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: verifier });
    const response = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    const data = await response.json().catch(() => ({})); cleanUrl();
    if (!response.ok) { localStorage.removeItem(VERIFIER_KEY); localStorage.removeItem(STATE_KEY); const detail = data.error_description || data.error || `HTTP ${response.status}`; throw new Error(`Spotify token exchange failed: ${detail}. Confirm the dashboard redirect URI is exactly ${REDIRECT_URI}`); }
    localStorage.removeItem(VERIFIER_KEY); localStorage.removeItem(STATE_KEY); return saveTokens(data);
  })().finally(() => { finishPromise = null; });
  return finishPromise;
}
export async function getSpotifyPlaylists(token: string) {
  const all: {id:string;name:string;images?:{url:string}[];tracks?:{total:number};owner?:{display_name:string}}[] = [];
  let url: string | null = "https://api.spotify.com/v1/me/playlists?limit=50";
  while (url) { const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } }); const data = await response.json().catch(() => ({})); if (!response.ok) { const detail = data.error?.message || data.error_description || `HTTP ${response.status}`; const guidance = response.status === 403 ? " Check the Spotify app access tier, approved users, and playlist scopes in the Spotify Developer Dashboard." : ""; throw new Error(`Spotify playlist request failed: ${detail}.${guidance}`); } all.push(...(data.items || [])); url = data.next; }
  return all;
}
export async function getSpotifyPlaylistTrackUris(token: string, playlistId: string): Promise<string[]> {
  const uris: string[] = [];
  let url: string | null = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/items?limit=100&market=from_token&fields=items(item(type,uri,is_playable,is_local)),next`;
  while (url) {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data.error?.message || data.error_description || `HTTP ${response.status}`;
      throw new Error(`Spotify playlist tracks request failed: ${detail}.`);
    }
    for (const entry of data.items || []) {
      const item = entry.item || entry.track;
      if (item?.type === "track" && item.uri && item.is_local !== true && item.is_playable !== false) uris.push(item.uri);
    }
    url = data.next || null;
  }
  return uris;
}
