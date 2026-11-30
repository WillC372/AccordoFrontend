import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Music, Plus, Printer } from "lucide-react";
import {
  api,
  newId,
  type DomainCommand,
  type Family,
  type InstrumentView,
  type NoteEvent,
  type ProjectView,
  type ScoreView,
  type SpelledPitch,
  type StepName,
  type Articulation,
  type Dynamic,
  type AccompanimentStyle,
  type ChordChoice,
  type HarmonyView,
  type VoiceInterval,
} from "../lib/api";
import { errorMessage, t } from "../i18n";
import { inverse, midi, nameEs, nearestPitch, stepBy, transpose } from "../lib/pitch";
import { renderMei } from "../lib/verovio";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toasts";
import { ArrangeReport } from "../components/ArrangeReport";

type Run = (cmd: DomainCommand) => Promise<void>;

/** Duraciones de entrada: tecla (como en los editores habituales), tics, clave de texto. */
export const DURATIONS = [
  { key: "6", ticks: 3840, label: "score.dur_whole" },
  { key: "5", ticks: 1920, label: "score.dur_half" },
  { key: "4", ticks: 960, label: "score.dur_quarter" },
  { key: "3", ticks: 480, label: "score.dur_eighth" },
  { key: "2", ticks: 240, label: "score.dur_sixteenth" },
] as const;

const ARTICULATIONS: [Articulation, string][] = [
  ["staccato", "·"],
  ["accent", ">"],
  ["tenuto", "–"],
  ["marcato", "^"],
  ["fermata", "𝄐"],
];
const DYNAMICS: Dynamic[] = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "sfz"];

const STEP_ES: Record<string, string> = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const ALTER: Record<number, string> = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯", 2: "𝄪" };

/** «Do», «Re m», «Si°»: nombre del acorde en español. */
export function chordName(c: ChordChoice): string {
  const root = `${STEP_ES[c.root.step]}${ALTER[c.root.alter] ?? ""}`;
  return root + (c.quality === "minor" ? " m" : c.quality === "diminished" ? "°" : "");
}

/** Segunda voz en terceras o sextas para la melodía de la pista. */
function SecondVoiceDialog({
  defaultInstrument,
  onClose,
  onApply,
}: {
  defaultInstrument: string | null;
  onClose: () => void;
  onApply: (interval: VoiceInterval, instrumentId: string) => Promise<void>;
}) {
  const [interval, setInterval] = useState<VoiceInterval>("third_below");
  const [catalog, setCatalog] = useState<InstrumentView[] | null>(null);
  const [instrument, setInstrument] = useState(defaultInstrument ?? "");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    api
      .instrumentCatalog()
      .then((list) => {
        const melodic = list.filter((i) => i.family !== "percussion");
        setCatalog(melodic);
        // El valor elegido debe existir en la lista que se muestra.
        setInstrument((cur) => (melodic.some((i) => i.id === cur) ? cur : (melodic[0]?.id ?? "")));
      })
      .catch(() => setCatalog([]));
  }, []);
  const apply = async () => {
    setBusy(true);
    try {
      await onApply(interval, instrument);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title={t("voice.title")} onClose={busy ? () => {} : onClose}>
      <div className="row">
        <label className="field">
          <span>{t("voice.interval")}</span>
          <select className="select" value={interval} onChange={(e) => setInterval(e.target.value as VoiceInterval)}>
            <option value="third_below">{t("voice.third_below")}</option>
            <option value="sixth_below">{t("voice.sixth_below")}</option>
            <option value="third_above">{t("voice.third_above")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("voice.instrument")}</span>
          <select className="select" value={instrument} onChange={(e) => setInstrument(e.target.value)}>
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
            {!catalog && <option value={instrument}>{t("common.loading")}</option>}
          </select>
        </label>
      </div>
      <p className="small muted">{t("voice.note")}</p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" disabled={busy || !catalog || !instrument} onClick={apply}>
          {t("voice.apply")}
        </button>
      </div>
    </Modal>
  );
}

