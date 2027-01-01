import { useEffect, useRef, useState } from "react";
import { Music2, Pause, Play, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { getSpotifyAccessToken, getSpotifyPlaylistTrackUris } from "./spotifyAuth";

type Track = { name: string; artists: { name: string }[]; album?: { images?: { url: string }[] } };
type PlaybackState = { paused: boolean; shuffle?: boolean; track_window: { current_track: Track } };
type SpotifySdkPlayer = {
  addListener: (event: string, callback: (payload: unknown) => void) => boolean;
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void>;
  togglePlay: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
};
type SpotifySdk = { Player: new (options: { name: string; volume: number; getOAuthToken: (callback: (token: string) => void) => void }) => SpotifySdkPlayer };

declare global {
  interface Window {
    Spotify?: SpotifySdk;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

let sdkPromise: Promise<void> | null = null;
function loadSpotifySdk() {
  if (window.Spotify) return Promise.resolve();
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<void>((resolve, reject) => {
    const prior = window.onSpotifyWebPlaybackSDKReady;
    window.onSpotifyWebPlaybackSDKReady = () => { prior?.(); resolve(); };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://sdk.scdn.co/spotify-player.js"]');
    if (existing) {
      existing.addEventListener("error", () => reject(new Error("Spotify's playback player could not load.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    script.onerror = () => reject(new Error("Spotify's playback player could not load."));
    document.body.appendChild(script);
  }).catch(error => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}

export default function SpotifyPlayer({ playlistId }: { playlistId: string }) {
  const playerRef = useRef<SpotifySdkPlayer | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const [paused, setPaused] = useState(true);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [track, setTrack] = useState<Track | null>(null);
  const [playingPlaylistId, setPlayingPlaylistId] = useState("");
  const [status, setStatus] = useState("Connecting the MindWave player to Spotify…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let player: SpotifySdkPlayer | null = null;
    loadSpotifySdk().then(() => {
      if (cancelled || !window.Spotify) return;
      player = new window.Spotify.Player({
        name: "MindWave",
        volume: 0.7,
        getOAuthToken: callback => {
          getSpotifyAccessToken().then(token => {
            if (token) callback(token);
            else setStatus("Reconnect Spotify to enable playback in MindWave.");
          }).catch(error => setStatus(error instanceof Error ? error.message : "Spotify sign-in needs to be refreshed."));
        },
      });
      playerRef.current = player;
      player.addListener("ready", payload => {
        const id = (payload as { device_id?: string }).device_id || "";
        if (!cancelled) {
          setDeviceId(id);
          setStatus(id ? "Ready to play in MindWave." : "Spotify player is not ready yet.");
        }
      });
      player.addListener("not_ready", () => {
        if (!cancelled) { setDeviceId(""); setStatus("Spotify disconnected the MindWave player. Reconnect or try again."); }
      });
      player.addListener("player_state_changed", payload => {
        if (cancelled) return;
        const state = payload as PlaybackState | null;
        setPaused(state?.paused ?? true);
        setTrack(state?.track_window.current_track ?? null);
        if (state) setStatus(state.paused ? "Paused in MindWave." : "Playing in MindWave.");
      });
      for (const event of ["initialization_error", "authentication_error", "account_error", "playback_error"]) {
        player.addListener(event, payload => {
          if (cancelled) return;
          const message = (payload as { message?: string }).message || "Spotify could not start in-app playback.";
          setStatus(event === "account_error" ? "Spotify Premium is required for full playback inside MindWave." : message);
        });
      }
      player.connect().then(connected => {
        if (!cancelled && !connected) setStatus("Could not connect the MindWave player to Spotify. Try again.");
      }).catch(() => { if (!cancelled) setStatus("Could not connect the MindWave player to Spotify."); });
    }).catch(error => {
      if (!cancelled) setStatus(error instanceof Error ? error.message : "Spotify's playback player could not load.");
    });
    return () => {
      cancelled = true;
      player?.disconnect();
      playerRef.current = null;
    };
  }, []);

  const startPlaylist = async () => {
    const player = playerRef.current;
    if (!player || !deviceId) { setStatus("Wait for the MindWave player to connect, then try again."); return; }
    setBusy(true);
    try {
      await player.activateElement?.();
      const token = await getSpotifyAccessToken();
      if (!token) throw new Error("Reconnect Spotify to allow full playback inside MindWave.");
      setStatus("Turning shuffle off and starting your playlist…");
      const trackUris = await getSpotifyPlaylistTrackUris(token, playlistId);\n      if (!trackUris.length) throw new Error("This playlist has no playable tracks available to this Spotify account.");\n      const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
      const shuffleResponse = await fetch(`https://api.spotify.com/v1/me/player/shuffle?state=false&device_id=${encodeURIComponent(deviceId)}`, {
        method: "PUT",
        headers,
      });
      if (!shuffleResponse.ok) {
        const data = await shuffleResponse.json().catch(() => ({}));
        if (shuffleResponse.status === 403) throw new Error("Spotify did not allow MindWave to turn shuffle off. Reconnect Spotify and approve playback controls.");
        throw new Error(data.error?.message || `Spotify shuffle could not be turned off (HTTP ${shuffleResponse.status}).`);
      }
      await new Promise(resolve => window.setTimeout(resolve, 300));
      const stateResponse = await fetch("https://api.spotify.com/v1/me/player", { headers: { Authorization: `Bearer ${token}` } });
      if (stateResponse.ok) {
        const state = await stateResponse.json().catch(() => null);
        if (state?.device?.id === deviceId && state.shuffle_state === true) {
          const retryResponse = await fetch(`https://api.spotify.com/v1/me/player/shuffle?state=false&device_id=${encodeURIComponent(deviceId)}`, {
            method: "PUT",
            headers,
          });
          if (!retryResponse.ok) throw new Error("Spotify could not turn shuffle off. Reconnect Spotify and approve playback controls.");
          await new Promise(resolve => window.setTimeout(resolve, 300));
        }
      }
      const response = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ uris: trackUris, position_ms: 0 }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 403) throw new Error("Spotify could not start in MindWave. Confirm this is a Premium account and that this Spotify app is allowed to use playback.");
        throw new Error(data.error?.message || `Spotify playback could not start (HTTP ${response.status}).`);
      }
      setPlayingPlaylistId(playlistId);
      setStatus("Playing the selected playlist in order.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Spotify playback could not start.");
    } finally {
      setBusy(false);
    }
  };

  const runControl = async (action: "togglePlay" | "nextTrack" | "previousTrack") => {
    try { await playerRef.current?.[action](); }
    catch { setStatus("Spotify could not apply that playback control. Try again."); }
  };

  const toggleShuffle = async () => {
    if (!deviceId) return;
    const nextState = !shuffleOn;
    try {
      const token = await getSpotifyAccessToken();
      if (!token) throw new Error("Reconnect Spotify to change shuffle.");
      const response = await fetch(`https://api.spotify.com/v1/me/player/shuffle?state=${nextState}&device_id=${encodeURIComponent(deviceId)}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Spotify couldn't change shuffle (HTTP ${response.status}).`);
      setShuffleOn(nextState);
      setStatus(nextState ? "Shuffle is on." : "Shuffle is off. Playlist order is active.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Spotify couldn't change shuffle.");
    }
  };

  return <div className="mindwave-spotify-player" aria-label="Spotify player inside MindWave">
    <div className="mindwave-player-now">
      {track?.album?.images?.[0]?.url ? <img src={track.album.images[0].url} alt="" /> : <div className="mindwave-player-art"><Music2 size={22}/></div>}
      <div className="mindwave-player-track"><b>{track?.name || "Play a playlist"}</b><span>{track?.artists.map(artist => artist.name).join(", ") || "Full playback inside MindWave"}</span></div>
    </div>
    <div className="mindwave-player-controls">
      <button type="button" aria-label="Previous track" disabled={!deviceId || busy} onClick={() => void runControl("previousTrack")}><SkipBack size={18}/></button>
      <button type="button" className={shuffleOn ? "mindwave-player-shuffle is-on" : "mindwave-player-shuffle"} aria-label={shuffleOn ? "Turn shuffle off" : "Turn shuffle on"} aria-pressed={shuffleOn} disabled={!deviceId || busy} onClick={() => void toggleShuffle()} title={shuffleOn ? "Shuffle is on" : "Shuffle is off"}><Shuffle size={17}/></button>
      <button type="button" className="mindwave-player-main" disabled={!deviceId || busy} onClick={playingPlaylistId === playlistId && !paused ? () => void runControl("togglePlay") : () => void startPlaylist()} aria-label={playingPlaylistId === playlistId && !paused ? "Pause" : "Play"}>{playingPlaylistId === playlistId && !paused ? <Pause size={19} fill="currentColor"/> : <Play size={19} fill="currentColor"/>}</button>
      <button type="button" aria-label="Next track" disabled={!deviceId || busy} onClick={() => void runControl("nextTrack")}><SkipForward size={18}/></button>
      <button type="button" className="mindwave-player-start" disabled={!deviceId || busy} onClick={() => void startPlaylist()}>{busy ? "Starting…" : "Play playlist"}</button>
    </div>
    <p className="mindwave-player-status" role="status">{status} · Shuffle {shuffleOn ? "on" : "off"}</p>
  </div>;
}
