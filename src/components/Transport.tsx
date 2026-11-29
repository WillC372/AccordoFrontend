import { useCallback, useEffect, useRef, useState } from "react";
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

/** Barra de transporte. Consulta la posición al motor mientras reproduce. */
export function Transport({ hasAudio }: { hasAudio: boolean }) {
  const [state, setState] = useState<TransportView>(IDLE);
  const toast = useToast();
  const timer = useRef<number | null>(null);

  const apply = useCallback(
    async (fn: () => Promise<TransportView>) => {
      try {
        setState(await fn());
      } catch (e) {
        toast("error", errorMessage(e));
      }
    },
    [toast],
  );

  useEffect(() => {
    api.transport().then((st) => st && setState(st)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!state.playing) return;
    timer.current = window.setInterval(() => {
      api.transport().then((st) => st && setState(st)).catch(() => {});
    }, 80);
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current);
    };
  }, [state.playing]);

  const toggle = useCallback(() => apply(state.playing ? api.pause : api.play), [apply, state.playing]);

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
        onClick={() => apply(api.stop)}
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