/** Armonización sugerida y creación de una pista de acompañamiento. */
function HarmonyDialog({
  trackId,
  onClose,
  onApply,
}: {
  trackId: string;
  onClose: () => void;
  onApply: (chords: { start: number; end: number; degree: number }[], instrumentId: string, style: AccompanimentStyle) => Promise<void>;
}) {
  const [perBar, setPerBar] = useState(1);
  const [view, setView] = useState<HarmonyView | null>(null);
  const [degrees, setDegrees] = useState<number[]>([]);
  const [catalog, setCatalog] = useState<InstrumentView[] | null>(null);
  const [instrument, setInstrument] = useState("keys.piano");
  const [style, setStyle] = useState<AccompanimentStyle>("bass_chord");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    api.instrumentCatalog().then(setCatalog).catch(() => setCatalog([]));
  }, []);
  useEffect(() => {
    let live = true;
    api
      .suggestChords(trackId, perBar)
      .then((v) => {
        if (!live) return;
        setView(v);
        setDegrees(v.chords.map((c) => c.degree));
      })
      .catch((e) => toast("error", errorMessage(e)));
    return () => {
      live = false;
    };
  }, [trackId, perBar, toast]);
  const apply = async () => {
    if (!view) return;
    setBusy(true);
    try {
      await onApply(
        view.chords.map((c, i) => ({ start: c.start, end: c.end, degree: degrees[i] })),
        instrument,
        style,
      );
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title={t("harmony.title")} onClose={busy ? () => {} : onClose}>
      <div className="row">
        <label className="field">
          <span>{t("harmony.per_bar")}</span>
          <select className="select" value={perBar} onChange={(e) => setPerBar(Number(e.target.value))}>
            <option value={1}>{t("harmony.one_per_bar")}</option>
            <option value={2}>{t("harmony.two_per_bar")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("harmony.style")}</span>
          <select className="select" value={style} onChange={(e) => setStyle(e.target.value as AccompanimentStyle)}>
            <option value="bass_chord">{t("harmony.style_bass_chord")}</option>
            <option value="sustained">{t("harmony.style_sustained")}</option>
            <option value="arpeggio">{t("harmony.style_arpeggio")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("harmony.instrument")}</span>
          <select className="select" value={instrument} onChange={(e) => setInstrument(e.target.value)}>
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
      </div>
      {!view ? (
        <p className="muted">{t("common.loading")}</p>
      ) : (
        <ol className="chord-list" aria-label={t("harmony.chords")}>
          {view.chords.map((c, i) => (
            <li key={c.start}>
              <label>
                <span className="small muted">{t("harmony.segment", { n: i + 1 })}</span>
                <select
                  className="select"
                  value={degrees[i]}
                  onChange={(e) => setDegrees((d) => d.map((x, j) => (j === i ? Number(e.target.value) : x)))}
                >
                  {view.options[i].map((o) => (
                    <option key={o.degree} value={o.degree}>
                      {chordName(o)} ({o.roman})
                    </option>
                  ))}
                </select>
              </label>
            </li>
          ))}
        </ol>
      )}
      <p className="small muted">{t("harmony.note")}</p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" disabled={busy || !view || view.chords.length === 0} onClick={apply}>
          {t("harmony.apply")}
        </button>
      </div>
    </Modal>
  );
}

/** Escritura de letra: Enter guarda y pasa a la nota siguiente; Esc cierra. */
/** Sílaba de la estrofa `verse` (desde 1) de una nota. */
export function verseText(n: NoteEvent | null, verse: number): string {
  if (!n) return "";
  return (verse === 1 ? n.lyric : n.more_verses?.[verse - 2]) ?? "";
}

/** Cambia la sílaba de una estrofa y devuelve los campos a actualizar. */
export function withVerse(n: NoteEvent, verse: number, text: string): Partial<NoteEvent> {
  const value = text.trim();
  if (verse === 1) return { lyric: value || null };
  const more = [...(n.more_verses ?? [])];
  while (more.length < verse - 1) more.push("");
  more[verse - 2] = value;
  while (more.length > 0 && more[more.length - 1] === "") more.pop();
  return { more_verses: more };
}

export const MAX_VERSES = 4;

