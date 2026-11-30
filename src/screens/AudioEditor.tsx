import { useCallback, useEffect, useRef, useState } from "react";
import { Circle, Copy, Gauge, Mic2, Music4, Scissors, Square, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  api,
  clipPayload,
  newId,
  type ClipView,
  type DomainCommand,
  type InstrumentView,
  type PeaksView,
  type ProjectView,
  type RecordingView,
  type SeparationMode,
  type TrackView,
} from "../lib/api";
import { FAMILIES } from "./ScoreEditor";
import { errorMessage, t } from "../i18n";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toasts";
import { formatTime, useTransport } from "../components/Transport";

type Run = (cmd: DomainCommand) => Promise<void>;

/** Ancho de la columna de cabeceras de pista (px). */
export const LABEL_WIDTH = 200;
/** Niveles de zoom en píxeles por segundo. */
export const ZOOM_LEVELS = [10, 20, 40, 60, 100, 160, 250, 400];
const DEFAULT_ZOOM = 3;
const RULER_STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
const LANE_HEIGHT = 72;
const MAX_CANVAS = 16_384;

// ---------- Picos (con caché por medio) ----------

const peaksCache = new Map<string, Promise<PeaksView>>();

export function clearPeaksCache() {
  peaksCache.clear();
}

function usePeaks(assetId: string): PeaksView | null {
  const [peaks, setPeaks] = useState<PeaksView | null>(null);
  useEffect(() => {
    let alive = true;
    let p = peaksCache.get(assetId);
    if (!p) {
      p = api.assetPeaks(assetId);
      peaksCache.set(assetId, p);
      p.catch(() => peaksCache.delete(assetId));
    }
    p.then((v) => alive && setPeaks(v)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [assetId]);
  return peaks;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#C9A96A";
}

function Waveform({
  clip,
  peaks,
  pps,
  sampleRate,
  color,
  width,
}: {
  clip: ClipView;
  peaks: PeaksView | null;
  pps: number;
  sampleRate: number;
  color: number;
  width: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = Math.max(1, Math.min(MAX_CANVAS, Math.floor(width)));
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !peaks || peaks.min.length === 0) return;
    const h = canvas.height;
    const mid = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = cssVar(`--track-${color % 8}`);
    // Muestras del proyecto → muestras del medio → índice de pico.
    const ratio = peaks.sampleRate / sampleRate / peaks.framesPerPeak;
    const framesPerPixel = sampleRate / pps;
    for (let x = 0; x < w; x++) {
      const from = (clip.sourceOffsetFrame + x * framesPerPixel) * ratio;
      const to = (clip.sourceOffsetFrame + (x + 1) * framesPerPixel) * ratio;
      let lo = 127;
      let hi = -127;
      for (let i = Math.floor(from); i < Math.max(Math.floor(from) + 1, Math.ceil(to)); i++) {
        if (i >= peaks.min.length) break;
        lo = Math.min(lo, peaks.min[i]);
        hi = Math.max(hi, peaks.max[i]);
      }
      if (hi < lo) continue;
      const top = mid - (hi / 127) * mid;
      const bottom = mid - (lo / 127) * mid;
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  }, [peaks, clip.sourceOffsetFrame, pps, sampleRate, color, w]);
  return <canvas ref={ref} width={w} height={LANE_HEIGHT - 16} className="waveform" aria-hidden />;
}

// ---------- Editor ----------

interface Selection {
  track: string;
  clip: string;
}

export function AudioEditor({
  project,
  run,
  setProject,
}: {
  project: ProjectView;
  run: Run;
  setProject?: (p: ProjectView) => void;
}) {
  const [processing, setProcessing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [separating, setSeparating] = useState(false);
  const { state: transport, seek } = useTransport();
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [drag, setDrag] = useState<{ clip: string; dx: number } | null>(null);
  const dragStart = useRef<{ x: number; clip: ClipView; track: string } | null>(null);

  const pps = ZOOM_LEVELS[zoom];
  const sr = project.sampleRate;
  const tracks = project.tracks.filter((tr) => tr.kind === "audio");
  const endSeconds = Math.max(0, ...tracks.flatMap((tr) => tr.clips.map((c) => (c.startFrame + c.lengthFrames) / sr)));
  const totalSeconds = Math.max(30, Math.ceil(endSeconds + 10));
  const laneWidth = totalSeconds * pps;

  const find = useCallback(
    (sel: Selection | null): { track: TrackView; clip: ClipView } | null => {
      if (!sel) return null;
      const track = project.tracks.find((tr) => tr.id === sel.track);
      const clip = track?.clips.find((c) => c.id === sel.clip);
      return track && clip ? { track, clip } : null;
    },
    [project.tracks],
  );
  const current = find(selected);

  const replace = useCallback(
    (label: string, track: string, remove: string[], add: ClipView[]) =>
      run({ type: "replace_clips", label, track, remove, add: add.map(clipPayload) }),
    [run],
  );

  const moveBy = useCallback(
    (seconds: number) => {
      if (!current) return;
      const start = Math.max(0, Math.round(current.clip.startFrame + seconds * sr));
      if (start !== current.clip.startFrame) {
        replace("cmd.move_clip", current.track.id, [current.clip.id], [{ ...current.clip, startFrame: start }]);
      }
    },
    [current, replace, sr],
  );

  const splitAtPlayhead = useCallback(() => {
    if (!current) return;
    const { clip, track } = current;
    const at = Math.round(transport.positionSeconds * sr);
    const cut = at - clip.startFrame;
    if (cut <= 0 || cut >= clip.lengthFrames) return;
    const left: ClipView = { ...clip, lengthFrames: cut };
    const right: ClipView = {
      ...clip,
      id: newId(),
      startFrame: at,
      sourceOffsetFrame: clip.sourceOffsetFrame + cut,
      lengthFrames: clip.lengthFrames - cut,
    };
    replace("cmd.split_clip", track.id, [clip.id], [left, right]);
  }, [current, replace, sr, transport.positionSeconds]);

  const duplicate = useCallback(() => {
    if (!current) return;
    const { clip, track } = current;
    const copy: ClipView = { ...clip, id: newId(), startFrame: clip.startFrame + clip.lengthFrames };
    replace("cmd.duplicate_clip", track.id, [], [copy]).then(() => setSelected({ track: track.id, clip: copy.id }));
  }, [current, replace]);

  const remove = useCallback(() => {
    if (!current) return;
    replace("cmd.delete_clip", current.track.id, [current.clip.id], []);
    setSelected(null);
  }, [current, replace]);

  const canSplit =
    !!current &&
    transport.positionSeconds * sr > current.clip.startFrame &&
    transport.positionSeconds * sr < current.clip.startFrame + current.clip.lengthFrames;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || !current) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        remove();
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        splitAtPlayhead();
      } else if (e.key.toLowerCase() === "d" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        duplicate();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        moveBy((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 0.1));
      } else if (e.key === "Escape") {
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, remove, splitAtPlayhead, duplicate, moveBy]);

  if (tracks.length === 0) {
    return (
      <div className="audio-editor">
        <div className="empty" style={{ margin: 24 }}>
          <strong>{t("audio.empty_title")}</strong>
          <span className="small">{t("audio.empty_body")}</span>
        </div>
      </div>
    );
  }

  const step = RULER_STEPS.find((s) => s * pps >= 70) ?? 300;
  const ticks = Array.from({ length: Math.floor(totalSeconds / step) + 1 }, (_, i) => i * step);

  const onClipPointerDown = (e: React.PointerEvent, track: TrackView, clip: ClipView) => {
    e.stopPropagation();
    setSelected({ track: track.id, clip: clip.id });
    dragStart.current = { x: e.clientX, clip, track: track.id };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onClipPointerMove = (e: React.PointerEvent) => {
    const d = dragStart.current;
    if (d && Number.isFinite(e.clientX)) setDrag({ clip: d.clip.id, dx: e.clientX - d.x });
  };
  const onClipPointerUp = (e: React.PointerEvent) => {
    const d = dragStart.current;
    dragStart.current = null;
    setDrag(null);
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!Number.isFinite(dx) || Math.abs(dx) < 3) return;
    const start = Math.max(0, Math.round(d.clip.startFrame + (dx / pps) * sr));
    replace("cmd.move_clip", d.track, [d.clip.id], [{ ...d.clip, startFrame: start }]);
  };

  return (
    <div className="audio-editor">
      <div className="audio-toolbar" role="toolbar" aria-label={t("audio.toolbar")}>
        <button className="btn icon-btn" title={t("audio.zoom_out")} aria-label={t("audio.zoom_out")} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
          <ZoomOut size={16} />
        </button>
        <span className="small muted zoom-label">{t("audio.zoom_value", { pps })}</span>
        <button
          className="btn icon-btn"
          title={t("audio.zoom_in")}
          aria-label={t("audio.zoom_in")}
          disabled={zoom === ZOOM_LEVELS.length - 1}
          onClick={() => setZoom(zoom + 1)}
        >
          <ZoomIn size={16} />
        </button>
        <span className="toolbar-sep" aria-hidden />
        {setProject && <RecordControl setProject={setProject} />}
        <span className="toolbar-sep" aria-hidden />
        <button className="btn" disabled={!canSplit} onClick={splitAtPlayhead} title={t("audio.split_hint")}>
          <Scissors size={16} /> {t("audio.split")}
        </button>
        <button className="btn" disabled={!current} onClick={duplicate} title="Ctrl+D">
          <Copy size={16} /> {t("audio.duplicate")}
        </button>
        <button className="btn" disabled={!current} onClick={remove} title={t("audio.delete_hint")}>
          <Trash2 size={16} /> {t("audio.delete")}
        </button>
        <button className="btn" disabled={!current || !setProject} onClick={() => setProcessing(true)}>
          <Gauge size={16} /> {t("audio.tempo_pitch")}
        </button>
        <button className="btn" disabled={!current || !setProject} onClick={() => setSeparating(true)}>
          <Mic2 size={16} /> {t("separate.button")}
        </button>
        <button className="btn" disabled={!current || !setProject} onClick={() => setTranscribing(true)}>
          <Music4 size={16} /> {t("transcribe.button")}
        </button>
        <span className="small muted audio-hint">{t("audio.keyboard_hint")}</span>
      </div>

      <div className="timeline" onPointerDown={() => setSelected(null)}>
        <div className="timeline-inner" style={{ width: LABEL_WIDTH + laneWidth }}>
          <div className="timeline-row ruler-row">
            <div className="track-header corner" />
            <div
              className="ruler"
              style={{ width: laneWidth }}
              role="slider"
              tabIndex={0}
              aria-label={t("audio.ruler")}
              aria-valuemin={0}
              aria-valuemax={totalSeconds}
              aria-valuenow={Math.round(transport.positionSeconds * 10) / 10}
              aria-valuetext={formatTime(transport.positionSeconds)}
              onPointerDown={(e) => {
                e.stopPropagation();
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const seconds = (e.clientX - rect.left) / pps;
                if (Number.isFinite(seconds)) seek(Math.max(0, seconds));
              }}
              onKeyDown={(e) => {
                if (e.key === "Home") seek(0);
              }}
            >
              {ticks.map((s) => (
                <span key={s} className="tick" style={{ left: s * pps }}>
                  {formatTick(s, step)}
                </span>
              ))}
            </div>
          </div>

          {tracks.map((tr) => (
            <div key={tr.id} className="timeline-row">
              <div className="track-header">
                <span className="track-swatch" style={{ background: `var(--track-${tr.color % 8})` }} aria-hidden />
                <span className="ellipsis" title={tr.name}>
                  {tr.name}
                </span>
                {tr.mute && <span className="badge warn">M</span>}
                {tr.solo && <span className="badge info">S</span>}
              </div>
              <div className="lane" style={{ width: laneWidth, height: LANE_HEIGHT }}>
                {tr.clips.map((c) => (
                  <ClipBox
                    key={c.id}
                    track={tr}
                    clip={c}
                    pps={pps}
                    sampleRate={sr}
                    selected={selected?.clip === c.id}
                    dx={drag?.clip === c.id ? drag.dx : 0}
                    onPointerDown={(e) => onClipPointerDown(e, tr, c)}
                    onPointerMove={onClipPointerMove}
                    onPointerUp={onClipPointerUp}
                    onSelect={() => setSelected({ track: tr.id, clip: c.id })}
                  />
                ))}
              </div>
            </div>
          ))}

          <div className="playhead" style={{ left: LABEL_WIDTH + transport.positionSeconds * pps }} aria-hidden />
        </div>
      </div>
      {current && setProject && (
        <SeparateDialog
          open={separating}
          onClose={() => setSeparating(false)}
          onRun={async (mode) => {
            setProject(await api.separateClip(current.track.id, current.clip.id, mode));
            setSeparating(false);
          }}
        />
      )}
      {current && setProject && (
        <TranscribeDialog
          open={transcribing}
          onClose={() => setTranscribing(false)}
          onRun={async (instrumentId, ignoreWeak, instrumentRange) => {
            const r = await api.transcribeClip(current.track.id, current.clip.id, instrumentId, ignoreWeak, instrumentRange);
            setProject(r.project);
            setTranscribing(false);
            return r.noteCount;
          }}
        />
      )}
      {current && setProject && (
        <ProcessDialog
          open={processing}
          onClose={() => setProcessing(false)}
          onApply={async (mode, tempo, semis) => {
            await api
              .processClip(current.track.id, current.clip.id, mode, tempo, semis)
              .then((p) => {
                setProject(p);
                setProcessing(false);
              });
          }}
        />
      )}
    </div>
  );
}

