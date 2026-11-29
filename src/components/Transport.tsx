import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pause, Play, Square } from "lucide-react";
import { api, type TransportView } from "../lib/api";
import { errorMessage, t } from "../i18n";
import { useToast } from "./Toasts";

export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(3).padStart(6, "0")}`;
}

const IDLE: TransportView = { available: false, playing: false, positionSeconds: 0, lengthSeconds: 0, device: null };

interface TransportApi {
  state: TransportView;
  toggle: () => void;
  stop: () => void;
  seek: (seconds: number) => void;
  refresh: () => void;
}

const TransportContext = createContext<TransportApi>({
  state: IDLE,
  toggle: () => {},
  stop: () => {},
  seek: () => {},
  refresh: () => {},
});

export function useTransport() {
  return useContext(TransportContext);
}

/** Estado del transporte compartido por la cabecera y el editor de audio. */
export function TransportProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TransportView>(IDLE);
  const toast = useToast();
  const timer = useRef<number | null>(null);

  const apply = useCallback(
    async (fn: () => Promise<TransportView>) => {
      try {
        const st = await fn();
        if (st) setState(st);
      } catch (e) {
        toast("error", errorMessage(e));
      }
    },
    [toast],
  );

  const refresh = useCallback(() => {
    api
      .transport()
      .then((st) => st && setState(st))
      .catch(() => {});
  }, []);

  useEffect(refresh, [refresh]);

  useEffect(() => {
    if (!state.playing) return;
    timer.current = window.setInterval(refresh, 50);
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current);
    };
  }, [state.playing, refresh]);

  const value = useMemo<TransportApi>(
    () => ({
      state,
      toggle: () => apply(state.playing ? api.pause : api.play),
      stop: () => apply(api.stop),
      seek: (seconds: number) => apply(() => api.seek(seconds)),
      refresh,
    }),
    [state, apply, refresh],
  );

  return <TransportContext.Provider value={value}>{children}</TransportContext.Provider>;
}

/** Botones y código de tiempo. Barra espaciadora: reproducir/pausa. */
export function Transport({ hasAudio }: { hasAudio: boolean }) {
  const { state, toggle, stop } = useTransport();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.code !== "Space" || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag) || !hasAudio) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, hasAudio]);

  return (
    <div className="transport" role="group" aria-label={t("transport.label")}>
      <button
        className="btn icon-btn"
        disabled={!hasAudio}
        onClick={toggle}
        title={state.playing ? t("transport.pause") : t("transport.play")}
        aria-label={state.playing ? t("transport.pause") : t("transport.play")}
      >
        {state.playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button
        className="btn icon-btn"
        disabled={!hasAudio || !state.available}
        onClick={stop}
        title={t("transport.stop")}
        aria-label={t("transport.stop")}
      >
        <Square size={14} />
      </button>
      <span className="timecode" aria-label={t("transport.position")} title={state.device ?? undefined}>
        {formatTime(state.positionSeconds)} <span className="muted">/ {formatTime(state.lengthSeconds)}</span>
      </span>
    </div>
  );
}
