import { useEffect, useRef, useState } from "react";
import { Minimize2, Pause, Play, RotateCcw } from "lucide-react";
import { isSharingThisTab } from "./audioReactive";
import LampScene from "./LampScene";
import "./FocusView.css";

const IDLE_MS = 3000;

/** Call from a click: browsers only allow fullscreen in response to the user. */
export function enterFullscreen() {
  // Chrome keeps a shared tab's "fullscreen" inside its window, and pressing F11 would
  // then close the view. So only cover the page, and let F11 do the rest.
  if (isSharingThisTab()) return;
  // Where this is missing (iPhone Safari) the view still covers the whole page.
  document.documentElement.requestFullscreen?.().catch(() => {});
}

/** Also true after F11, which does not count as element fullscreen. */
const fillsScreen = () => window.matchMedia("(display-mode: fullscreen)").matches || window.innerHeight >= window.screen.height - 1;

type Props = {
  clock: string;
  caption: string;
  message: string;
  running: boolean;
  onToggle: () => void;
  onReset: () => void;
  onClose: () => void;
};

export default function FocusView({ clock, caption, message, running, onToggle, onReset, onClose }: Props) {
  const [idle, setIdle] = useState(false);
  const exitRef = useRef<HTMLButtonElement>(null);
  const [filled, setFilled] = useState(fillsScreen);

  useEffect(() => {
    const check = () => setFilled(fillsScreen());
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  const close = useRef(onClose);

  useEffect(() => { close.current = onClose; }, [onClose]);

  useEffect(() => {
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      else wake();
    };
    // Leaving browser fullscreen by Esc or a system gesture closes the view too.
    const onFullscreen = () => { if (!document.fullscreenElement) close.current(); };

    // Keeps the screen on while the timer is on show, where the browser supports it.
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock?.request("screen");
        if (closed) void next?.release();
        else lock = next ?? null;
      } catch { /* Refused, for example on low battery. */ }
    };

    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    exitRef.current?.focus({ preventScroll: true });
    wake();
    void keepAwake();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      void lock?.release();
      document.documentElement.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("visibilitychange", keepAwake);
    };
  }, []);

  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onClose();
  };

  return <section className={idle ? "mw-focus is-idle" : "mw-focus"} role="dialog" aria-modal="true" aria-label="Fullscreen timer">
    <LampScene chars={clock.length} reserveBottom={92} />
    <p className="mw-focus-caption">{caption}</p>
    <div className="mw-focus-clock">{clock}</div>
    {message && <p className="mw-focus-message" role="status">{message}</p>}
    {!filled && isSharingThisTab() && <p className="mw-focus-message" role="status">For true fullscreen, exit, turn Music Sync off and on, and share Entire screen with system audio.</p>}
    <div className="mw-focus-controls">
      <button type="button" className="mw-focus-button" onClick={onReset} title="Reset" aria-label="Reset"><RotateCcw size={22} /></button>
      <button type="button" className="mw-focus-button" onClick={onToggle} title={running ? "Pause" : "Start"} aria-label={running ? "Pause" : "Start"}>{running ? <Pause size={24} /> : <Play size={24} />}</button>
      <button type="button" className="mw-focus-button" ref={exitRef} onClick={exit} title="Exit fullscreen (Esc)" aria-label="Exit fullscreen"><Minimize2 size={22} /></button>
    </div>
  </section>;
}