function formatTick(seconds: number, step: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const text = step < 1 ? s.toFixed(step < 0.5 ? 2 : 1).padStart(step < 0.5 ? 5 : 4, "0") : String(Math.round(s)).padStart(2, "0");
  return `${m}:${text}`;
}

function ClipBox({
  track,
  clip,
  pps,
  sampleRate,
  selected,
  dx,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onSelect,
}: {
  track: TrackView;
  clip: ClipView;
  pps: number;
  sampleRate: number;
  selected: boolean;
  dx: number;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
  onSelect: () => void;
}) {
  const peaks = usePeaks(clip.assetId);
  const left = (clip.startFrame / sampleRate) * pps + dx;
  const width = (clip.lengthFrames / sampleRate) * pps;
  const start = clip.startFrame / sampleRate;
  const end = (clip.startFrame + clip.lengthFrames) / sampleRate;
  return (
    <div
      className={`clip ${selected ? "selected" : ""}`}
      style={{ left: Math.max(0, left), width, borderColor: `var(--track-${track.color % 8})` }}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={t("audio.clip_label", { track: track.name, start: formatTime(start), end: formatTime(end) })}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onFocus={onSelect}
    >
      <Waveform clip={clip} peaks={peaks} pps={pps} sampleRate={sampleRate} color={track.color} width={width} />
    </div>
  );
}

