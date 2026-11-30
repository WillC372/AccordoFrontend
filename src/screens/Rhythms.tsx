import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Download, Drum, FilePlus2, Plus, Save, Search, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  api,
  newId,
  type GenreView,
  type InstrumentView,
  type LearnReport,
  type ProjectView,
  type RhythmPattern,
  type DraftsInstalled,
  type IdentifyResult,
  type MelodyFeatures,
  type RhythmSection,
  type VoiceInterval,
} from "../lib/api";
import { errorMessage, t } from "../i18n";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toasts";
import { ArrangeReport } from "../components/ArrangeReport";
import {
  DEGREE_LABEL,
  DEGREES,
  barTicks,
  gridToPattern,
  isCompound,
  newPattern,
  offGridHits,
  patternToGrid,
  stepTicks,
  type Grid,
} from "../lib/rhythm";

/** Nombres de los sonidos de percusión General MIDI más usados. */
export const DRUM_NAMES: Record<number, string> = {
  35: "Bombo 2",
  36: "Bombo",
  37: "Aro",
  38: "Caja",
  39: "Palmas",
  41: "Tom grave",
  42: "Platillo cerrado",
  43: "Tom grave 2",
  45: "Tom medio",
  46: "Platillo abierto",
  48: "Tom agudo",
  49: "Platillo de choque",
  51: "Platillo ride",
  54: "Pandereta",
  56: "Cencerro",
  60: "Bongó agudo",
  61: "Bongó grave",
  62: "Conga apagada",
  63: "Conga abierta",
  64: "Conga grave",
  65: "Timbal agudo",
  66: "Timbal grave",
  69: "Cabasa",
  70: "Maracas",
  73: "Güiro corto",
  74: "Güiro largo",
  75: "Claves",
  76: "Bloque agudo",
  77: "Bloque grave",
};

const drumName = (k: number) => DRUM_NAMES[k] ?? t("rhythm.drum_key", { key: k });

const METERS: [number, number][] = [
  [2, 4],
  [3, 4],
  [4, 4],
  [6, 8],
  [9, 8],
  [12, 8],
  [2, 2],
];