function LyricDialog({
  open,
  note,
  onClose,
  onSubmit,
}: {
  open: boolean;
  note: NoteEvent | null;
  onClose: () => void;
  onSubmit: (text: string, verse: number, advance: boolean) => void;
}) {
  const [verse, setVerse] = useState(1);
  const initial = verseText(note, verse);
  const [text, setText] = useState(initial);
  useEffect(() => setText(initial), [initial, note?.id]);
  return (
    <Modal open={open} title={t("marks.lyric_title")} onClose={onClose}>
      <form
        style={{ display: "contents" }}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(text, verse, true);
        }}
      >
        <label className="field">
          <span>{t("marks.verse")}</span>
          <select className="select" value={verse} onChange={(e) => setVerse(Number(e.target.value))}>
            {Array.from({ length: MAX_VERSES }, (_, i) => (
              <option key={i} value={i + 1}>
                {t("marks.verse_n", { n: i + 1 })}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("marks.lyric_label")}</span>
          <input className="input" autoFocus value={text} maxLength={40} onChange={(e) => setText(e.target.value)} />
        </label>
        <p className="small muted">{t("marks.lyric_hint")}</p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.close")}
          </button>
          <button type="button" className="btn" onClick={() => onSubmit(text, verse, false)}>
            {t("common.apply")}
          </button>
          <button type="submit" className="btn btn-primary">
            {t("marks.lyric_next")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export const FAMILIES: Family[] = ["andean", "woodwinds", "brass", "strings", "keyboards", "voice", "percussion"];

function noteIdFromSvg(id: string | null): string | null {
  // xml:id = n<uuid sin guiones>_<desplazamiento>
  const m = id?.match(/^n([0-9a-f]{32})_\d+$/);
  if (!m) return null;
  const h = m[1];
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function svgId(el: Element): string | null {
  return el.getAttribute("data-id") ?? el.getAttribute("id");
}

export function ScoreEditor({
  project,
  run,
  setProject,
}: {
  project: ProjectView;
  run: Run;
  setProject: (p: ProjectView) => void;
}) {
  const toast = useToast();
  const tracks = project.tracks.filter((tr) => tr.kind === "instrument");
  const [trackId, setTrackId] = useState<string | null>(tracks[0]?.id ?? null);
  const [score, setScore] = useState<ScoreView | null>(null);
  const [pages, setPages] = useState<string[] | null>(null);
  const [renderError, setRenderError] = useState(false);
  const [duration, setDuration] = useState(960);
  const [dotted, setDotted] = useState(false);
  /** Tresillo: la figura dura 2/3 de su valor. Excluye el puntillo. */
  const [triplet, setTriplet] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState(false);
  const [target, setTarget] = useState<InstrumentView | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const lastPitch = useRef<number | null>(null);

  // Mantener una pista válida seleccionada.
  useEffect(() => {
    if (!trackId || !tracks.some((tr) => tr.id === trackId)) setTrackId(tracks[0]?.id ?? null);
  }, [tracks, trackId]);

  // Pedir la partitura al núcleo cada vez que cambia el proyecto.
  useEffect(() => {
    if (!trackId) {
      setScore(null);
      return;
    }
    let alive = true;
    api
      .scoreView(trackId)
      .then((s) => alive && setScore(s))
      .catch((e) => toast("error", errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [trackId, project, toast]);

  // Grabar con Verovio.
  useEffect(() => {
    if (!score) return;
    let alive = true;
    const width = container.current?.clientWidth || 1000;
    renderMei(score.mei, width)
      .then((p) => {
        if (!alive) return;
        setPages(p);
        setRenderError(false);
      })
      .catch(() => alive && setRenderError(true));
    return () => {
      alive = false;
    };
  }, [score]);

  // Resaltar la nota seleccionada.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    root.querySelectorAll(".note.is-selected").forEach((el) => el.classList.remove("is-selected"));
    if (!selected) return;
    const hex = selected.replace(/-/g, "");
    root.querySelectorAll(".note").forEach((el) => {
      if (svgId(el)?.startsWith(`n${hex}_`)) el.classList.add("is-selected");
    });
  }, [selected, pages]);

  const notes = useMemo(() => score?.notes ?? [], [score]);
  const selectedNote = notes.find((n) => n.id === selected) ?? null;
  const step = triplet ? (duration * 2) / 3 : dotted ? (duration * 3) / 2 : duration;

  const written = useCallback(
    (concert: SpelledPitch): SpelledPitch => (score ? transpose(concert, inverse(score.transposition)) ?? concert : concert),
    [score],
  );
  const concert = useCallback(
    (writtenPitch: SpelledPitch): SpelledPitch | null => (score ? transpose(writtenPitch, score.transposition) : writtenPitch),
    [score],
  );

  const outOfRange = (n: NoteEvent | null) =>
    !!n && !!score && score.low !== null && score.high !== null && (midi(n.pitch) < score.low || midi(n.pitch) > score.high);

  const insert = useCallback(
    (letter: StepName, asChord: boolean) => {
      if (!score || !trackId) return;
      // Referencia en altura ESCRITA: última nota, nota seleccionada o centro del registro escrito.
      const writtenCenter = Math.round(((score.low ?? 60) + (score.high ?? 72)) / 2) - score.transposition.semitones;
      const chordBase = asChord && selectedNote ? selectedNote : null;
      const reference = chordBase
        ? midi(written(chordBase.pitch)) + 1
        : (lastPitch.current ?? (selectedNote ? midi(written(selectedNote.pitch)) : writtenCenter));
      let w = nearestPitch(letter, score.writtenKeyFifths, reference);
      // En acordes, la nota nueva va por encima de la seleccionada.
      if (chordBase && midi(w) <= midi(written(chordBase.pitch))) w = { ...w, octave: w.octave + 1 };
      const pitch = concert(w);
      if (!pitch) return;
      const start = chordBase ? chordBase.start : cursor;
      const duration = chordBase ? chordBase.duration : step;
      const staff = score.staves > 1 && midi(pitch) < 60 ? 1 : 0;
      const note: NoteEvent = {
        id: newId(),
        start,
        duration,
        pitch,
        velocity: 80,
        voice: 1,
        staff,
        tie_to_next: false,
        status: "manual",
        confidence: null,
      };
      // Modo sobrescritura (voz 1, mismo pentagrama): se quitan las notas que
      // empiezan dentro del nuevo valor y se acortan las que lo invaden.
      const commands: DomainCommand[] = [];
      if (!chordBase) {
        for (const n of notes) {
          if (n.voice !== 1 || n.staff !== staff) continue;
          const end = n.start + n.duration;
          if (n.start >= start && n.start < start + duration) {
            commands.push({ type: "remove_note", track: trackId, note_id: n.id });
          } else if (n.start < start && end > start) {
            commands.push({ type: "replace_note", track: trackId, note: { ...n, duration: start - n.start } });
          }
        }
      }
      commands.push({ type: "insert_note", track: trackId, note });
      lastPitch.current = midi(w);
      const cmd: DomainCommand = commands.length === 1 ? commands[0] : { type: "batch", label: "cmd.insert_note", commands };
      run(cmd).then(() => {
        setSelected(note.id);
        if (!chordBase) setCursor(start + duration);
      });
    },
    [score, trackId, cursor, step, selectedNote, written, concert, run, notes],
  );

  const changePitch = useCallback(
    (fn: (w: SpelledPitch) => SpelledPitch) => {
      if (!selectedNote || !trackId || !score) return;
      const next = concert(fn(written(selectedNote.pitch)));
      if (!next || midi(next) < 0 || midi(next) > 127) return;
      lastPitch.current = midi(written(next));
      run({ type: "replace_note", track: trackId, note: { ...selectedNote, pitch: next, status: selectedNote.status === "automatic" ? "corrected" : selectedNote.status } });
    },
    [selectedNote, trackId, score, concert, written, run],
  );

  const updateSelected = useCallback(
    (patch: Partial<NoteEvent>) => {
      if (!selectedNote || !trackId) return;
      run({ type: "replace_note", track: trackId, note: { ...selectedNote, ...patch } });
    },
    [selectedNote, trackId, run],
  );

  const toggleArticulation = (a: Articulation) => {
    if (!selectedNote) return;
    const current = selectedNote.articulations ?? [];
    updateSelected({ articulations: current.includes(a) ? current.filter((x) => x !== a) : [...current, a] });
  };

  const [lyricOpen, setLyricOpen] = useState(false);
  const [harmonizing, setHarmonizing] = useState(false);
  const [voicing, setVoicing] = useState(false);
  const [report, setReport] = useState<string[] | null>(null);
  /** Nota inicial de una ligadura de expresión a la espera de su nota final. */
  const [slurFrom, setSlurFrom] = useState<string | null>(null);

  const toggleSlur = () => {
    if (!selectedNote) return;
    if (selectedNote.slur_to) {
      updateSelected({ slur_to: null });
      setSlurFrom(null);
    } else {
      setSlurFrom((cur) => (cur ? null : selectedNote.id));
    }
  };

  const selectNeighbour = useCallback(
    (dir: 1 | -1) => {
      if (notes.length === 0) {
        setCursor(Math.max(0, cursor + dir * step));
        return;
      }
      const ordered = [...notes].sort((a, b) => a.start - b.start || midi(a.pitch) - midi(b.pitch));
      const idx = selectedNote ? ordered.findIndex((n) => n.id === selectedNote.id) : dir > 0 ? -1 : ordered.length;
      const next = ordered[idx + dir];
      if (next) {
        setSelected(next.id);
        setCursor(next.start);
      } else if (dir > 0) {
        setSelected(null);
        setCursor(Math.max(...ordered.map((n) => n.start + n.duration)));
      }
    },
    [notes, selectedNote, cursor, step],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || adding || changing || target || lyricOpen || harmonizing || voicing || report !== null || !score) return;
      const key = e.key;
      const letter = key.toUpperCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[A-G]$/.test(letter) && key.length === 1) {
        e.preventDefault();
        insert(letter as StepName, e.shiftKey);
      } else if (DURATIONS.some((d) => d.key === key) && !e.ctrlKey) {
        e.preventDefault();
        setDuration(DURATIONS.find((d) => d.key === key)!.ticks);
      } else if (key === ".") {
        e.preventDefault();
        setTriplet(false);
        setDotted((d) => !d);
      } else if (key.toLowerCase() === "t" && !e.ctrlKey) {
        e.preventDefault();
        setDotted(false);
        setTriplet((v) => !v);
      } else if ((key === "0" || key.toLowerCase() === "r") && !e.ctrlKey) {
        e.preventDefault();
        setSelected(null);
        setCursor(cursor + step);
      } else if ((key === "ArrowUp" || key === "ArrowDown") && selectedNote) {
        e.preventDefault();
        const dir = key === "ArrowUp" ? 1 : -1;
        if (e.ctrlKey || e.metaKey) changePitch((w) => ({ ...w, octave: w.octave + dir }));
        else if (e.shiftKey) changePitch((w) => ({ ...w, alter: Math.max(-2, Math.min(2, w.alter + dir)) }));
        else changePitch((w) => stepBy(w, dir, score.writtenKeyFifths));
      } else if (key === "ArrowLeft" || key === "ArrowRight") {
        e.preventDefault();
        selectNeighbour(key === "ArrowLeft" ? -1 : 1);
      } else if ((key === "Delete" || key === "Backspace") && selectedNote && trackId) {
        e.preventDefault();
        run({ type: "remove_note", track: trackId, note_id: selectedNote.id });
        setSelected(null);
      } else if (key.toLowerCase() === "s" && selectedNote && !e.ctrlKey) {
        e.preventDefault();
        toggleSlur();
      } else if (key.toLowerCase() === "l" && selectedNote && !e.ctrlKey) {
        e.preventDefault();
        setLyricOpen(true);
      } else if (key === "Escape") {
        setSlurFrom(null);
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [score, adding, changing, target, lyricOpen, harmonizing, voicing, report, slurFrom, insert, cursor, step, selectedNote, changePitch, selectNeighbour, trackId, run]);

  const onScoreClick = (e: React.MouseEvent) => {
    const root = container.current;
    if (!root) return;
    let el = e.target as Element | null;
    while (el && el !== root) {
      if (el.classList?.contains("note")) {
        const id = noteIdFromSvg(svgId(el));
        const n = notes.find((x) => x.id === id);
        if (n && slurFrom) {
          const from = notes.find((x) => x.id === slurFrom);
          setSlurFrom(null);
          if (from && trackId && n.start > from.start) {
            run({ type: "replace_note", track: trackId, note: { ...from, slur_to: n.id } });
          } else {
            toast("error", t("marks.slur_invalid"));
          }
        }
        if (n) {
          setSelected(n.id);
          setCursor(n.start);
          lastPitch.current = midi(written(n.pitch));
        }
        return;
      }
      el = el.parentElement;
    }
    // Clic en un espacio del compás: se busca por posición (el SVG no recibe
    // clics en zonas sin dibujo).
    if (!score) return;
    for (const m of Array.from(root.querySelectorAll(".measure"))) {
      const r = m.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 24 && e.clientY <= r.bottom + 24) {
        const index = Number(svgId(m)?.replace(/^m/, ""));
        if (index >= 1 && index <= score.measureBounds.length - 1) {
          setSelected(null);
          setCursor(score.measureBounds[index - 1]);
          lastPitch.current = null;
        }
        return;
      }
    }
  };

  const position = (() => {
    if (!score) return "";
    const b = score.measureBounds;
    let m = b.findIndex((x, i) => i + 1 < b.length && cursor >= x && cursor < b[i + 1]);
    if (m < 0) m = b.length - 2;
    const beat = Math.floor((cursor - b[m]) / score.ppq) + 1;
    return t("score.position", { measure: m + 1, beat });
  })();

  const addInstrument = async (inst: InstrumentView) => {
    const id = inst.id;
    try {
      const before = new Set(project.tracks.map((tr) => tr.id));
      const view = await api.addInstrumentTrack(id);
      setAdding(false);
      const created = view.tracks.find((tr) => !before.has(tr.id));
      setProject(view);
      if (created) setTrackId(created.id);
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  return (
    <div className="score-editor">
      <div className="score-toolbar" role="toolbar" aria-label={t("score.toolbar")}>
        <label className="field-inline">
          <span className="visually-hidden">{t("score.track")}</span>
          <select className="select" value={trackId ?? ""} onChange={(e) => setTrackId(e.target.value)} disabled={tracks.length === 0} aria-label={t("score.track")}>
            {tracks.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {tr.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={() => setAdding(true)}>
          <Plus size={16} /> {t("score.add_instrument")}
        </button>
        <button className="btn" onClick={() => setChanging(true)} disabled={!score}>
          {t("score.change_instrument")}
        </button>
        <button className="btn" onClick={() => setHarmonizing(true)} disabled={!score || notes.length === 0}>
          {t("harmony.button")}
        </button>
        <button className="btn" onClick={() => setVoicing(true)} disabled={!score || notes.length === 0}>
          {t("voice.button")}
        </button>
        <span className="toolbar-sep" aria-hidden />
        <div className="duration-group" role="radiogroup" aria-label={t("score.duration")}>
          {DURATIONS.map((d) => (
            <button
              key={d.ticks}
              role="radio"
              aria-checked={duration === d.ticks}
              className={`btn icon-btn toggle ${duration === d.ticks ? "on" : ""}`}
              title={`${t(d.label)} (${d.key})`}
              aria-label={t(d.label)}
              onClick={() => setDuration(d.ticks)}
            >
              <DurationIcon ticks={d.ticks} />
            </button>
          ))}
          <button
            className={`btn icon-btn toggle ${dotted ? "on" : ""}`}
            aria-pressed={dotted}
            title={`${t("score.dot")} (.)`}
            aria-label={t("score.dot")}
            onClick={() => {
              setTriplet(false);
              setDotted(!dotted);
            }}
          >
            •
          </button>
          <button
            className={`btn icon-btn toggle ${triplet ? "on" : ""}`}
            aria-pressed={triplet}
            title={`${t("score.triplet")} (T)`}
            aria-label={t("score.triplet")}
            onClick={() => {
              setDotted(false);
              setTriplet(!triplet);
            }}
          >
            3
          </button>
        </div>
        <button className="btn" onClick={() => window.print()} disabled={!pages} title={t("score.print_hint")}>
          <Printer size={16} /> {t("score.print")}
        </button>
        <span className="small muted score-status" aria-live="polite">
          {position}
          {selectedNote && (
            <>
              {" · "}
              {nameEs(written(selectedNote.pitch))}
              {score && score.transposition.semitones !== 0 && ` (${t("score.sounds")} ${nameEs(selectedNote.pitch)})`}
              {outOfRange(selectedNote) && (
                <span className="badge warn" style={{ marginLeft: 8 }}>
                  <AlertTriangle size={12} /> {t("score.out_of_range")}
                </span>
              )}
            </>
          )}
        </span>
      </div>

      {score && (
        <div className="score-toolbar marks-toolbar" role="toolbar" aria-label={t("marks.toolbar")}>
          <span className="small muted">{t("marks.title")}</span>
          {ARTICULATIONS.map(([a, glyph]) => (
            <button
              key={a}
              className={`btn icon-btn toggle ${selectedNote?.articulations?.includes(a) ? "on" : ""}`}
              aria-pressed={!!selectedNote?.articulations?.includes(a)}
              disabled={!selectedNote}
              title={t(`marks.${a}`)}
              aria-label={t(`marks.${a}`)}
              onClick={() => toggleArticulation(a)}
            >
              <span className="mark-glyph">{glyph}</span>
            </button>
          ))}
          <label className="field-inline">
            <span className="visually-hidden">{t("marks.dynamic")}</span>
            <select
              className="select"
              aria-label={t("marks.dynamic")}
              disabled={!selectedNote}
              value={selectedNote?.dynamic ?? ""}
              onChange={(e) => updateSelected({ dynamic: (e.target.value || null) as Dynamic | null })}
            >
              <option value="">{t("marks.no_dynamic")}</option>
              {DYNAMICS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <button
            className={`btn toggle wide ${selectedNote?.slur_to || slurFrom ? "on" : ""}`}
            aria-pressed={!!(selectedNote?.slur_to || slurFrom)}
            disabled={!selectedNote}
            onClick={toggleSlur}
            title="S"
          >
            {t(selectedNote?.slur_to ? "marks.slur_remove" : "marks.slur")}
          </button>
          {slurFrom && <span className="small muted" role="status">{t("marks.slur_pick")}</span>}
          <button className="btn" disabled={!selectedNote} onClick={() => setLyricOpen(true)} title="L">
            {t("marks.lyric")}
          </button>
        </div>
      )}

      {tracks.length === 0 ? (
        <div className="empty" style={{ margin: 24 }}>
          <Music size={24} />
          <strong>{t("score.empty_title")}</strong>
          <span className="small">{t("score.empty_body")}</span>
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> {t("score.add_instrument")}
          </button>
        </div>
      ) : (
        <div className="score-scroll">
          <p className="small muted score-hint">{t("score.keyboard_hint")}</p>
          <div ref={container} className="score-paper" onClick={onScoreClick} aria-label={t("score.paper")} role="figure">
            {renderError ? (
              <p className="muted">{t("score.render_error")}</p>
            ) : pages === null ? (
              <p className="muted">{t("common.loading")}</p>
            ) : (
              pages.map((svg, i) => <div key={i} className="score-page" dangerouslySetInnerHTML={{ __html: svg }} />)
            )}
          </div>
        </div>
      )}

      <InstrumentPicker open={adding} onClose={() => setAdding(false)} onPick={addInstrument} />
      <LyricDialog
        open={lyricOpen && !!selectedNote}
        note={selectedNote}
        onClose={() => setLyricOpen(false)}
        onSubmit={(text, verse, advance) => {
          if (selectedNote) updateSelected(withVerse(selectedNote, verse, text));
          if (advance) selectNeighbour(1);
          else setLyricOpen(false);
        }}
      />
      <InstrumentPicker
        open={changing}
        onClose={() => setChanging(false)}
        onPick={(inst) => {
          setChanging(false);
          setTarget(inst);
        }}
      />
      {trackId && voicing && (
        <SecondVoiceDialog
          defaultInstrument={project.tracks.find((tr) => tr.id === trackId)?.instrumentId ?? null}
          onClose={() => setVoicing(false)}
          onApply={async (interval, instrument) => {
            const r = await api.secondVoice(trackId, interval, instrument);
            setProject(r.project);
            setVoicing(false);
            setReport(r.report);
          }}
        />
      )}
      <ArrangeReport report={report} onClose={() => setReport(null)} />
      {trackId && harmonizing && (
        <HarmonyDialog
          trackId={trackId}
          onClose={() => setHarmonizing(false)}
          onApply={async (chords, instrumentId, style) => {
            setProject(await api.applyAccompaniment(trackId, chords, instrumentId, style));
            setHarmonizing(false);
            toast("success", t("harmony.done"));
          }}
        />
      )}
      {score && trackId && (
        <ChangeInstrumentDialog
          target={target}
          notes={notes}
          onClose={() => setTarget(null)}
          onApply={async (octaves) => {
            if (!target) return;
            try {
              setProject(await api.changeInstrument(trackId, target.id, octaves));
              setTarget(null);
            } catch (e) {
              toast("error", errorMessage(e));
            }
          }}
        />
      )}
    </div>
  );
}

/** Icono de figura dibujado (no depende de fuentes musicales del sistema). */
function DurationIcon({ ticks }: { ticks: number }) {
  const hollow = ticks >= 1920;
  const stem = ticks < 3840;
  const flags = ticks === 480 ? 1 : ticks === 240 ? 2 : 0;
  return (
    <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden>
      <ellipse cx="7" cy="17" rx="4.6" ry="3.4" transform="rotate(-20 7 17)" fill={hollow ? "none" : "currentColor"} stroke="currentColor" strokeWidth="1.6" />
      {stem && <line x1="11.2" y1="16" x2="11.2" y2="2" stroke="currentColor" strokeWidth="1.6" />}
      {Array.from({ length: flags }, (_, i) => (
        <path key={i} d={`M11.2 ${2 + i * 4} q5 2 4.5 7`} fill="none" stroke="currentColor" strokeWidth="1.6" />
      ))}
    </svg>
  );
}

/** Cuántas notas quedan fuera del registro de `inst` al mover `octaves` octavas. */
export function outOfRangeCount(notes: NoteEvent[], inst: { low: number; high: number }, octaves: number): number {
  return notes.filter((n) => {
    const m = midi(n.pitch) + 12 * octaves;
    return m < inst.low || m > inst.high;
  }).length;
}

function ChangeInstrumentDialog({
  target,
  notes,
  onClose,
  onApply,
}: {
  target: InstrumentView | null;
  notes: NoteEvent[];
  onClose: () => void;
  onApply: (octaves: number) => void;
}) {
  const shifts = [-2, -1, 0, 1, 2];
  const counts = target ? shifts.map((k) => outOfRangeCount(notes, target, k)) : [];
  const best = target ? shifts.reduce((b, k, i) => (counts[i] < counts[shifts.indexOf(b)] || (counts[i] === counts[shifts.indexOf(b)] && Math.abs(k) < Math.abs(b)) ? k : b), 0) : 0;
  const [choice, setChoice] = useState(0);
  useEffect(() => setChoice(best), [best, target]);
  const label = (k: number) =>
    k === 0 ? t("score.octave_none") : k > 0 ? t("score.octave_up", { n: k }) : t("score.octave_down", { n: -k });
  return (
    <Modal open={!!target} title={t("score.change_title", { name: target?.name ?? "" })} onClose={onClose}>
      <div className="octave-options" role="radiogroup">
        {shifts.map((k, i) => (
          <label key={k}>
            <input type="radio" name="octave" checked={choice === k} onChange={() => setChoice(k)} />
            <span>
              {t("score.octave_option", { shift: label(k), count: counts[i] ?? 0 })}
              {k === best && <span className="badge ok" style={{ marginLeft: 8 }}>{t("score.recommended")}</span>}
            </span>
          </label>
        ))}
      </div>
      {target?.needsValidation && <p className="small muted">{t("score.needs_validation")}: {target.notes}</p>}
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" onClick={() => onApply(choice)}>
          {t("score.change_apply")}
        </button>
      </div>
    </Modal>
  );
}

function InstrumentPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (inst: InstrumentView) => void }) {
  const [catalog, setCatalog] = useState<InstrumentView[] | null>(null);
  useEffect(() => {
    if (open && !catalog) api.instrumentCatalog().then(setCatalog).catch(() => setCatalog([]));
  }, [open, catalog]);
  return (
    <Modal open={open} title={t("score.pick_title")} onClose={onClose}>
      <div className="instrument-picker">
        {catalog === null ? (
          <p className="muted">{t("common.loading")}</p>
        ) : (
          FAMILIES.map((f) => {
            const items = catalog.filter((i) => i.family === f);
            if (items.length === 0) return null;
            return (
              <section key={f}>
                <h3 className="small muted">{t(`family.${f}`)}</h3>
                <ul className="list">
                  {items.map((i) => (
                    <li key={i.id}>
                      <button className="instrument-item" onClick={() => onPick(i)} title={i.notes}>
                        <span className="grow">
                          {i.name}
                          {i.needsValidation && <span className="badge warn" style={{ marginLeft: 8 }}>{t("score.needs_validation")}</span>}
                          <span className="small muted" style={{ display: "block" }}>
                            {i.notes}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </Modal>
  );
}