/** Grabación desde la entrada de audio en la posición del cursor. */
function RecordControl({ setProject }: { setProject: (p: ProjectView) => void }) {
  const [status, setStatus] = useState<RecordingView | null>(null);
  const [playAlong, setPlayAlong] = useState(true);
  const [level, setLevel] = useState(0);
  const toast = useToast();
  const { refresh } = useTransport();
  const recording = !!status?.recording;

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      api
        .recordingStatus()
        .then((s) => {
          setStatus(s);
          setLevel(s.peak);
        })
        .catch(() => {});
    }, 200);
    return () => window.clearInterval(id);
  }, [recording]);

  const start = async () => {
    try {
      setStatus(await api.startRecording(playAlong));
      refresh();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };
  const stop = async () => {
    try {
      setProject(await api.stopRecording());
      toast("success", t("record.done"));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setStatus(null);
      setLevel(0);
      refresh();
    }
  };
  const cancel = async () => {
    await api.cancelRecording().catch(() => {});
    setStatus(null);
    setLevel(0);
    refresh();
  };

  if (!recording) {
    return (
      <>
        <button className="btn" onClick={start} title={t("record.hint")}>
          <Circle size={14} className="record-dot" /> {t("record.start")}
        </button>
        <label className="check small">
          <input type="checkbox" checked={playAlong} onChange={(e) => setPlayAlong(e.target.checked)} /> {t("record.play_along")}
        </label>
      </>
    );
  }
  const db = level > 0 ? 20 * Math.log10(level) : -60;
  return (
    <div className="record-live" role="status" aria-label={t("record.live", { time: formatTime(status!.seconds) })}>
      <span className="record-dot pulse" aria-hidden>
        ●
      </span>
      <span className="mono">{formatTime(status!.seconds)}</span>
      <meter min={-60} max={0} high={-6} optimum={-18} value={Math.max(-60, db)} aria-label={t("record.level")} />
      {level >= 0.99 && <span className="badge warn">{t("record.clip")}</span>}
      <button className="btn btn-primary" onClick={stop}>
        <Square size={14} /> {t("record.stop")}
      </button>
      <button className="btn icon-btn" onClick={cancel} title={t("record.cancel")} aria-label={t("record.cancel")}>
        <X size={14} />
      </button>
    </div>
  );
}