/** Vista Ritmos: biblioteca de plantillas, editor, aprendizaje y cambio de ritmo. */
export function Rhythms({ project, setProject }: { project: ProjectView; setProject: (p: ProjectView) => void }) {
  const [patterns, setPatterns] = useState<RhythmPattern[] | null>(null);
  const [editing, setEditing] = useState<RhythmPattern | null>(null);
  const [learning, setLearning] = useState<string | null>(null);
  const [identifying, setIdentifying] = useState(false);
  const [drafts, setDrafts] = useState<DraftsInstalled | null>(null);
  const [report, setReport] = useState<LearnReport | null>(null);
  const [genres, setGenres] = useState<GenreView[]>([]);
  const toast = useToast();

  const reload = () => {
    api
      .listGenres()
      .then(setGenres)
      .catch(() => setGenres([]));
    return api
      .listPatterns()
      .then(setPatterns)
      .catch((e) => toast("error", errorMessage(e)));
  };
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const installDrafts = async () => {
    try {
      setDrafts(await api.installDraftPatterns());
      reload();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const importFile = async () => {
    const path = await openDialog({ filters: [{ name: "JSON", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      const p = await api.importPattern(path);
      toast("success", t("rhythm.imported", { name: p.name }));
      reload();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const exportFile = async (p: RhythmPattern) => {
    const path = await saveDialog({ defaultPath: `${p.genre || "ritmo"} - ${p.name}.json`, filters: [{ name: "JSON", extensions: ["json"] }] });
    if (!path) return;
    try {
      await api.exportPattern(p.id, path);
      toast("success", t("rhythm.exported"));
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const remove = async (p: RhythmPattern) => {
    try {
      await api.deletePattern(p.id);
      if (editing?.id === p.id) setEditing(null);
      reload();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  return (
    <div className="workspace-body rhythms">
      <section className="panel" aria-labelledby="rhythm-library">
        <h2 id="rhythm-library">
          <Drum size={18} /> {t("rhythm.library")}
        </h2>
        <div className="row">
          <button className="btn" onClick={() => setEditing(newPattern(newId()))}>
            <Plus size={14} /> {t("rhythm.new")}
          </button>
          <button className="btn" onClick={() => setLearning("")} disabled={!project.tracks.some((tr) => tr.clipCount > 0)}>
            <Sparkles size={14} /> {t("rhythm.learn")}
          </button>
          <button className="btn" onClick={() => setIdentifying(true)} disabled={!project.tracks.some((tr) => tr.clipCount > 0) || !patterns?.length}>
            <Search size={14} /> {t("identify.button")}
          </button>
          <button className="btn" onClick={importFile}>
            <Upload size={14} /> {t("rhythm.import")}
          </button>
          <button className="btn" onClick={installDrafts}>
            <FilePlus2 size={14} /> {t("drafts.button")}
          </button>
        </div>
        {patterns === null ? (
          <p className="muted">{t("common.loading")}</p>
        ) : patterns.length === 0 ? (
          <p className="muted">{t("rhythm.empty")}</p>
        ) : (
          <ul className="list" aria-label={t("rhythm.library")}>
            {patterns.map((p) => (
              <li key={p.id} className="track-row">
                <button className="instrument-item grow" onClick={() => setEditing(p)}>
                  <span className="grow">
                    <strong>{p.genre || t("rhythm.no_genre")}</strong> · {p.name}
                    <span className="small muted" style={{ display: "block" }}>
                      {p.meter.numerator}/{p.meter.denominator} · {t("rhythm.bars_n", { n: p.bars })}
                      {p.source ? ` · ${t("rhythm.from", { source: p.source })}` : ""}
                    </span>
                  </span>
                  <span className={`badge ${p.validated ? "" : "warn"}`}>{t(p.validated ? "rhythm.validated" : "rhythm.unvalidated")}</span>
                </button>
                <button className="btn icon-btn" title={t("rhythm.export")} aria-label={t("rhythm.export")} onClick={() => exportFile(p)}>
                  <Download size={14} />
                </button>
                <button className="btn icon-btn" title={t("rhythm.delete")} aria-label={t("rhythm.delete")} onClick={() => remove(p)}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="small muted">{t("rhythm.library_note")}</p>
      </section>

      {editing && (
        <PatternEditor
          genres={genres}
          key={editing.id}
          pattern={editing}
          report={report}
          onCancel={() => {
            setEditing(null);
            setReport(null);
          }}
          onSaved={() => {
            setEditing(null);
            setReport(null);
            reload();
          }}
        />
      )}

      <GenreCatalog
        genres={genres}
        canLearn={project.tracks.some((tr) => tr.clipCount > 0)}
        onLearn={(g) => setLearning(g.name)}
      />

      <AutoArrangePanel project={project} patterns={patterns ?? []} setProject={setProject} />

      <ConvertPanel project={project} patterns={patterns ?? []} setProject={setProject} />

      <Modal open={drafts !== null} title={t("drafts.title")} onClose={() => setDrafts(null)}>
        {drafts && (
          <ul className="arrange-report">
            <li>
              {drafts.added.length > 0 ? t("drafts.added", { list: drafts.added.join(", ") }) : t("drafts.none_added")}
            </li>
            {drafts.kept.length > 0 && <li>{t("drafts.kept", { n: drafts.kept.length })}</li>}
            {drafts.without.map(([name, reason]) => (
              <li key={name}>{t("drafts.without", { name, reason })}</li>
            ))}
            <li>{t("drafts.note")}</li>
          </ul>
        )}
        <div className="modal-actions">
          <button className="btn btn-primary" onClick={() => setDrafts(null)}>
            {t("common.close")}
          </button>
        </div>
      </Modal>

      <IdentifyDialog open={identifying} project={project} onClose={() => setIdentifying(false)} />

      <LearnDialog
        open={learning !== null}
        initialGenre={learning ?? ""}
        genres={genres}
        project={project}
        onClose={() => setLearning(null)}
        onLearned={(p, r) => {
          setLearning(null);
          setReport(r);
          setEditing(p);
        }}
      />
    </div>
  );
}

function PatternEditor({
  genres,
  pattern,
  report,
  onCancel,
  onSaved,
}: {
  genres: GenreView[];
  pattern: RhythmPattern;
  report: LearnReport | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [meta, setMeta] = useState(pattern);
  // Al abrirlo se lleva a la vista (la biblioteca puede ser larga).
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, []);
  const [grid, setGrid] = useState<Grid>(() => patternToGrid(pattern));
  const [extraDrum, setExtraDrum] = useState(70);
  const toast = useToast();
  const { numerator: num, denominator: den } = meta.meter;
  const perBar = barTicks(num, den) / stepTicks(num, den);
  const beatSteps = isCompound(num, den) ? 6 : 4;

  // Cambiar el compás o el número de compases conserva los golpes que caben.
  const reshape = (next: RhythmPattern) => {
    const current = gridToPattern(meta, grid);
    const total = barTicks(next.meter.numerator, next.meter.denominator) * next.bars;
    setMeta(next);
    setGrid(
      patternToGrid({
        ...next,
        bass: current.bass.filter((h) => h.at < total),
        harmony: current.harmony.filter((h) => h.at < total),
        percussion: current.percussion.filter((h) => h.at < total),
      }),
    );
  };

  const cycleBass = (i: number) => {
    const cur = DEGREES.indexOf(grid.bass[i]);
    const bass = [...grid.bass];
    bass[i] = DEGREES[(cur + 1) % DEGREES.length];
    setGrid({ ...grid, bass });
  };
  const toggle = (row: "harmony" | number, i: number) => {
    if (row === "harmony") {
      const harmony = [...grid.harmony];
      harmony[i] = !harmony[i];
      setGrid({ ...grid, harmony });
    } else {
      const drums = new Map(grid.drums);
      const r = [...(drums.get(row) ?? Array(grid.steps).fill(false))];
      r[i] = !r[i];
      drums.set(row, r);
      setGrid({ ...grid, drums });
    }
  };

  const save = async () => {
    try {
      await api.savePattern(gridToPattern(meta, grid));
      toast("success", t("rhythm.saved", { name: meta.name }));
      onSaved();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const cellClass = (i: number) => `cell ${i % perBar === 0 ? "bar" : i % beatSteps === 0 ? "beat" : ""}`;

  return (
    <section ref={panel} className="panel pattern-editor" aria-labelledby="pattern-editor-title">
      <h2 id="pattern-editor-title">
        <Wand2 size={18} /> {t("rhythm.editor")}
      </h2>
      {offGridHits(pattern) > 0 && (
        <p className="small warning" role="note">
          {t("rhythm.off_grid", { n: offGridHits(pattern) })}
        </p>
      )}
      {report && (
        <p className="small" role="status">
          {t("rhythm.learn_report", {
            bars: report.barsAnalyzed,
            drums: Math.round(report.drums * 100),
            harmony: Math.round(report.harmony * 100),
            bass: Math.round(report.bass * 100),
          })}
        </p>
      )}
      <div className="row">
        <label className="field">
          <span>{t("rhythm.genre")}</span>
          <input
            className="input"
            list="genre-names"
            value={meta.genre}
            maxLength={80}
            onChange={(e) => {
              const g = genres.find((x) => x.name === e.target.value);
              setMeta({ ...meta, genre: e.target.value, genre_id: g ? g.id : null });
            }}
          />
          <datalist id="genre-names">
            {genres.map((g) => (
              <option key={g.id} value={g.name} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>{t("rhythm.name")}</span>
          <input className="input" value={meta.name} maxLength={80} onChange={(e) => setMeta({ ...meta, name: e.target.value })} />
        </label>
        <label className="field">
          <span>{t("rhythm.meter")}</span>
          <select
            className="select"
            value={`${num}/${den}`}
            onChange={(e) => {
              const [n, d] = e.target.value.split("/").map(Number);
              reshape({ ...meta, meter: { numerator: n, denominator: d } });
            }}
          >
            {METERS.map(([n, d]) => (
              <option key={`${n}/${d}`} value={`${n}/${d}`}>
                {n}/{d}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("rhythm.bars")}</span>
          <select className="select" value={meta.bars} onChange={(e) => reshape({ ...meta, bars: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pattern-grid" role="grid" aria-label={t("rhythm.grid")} style={{ gridTemplateColumns: `120px repeat(${grid.steps}, minmax(18px, 1fr))` }}>
        <div className="row-label small">{t("rhythm.row_bass")}</div>
        {grid.bass.map((d, i) => (
          <button
            key={`b${i}`}
            className={`${cellClass(i)} ${d ? "on" : ""}`}
            aria-label={t("rhythm.cell", { row: t("rhythm.row_bass"), step: i + 1 })}
            aria-pressed={!!d}
            onClick={() => cycleBass(i)}
          >
            {d ? DEGREE_LABEL[d] : ""}
          </button>
        ))}
        <div className="row-label small">{t("rhythm.row_harmony")}</div>
        {grid.harmony.map((on, i) => (
          <button
            key={`h${i}`}
            className={`${cellClass(i)} ${on ? "on" : ""}`}
            aria-label={t("rhythm.cell", { row: t("rhythm.row_harmony"), step: i + 1 })}
            aria-pressed={on}
            onClick={() => toggle("harmony", i)}
          />
        ))}
        {[...grid.drums.entries()].map(([key, row]) => [
          <div key={`l${key}`} className="row-label small">
            {drumName(key)}
          </div>,
          ...row.map((on, i) => (
            <button
              key={`d${key}-${i}`}
              className={`${cellClass(i)} ${on ? "on drum" : ""}`}
              aria-label={t("rhythm.cell", { row: drumName(key), step: i + 1 })}
              aria-pressed={on}
              onClick={() => toggle(key, i)}
            />
          )),
        ])}
      </div>
      <div className="row">
        <label className="field-inline">
          <select className="select" aria-label={t("rhythm.add_drum")} value={extraDrum} onChange={(e) => setExtraDrum(Number(e.target.value))}>
            {Object.keys(DRUM_NAMES)
              .map(Number)
              .filter((k) => !grid.drums.has(k))
              .map((k) => (
                <option key={k} value={k}>
                  {drumName(k)}
                </option>
              ))}
          </select>
        </label>
        <button
          className="btn"
          disabled={grid.drums.has(extraDrum)}
          onClick={() => {
            const drums = new Map(grid.drums);
            drums.set(extraDrum, Array(grid.steps).fill(false));
            setGrid({ ...grid, drums });
          }}
        >
          <Plus size={14} /> {t("rhythm.add_drum")}
        </button>
      </div>
      <p className="small muted">{t("rhythm.grid_hint")}</p>
      <label className="check">
        <input type="checkbox" checked={meta.validated} onChange={(e) => setMeta({ ...meta, validated: e.target.checked })} /> {t("rhythm.mark_validated")}
      </label>
      <label className="field">
        <span>{t("rhythm.notes")}</span>
        <textarea className="input" rows={5} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} />
      </label>
      <div className="modal-actions">
        <button className="btn" onClick={onCancel}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" onClick={save} disabled={!meta.name.trim()}>
          <Save size={14} /> {t("rhythm.save")}
        </button>
      </div>
    </section>
  );
}

function LearnDialog({
  open,
  initialGenre,
  genres,
  project,
  onClose,
  onLearned,
}: {
  open: boolean;
  initialGenre: string;
  genres: GenreView[];
  project: ProjectView;
  onClose: () => void;
  onLearned: (p: RhythmPattern, r: LearnReport) => void;
}) {
  const clips = useMemo(
    () => project.tracks.flatMap((tr) => tr.clips.map((c, i) => ({ track: tr.id, clip: c.id, label: `${tr.name}${tr.clips.length > 1 ? ` · ${i + 1}` : ""}` }))),
    [project],
  );
  const [choice, setChoice] = useState(0);
  const [genre, setGenre] = useState(initialGenre);
  useEffect(() => setGenre(initialGenre), [initialGenre]);
  const [name, setName] = useState("Base");
  const [bars, setBars] = useState(1);
  const [threshold, setThreshold] = useState(0.5);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async () => {
    const c = clips[choice];
    if (!c) return;
    setBusy(true);
    try {
      const r = await api.learnPattern(c.track, c.clip, name, genre, bars, threshold);
      onLearned(r.pattern, r.report);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title={t("rhythm.learn_title")} onClose={busy ? () => {} : onClose}>
      <label className="field">
        <span>{t("rhythm.learn_clip")}</span>
        <select className="select" value={choice} disabled={busy} onChange={(e) => setChoice(Number(e.target.value))}>
          {clips.map((c, i) => (
            <option key={c.clip} value={i}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <label className="field">
          <span>{t("rhythm.genre")}</span>
          <input className="input" list="learn-genre-names" value={genre} disabled={busy} maxLength={80} placeholder={t("rhythm.genre_placeholder")} onChange={(e) => setGenre(e.target.value)} />
          <datalist id="learn-genre-names">
            {genres.map((g) => (
              <option key={g.id} value={g.name} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>{t("rhythm.name")}</span>
          <input className="input" value={name} disabled={busy} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <label className="field">
          <span>{t("rhythm.bars")}</span>
          <select className="select" value={bars} disabled={busy} onChange={(e) => setBars(Number(e.target.value))}>
            {[1, 2, 4].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("rhythm.threshold")}</span>
          <select className="select" value={threshold} disabled={busy} onChange={(e) => setThreshold(Number(e.target.value))}>
            <option value={0.35}>{t("rhythm.threshold_loose")}</option>
            <option value={0.5}>{t("rhythm.threshold_normal")}</option>
            <option value={0.75}>{t("rhythm.threshold_strict")}</option>
          </select>
        </label>
      </div>
      <p className="small muted">{t("rhythm.learn_note")}</p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" disabled={busy || clips.length === 0 || !name.trim()} onClick={run}>
          {busy ? t("rhythm.learning") : t("rhythm.learn_run")}
        </button>
      </div>
    </Modal>
  );
}

const PCS = ["Do", "Do♯", "Re", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si"];
const pc = (x: number) => Math.round(x * 100);

/** Parámetros del resumen de la melodía medida. */
export function melodyParams(m: MelodyFeatures, source: string | null): Record<string, string | number> {
  return {
    source: source ?? "",
    notes: m.notes,
    extra: `${PCS[m.extraPcs[0]]} y ${PCS[m.extraPcs[1]]}`,
    extraPct: pc(m.extraDegrees),
    range: m.rangeSemitones,
    steps: pc(m.intervals[0] + m.intervals[1]),
    down: pc(m.descendingPhrases),
    thirds: pc(m.parallelThirds),
    ostinato: pc(m.ostinato),
  };
}

/** Identifica el ritmo de un clip frente a las plantillas y explica por qué. */
function IdentifyDialog({ open, project, onClose }: { open: boolean; project: ProjectView; onClose: () => void }) {
  const clips = useMemo(
    () => project.tracks.flatMap((tr) => tr.clips.map((c, i) => ({ track: tr.id, clip: c.id, label: `${tr.name}${tr.clips.length > 1 ? ` · ${i + 1}` : ""}` }))),
    [project],
  );
  const [choice, setChoice] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const toast = useToast();
  const run = async () => {
    const c = clips[choice];
    if (!c) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(await api.identifyRhythm(c.track, c.clip));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    if (busy) return;
    setResult(null);
    onClose();
  };
  return (
    <Modal open={open} title={t("identify.title")} onClose={close}>
      <label className="field">
        <span>{t("rhythm.learn_clip")}</span>
        <select className="select" value={choice} disabled={busy} onChange={(e) => setChoice(Number(e.target.value))}>
          {clips.map((c, i) => (
            <option key={c.clip} value={i}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {!result && <p className="small muted">{t("identify.note")}</p>}
      {result && (
        <div className="identify-result">
          <ul className="arrange-report" aria-label={t("identify.summary")}>
            {result.summary.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          {result.key && (
            <section aria-label={t("identify.key")}>
              <h3 className="identify-heading">
                {t("identify.key")}: {result.key.name} <span className="badge">{t("identify.confidence", { level: result.key.confidence })}</span>
              </h3>
              <ul className="arrange-report small">
                {result.key.explanation.slice(1).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
                {result.key.alternatives.length > 0 && (
                  <li>{t("identify.alternatives", { list: result.key.alternatives.map(([n]) => n).join(", ") })}</li>
                )}
              </ul>
            </section>
          )}
          {result.melody && (
            <section aria-label={t("identify.melody")}>
              <h3 className="identify-heading">{t("identify.melody")}</h3>
              <p className="small">{t("identify.melody_text", melodyParams(result.melody, result.melodySource))}</p>
            </section>
          )}
          <ol className="identify-candidates" aria-label={t("identify.candidates")}>
            {result.candidates.map((c, i) => (
              <li key={c.patternId}>
                <details open={i === 0}>
                  <summary>
                    <span className="grow">
                      <strong>{c.genre || t("rhythm.no_genre")}</strong> · {c.name} ({c.meter[0]}/{c.meter[1]})
                    </span>
                    <span className="identify-score" aria-label={t("identify.score", { n: Math.round(c.score * 100) })}>
                      <span className="identify-bar" style={{ width: `${Math.round(c.score * 100)}%` }} />
                    </span>
                    <span className="small">{Math.round(c.score * 100)} %</span>
                    {!c.validated && <span className="badge warn">{t("rhythm.unvalidated")}</span>}
                  </summary>
                  <ul className="arrange-report small">
                    {c.explanation.slice(1).map((line, k) => (
                      <li key={k}>{line}</li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={close}>
          {t("common.close")}
        </button>
        <button className="btn btn-primary" disabled={busy || clips.length === 0} onClick={run}>
          {busy ? t("rhythm.learning") : result ? t("identify.again") : t("identify.run")}
        </button>
      </div>
    </Modal>
  );
}

function ConvertPanel({ project, patterns, setProject }: { project: ProjectView; patterns: RhythmPattern[]; setProject: (p: ProjectView) => void }) {
  const melodies = project.tracks.filter((tr) => tr.kind === "instrument" && tr.noteCount > 0);
  const [melody, setMelody] = useState(melodies[0]?.id ?? "");
  const [sections, setSections] = useState<RhythmSection[]>([{ startBar: 1, endBar: 4, bass: null, harmony: null, percussion: null }]);
  const [quantize, setQuantize] = useState<"exact" | "sixteenth">("exact");
  const [keepBeat, setKeepBeat] = useState(true);
  const [catalog, setCatalog] = useState<InstrumentView[]>([]);
  const [bassInst, setBassInst] = useState("strings.electric_bass");
  const [harmInst, setHarmInst] = useState("strings.guitar");
  const [percInst, setPercInst] = useState("percussion.drums");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    api.instrumentCatalog().then(setCatalog).catch(() => setCatalog([]));
  }, []);
  useEffect(() => {
    if (!melodies.some((m) => m.id === melody)) setMelody(melodies[0]?.id ?? "");
  }, [melodies, melody]);

  const update = (i: number, patch: Partial<RhythmSection>) => setSections((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const meterOf = (id: string | null) => {
    const p = patterns.find((x) => x.id === id);
    return p ? `${p.meter.numerator}/${p.meter.denominator}` : null;
  };
  const problems = sections.flatMap((s, i) => {
    const out: string[] = [];
    if (!(s.endBar >= s.startBar && s.startBar >= 1)) out.push(t("rhythm.err_range", { n: i + 1 }));
    const meters = new Set([s.bass, s.harmony, s.percussion].map(meterOf).filter((m): m is string => m !== null));
    if (meters.size === 0) out.push(t("rhythm.err_empty", { n: i + 1 }));
    if (meters.size > 1) out.push(t("rhythm.err_meters", { n: i + 1 }));
    const prev = sections[i - 1];
    if (prev && s.startBar <= prev.endBar) out.push(t("rhythm.err_overlap", { n: i + 1 }));
    return out;
  });

  const apply = async () => {
    setBusy(true);
    try {
      const p = await api.convertRhythm({
        melody,
        // La interfaz numera compases desde 1 e incluye el último.
        sections: sections.map((s) => ({ ...s, startBar: s.startBar - 1, endBar: s.endBar })),
        quantize,
        keepBeatDuration: keepBeat,
        chordsPerBar: 1,
        bassInstrument: bassInst,
        harmonyInstrument: harmInst,
        percussionInstrument: percInst,
      });
      setProject(p);
      toast("success", t("rhythm.converted"));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const patternSelect = (value: string | null, onChange: (v: string | null) => void, label: string) => (
    <select className="select" aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t("rhythm.none")}</option>
      {patterns.map((p) => (
        <option key={p.id} value={p.id}>
          {p.genre || t("rhythm.no_genre")} · {p.name} ({p.meter.numerator}/{p.meter.denominator})
        </option>
      ))}
    </select>
  );
  const instSelect = (value: string, onChange: (v: string) => void, label: string, filter: (i: InstrumentView) => boolean) => (
    <label className="field">
      <span>{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {catalog.filter(filter).map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
        {catalog.length === 0 && <option value={value}>{value}</option>}
      </select>
    </label>
  );

  return (
    <section className="panel convert-panel" aria-labelledby="convert-title">
      <h2 id="convert-title">
        <Wand2 size={18} /> {t("rhythm.convert")}
      </h2>
      {melodies.length === 0 ? (
        <p className="muted">{t("rhythm.need_melody")}</p>
      ) : (
        <>
          <label className="field">
            <span>{t("rhythm.melody")}</span>
            <select className="select" value={melody} onChange={(e) => setMelody(e.target.value)}>
              {melodies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <table className="sections-table">
            <thead>
              <tr>
                <th>{t("rhythm.from_bar")}</th>
                <th>{t("rhythm.to_bar")}</th>
                <th>{t("rhythm.row_bass")}</th>
                <th>{t("rhythm.row_harmony")}</th>
                <th>{t("rhythm.row_percussion")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sections.map((s, i) => (
                <tr key={i}>
                  <td>
                    <input className="input" type="number" min={1} aria-label={t("rhythm.from_bar_n", { n: i + 1 })} value={s.startBar} onChange={(e) => update(i, { startBar: Number(e.target.value) })} />
                  </td>
                  <td>
                    <input className="input" type="number" min={1} aria-label={t("rhythm.to_bar_n", { n: i + 1 })} value={s.endBar} onChange={(e) => update(i, { endBar: Number(e.target.value) })} />
                  </td>
                  <td>{patternSelect(s.bass, (v) => update(i, { bass: v }), t("rhythm.layer_n", { layer: t("rhythm.row_bass"), n: i + 1 }))}</td>
                  <td>{patternSelect(s.harmony, (v) => update(i, { harmony: v }), t("rhythm.layer_n", { layer: t("rhythm.row_harmony"), n: i + 1 }))}</td>
                  <td>{patternSelect(s.percussion, (v) => update(i, { percussion: v }), t("rhythm.layer_n", { layer: t("rhythm.row_percussion"), n: i + 1 }))}</td>
                  <td>
                    <button className="btn icon-btn" aria-label={t("rhythm.remove_section", { n: i + 1 })} disabled={sections.length === 1} onClick={() => setSections((x) => x.filter((_, j) => j !== i))}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <button
              className="btn"
              onClick={() => {
                const last = sections[sections.length - 1];
                setSections([...sections, { startBar: last.endBar + 1, endBar: last.endBar + 4, bass: null, harmony: null, percussion: null }]);
              }}
            >
              <Plus size={14} /> {t("rhythm.add_section")}
            </button>
            <button
              className="btn"
              disabled={!sections[0].bass && !sections[0].harmony && !sections[0].percussion}
              onClick={() => setSections((x) => x.map((s) => ({ ...s, bass: s.bass ?? x[0].bass, harmony: s.harmony ?? x[0].harmony, percussion: s.percussion ?? x[0].percussion })))}
            >
              {t("rhythm.fill_down")}
            </button>
          </div>
          <div className="row">
            {instSelect(bassInst, setBassInst, t("rhythm.bass_instrument"), (i) => i.family !== "percussion" && i.low <= 45)}
            {instSelect(harmInst, setHarmInst, t("rhythm.harmony_instrument"), (i) => i.family !== "percussion" && i.family !== "voice")}
            {instSelect(percInst, setPercInst, t("rhythm.percussion_instrument"), (i) => i.family === "percussion" || i.id.startsWith("traditional.") && ["traditional.tambora", "traditional.alegre", "traditional.guacharaca", "traditional.maracas"].includes(i.id) || i.id === "andean.bombo")}
          </div>
          <div className="row">
            <label className="field">
              <span>{t("rhythm.quantize")}</span>
              <select className="select" value={quantize} onChange={(e) => setQuantize(e.target.value as "exact" | "sixteenth")}>
                <option value="exact">{t("rhythm.quantize_exact")}</option>
                <option value="sixteenth">{t("rhythm.quantize_sixteenth")}</option>
              </select>
            </label>
            <label className="check">
              <input type="checkbox" checked={keepBeat} onChange={(e) => setKeepBeat(e.target.checked)} /> {t("rhythm.keep_beat")}
            </label>
          </div>
          {problems.length > 0 && (
            <ul className="small rhythm-problems" role="alert">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <p className="small muted">{t("rhythm.convert_note")}</p>
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy || problems.length > 0 || !melody} onClick={apply}>
              {busy ? t("rhythm.converting") : t("rhythm.apply")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

const FAMILY_ORDER = ["andean_mestizo", "pacific", "tropical", "fusion"] as const;

/** Catálogo de ritmos con las descripciones de la persona usuaria. */
function GenreCatalog({ genres, canLearn, onLearn }: { genres: GenreView[]; canLearn: boolean; onLearn: (g: GenreView) => void }) {
  if (genres.length === 0) return null;
  return (
    <section className="panel genre-catalog" aria-labelledby="genre-catalog-title">
      <h2 id="genre-catalog-title">
        <BookOpen size={18} /> {t("genre.title")}
      </h2>
      <p className="small muted">{t("genre.note")}</p>
      {FAMILY_ORDER.map((f) => (
        <div key={f}>
          <h3 className="small muted">{t(`genre.family.${f}`)}</h3>
          <ul className="list">
            {genres
              .filter((g) => g.family === f)
              .map((g) => (
                <li key={g.id} className="genre-item">
                  <details>
                    <summary>
                      <strong>{g.name}</strong>
                      <span className="small muted">
                        {" · "}
                        {g.meters.length > 0 ? g.meters.map(([n, d]) => `${n}/${d}`).join(t("genre.or")) : t("genre.meter_unknown")}
                        {g.tempo ? ` · ${t("genre.tempo", { min: g.tempo[0], max: g.tempo[1] })}` : ""}
                      </span>
                      <span className={`badge ${g.validated > 0 ? "" : "warn"}`}>
                        {g.patterns === 0 ? t("genre.no_patterns") : t("genre.patterns", { n: g.patterns, v: g.validated })}
                      </span>
                    </summary>
                    <p className="small">«{g.description}»</p>
                    {g.inferred && <p className="small muted">{t("genre.inferred", { text: g.inferred })}</p>}
                    <button className="btn" disabled={!canLearn} onClick={() => onLearn(g)}>
                      <Sparkles size={14} /> {t("genre.learn")}
                    </button>
                  </details>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Arreglo automático con una plantilla y la instrumentación de su ritmo. */
function AutoArrangePanel({ project, patterns, setProject }: { project: ProjectView; patterns: RhythmPattern[]; setProject: (p: ProjectView) => void }) {
  const melodies = project.tracks.filter((tr) => tr.kind === "instrument" && tr.noteCount > 0);
  const [melody, setMelody] = useState(melodies[0]?.id ?? "");
  const [pattern, setPattern] = useState("");
  const [voice, setVoice] = useState<VoiceInterval | "">("third_below");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string[] | null>(null);
  const toast = useToast();
  useEffect(() => {
    if (!melodies.some((m) => m.id === melody)) setMelody(melodies[0]?.id ?? "");
  }, [melodies, melody]);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api.autoArrange({ melody, pattern, secondVoice: voice || null });
      setProject(r.project);
      setReport(r.report);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel" aria-labelledby="auto-arrange-title">
      <h2 id="auto-arrange-title">
        <Sparkles size={18} /> {t("arrange.title")}
      </h2>
      {melodies.length === 0 ? (
        <p className="muted">{t("rhythm.need_melody")}</p>
      ) : (
        <>
          <label className="field">
            <span>{t("rhythm.melody")}</span>
            <select className="select" value={melody} onChange={(e) => setMelody(e.target.value)}>
              {melodies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t("arrange.pattern")}</span>
            <select className="select" value={pattern} onChange={(e) => setPattern(e.target.value)}>
              <option value="">{t("rhythm.none")}</option>
              {patterns.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.genre || t("rhythm.no_genre")} · {p.name} ({p.meter.numerator}/{p.meter.denominator})
                  {p.validated ? "" : ` — ${t("rhythm.unvalidated")}`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t("voice.title")}</span>
            <select className="select" value={voice} onChange={(e) => setVoice(e.target.value as VoiceInterval | "")}>
              <option value="">{t("arrange.no_voice")}</option>
              <option value="third_below">{t("voice.third_below")}</option>
              <option value="sixth_below">{t("voice.sixth_below")}</option>
              <option value="third_above">{t("voice.third_above")}</option>
            </select>
          </label>
          <p className="small muted">{t("arrange.note")}</p>
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy || !pattern || !melody} onClick={run}>
              {busy ? t("rhythm.converting") : t("arrange.run")}
            </button>
          </div>
        </>
      )}
      <ArrangeReport report={report} onClose={() => setReport(null)} />
    </section>
  );
}