/** Separación de un clip en voz y acompañamiento (Spleeter, local). */
function SeparateDialog({
  open,
  onClose,
  onRun,
}: {
  open: boolean;
  onClose: () => void;
  onRun: (mode: SeparationMode) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<SeparationMode>("vocals_accompaniment");
  const toast = useToast();
  const run = async () => {
    setBusy(true);
    try {
      await onRun(mode);
      toast("success", t(mode === "four_stems" ? "separate.done_four" : "separate.done"));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title={t("separate.title")} onClose={busy ? () => {} : onClose}>
      <div className="octave-options" role="radiogroup" aria-label={t("separate.mode")}>
        <label>
          <input type="radio" checked={mode === "vocals_accompaniment"} disabled={busy} onChange={() => setMode("vocals_accompaniment")} />{" "}
          {t("separate.mode_two")}
        </label>
        <label>
          <input type="radio" checked={mode === "four_stems"} disabled={busy} onChange={() => setMode("four_stems")} /> {t("separate.mode_four")}
        </label>
      </div>
      <p>{t("separate.body")}</p>
      <p className="small muted">{t("separate.note")}</p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" disabled={busy} onClick={run}>
          {busy ? t("separate.running") : t("separate.run")}
        </button>
      </div>
    </Modal>
  );
}

/** Transcripción de un clip a una pista de partitura (Basic Pitch, local). */
function TranscribeDialog({
  open,
  onClose,
  onRun,
}: {
  open: boolean;
  onClose: () => void;
  onRun: (instrumentId: string, ignoreWeak: boolean, instrumentRange: boolean) => Promise<number>;
}) {
  const [catalog, setCatalog] = useState<InstrumentView[] | null>(null);
  const [instrument, setInstrument] = useState("keys.piano");
  const [ignoreWeak, setIgnoreWeak] = useState(true);
  const [inRange, setInRange] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (open && !catalog) api.instrumentCatalog().then(setCatalog).catch(() => setCatalog([]));
  }, [open, catalog]);
  const run = async () => {
    setBusy(true);
    try {
      const n = await onRun(instrument, ignoreWeak, inRange);
      toast(n > 0 ? "success" : "info", n > 0 ? t("transcribe.done", { count: n }) : t("transcribe.none"));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title={t("transcribe.title")} onClose={busy ? () => {} : onClose}>
      <label className="field">
        <span>{t("transcribe.instrument")}</span>
        <select className="select" value={instrument} disabled={busy} onChange={(e) => setInstrument(e.target.value)}>
          {FAMILIES.map((f) => (
            <optgroup key={f} label={t(`family.${f}`)}>
              {(catalog ?? [])
                .filter((i) => i.family === f)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </optgroup>
          ))}
          {!catalog && <option value="keys.piano">{t("common.loading")}</option>}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={ignoreWeak} disabled={busy} onChange={(e) => setIgnoreWeak(e.target.checked)} />{" "}
        {t("transcribe.ignore_weak")}
      </label>
      <label className="check">
        <input type="checkbox" checked={inRange} disabled={busy} onChange={(e) => setInRange(e.target.checked)} />{" "}
        {t("transcribe.in_range")}
      </label>
      <p className="small muted">{t("transcribe.note")}</p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" disabled={busy || !catalog} onClick={run}>
          {busy ? t("transcribe.running") : t("transcribe.run")}
        </button>
      </div>
    </Modal>
  );
}

function ProcessDialog({
  open,
  onClose,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  onApply: (mode: "stretch" | "varispeed", tempoRatio: number, semitones: number) => Promise<void>;
}) {
  const [mode, setMode] = useState<"stretch" | "varispeed">("stretch");
  const [tempo, setTempo] = useState(100);
  const [semis, setSemis] = useState(0);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const valid = tempo >= 25 && tempo <= 400 && Math.abs(semis) <= 24 && (mode === "varispeed" ? tempo !== 100 : tempo !== 100 || semis !== 0);
  const apply = async () => {
    setBusy(true);
    try {
      await onApply(mode, tempo / 100, mode === "stretch" ? semis : 0);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title={t("audio.tempo_pitch_title")} onClose={onClose}>
      <div className="octave-options" role="radiogroup" aria-label={t("audio.mode")}>
        <label>
          <input type="radio" checked={mode === "stretch"} onChange={() => setMode("stretch")} /> {t("audio.mode_stretch")}
        </label>
        <label>
          <input type="radio" checked={mode === "varispeed"} onChange={() => setMode("varispeed")} /> {t("audio.mode_varispeed")}
        </label>
      </div>
      <div className="row">
        <label className="field">
          <span>{t(mode === "stretch" ? "audio.tempo_percent" : "audio.speed_percent")}</span>
          <input className="input" type="number" min={25} max={400} step={1} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} />
        </label>
        {mode === "stretch" && (
          <label className="field">
            <span>{t("audio.semitones")}</span>
            <input className="input" type="number" min={-24} max={24} step={0.5} value={semis} onChange={(e) => setSemis(Number(e.target.value))} />
          </label>
        )}
      </div>
      <p className="small muted">{t(mode === "stretch" ? "audio.stretch_note" : "audio.varispeed_note")}</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" disabled={!valid || busy} onClick={apply}>
          {busy ? t("audio.processing") : t("common.apply")}
        </button>
      </div>
    </Modal>
  );
}
