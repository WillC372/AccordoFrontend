import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileAudio,
  FileMusic,
  History as HistoryIcon,
  Layers,
  Lock,
  Music2,
  Redo2,
  Save,
  Scale,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { ask, open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  api,
  newId,
  type DomainCommand,
  type ExportDecision,
  type ExportPurpose,
  type ProjectView,
  type RightsLayer,
  type RightsStatus,
  type Role,
  type TrackView,
  type VersionInfo,
} from "../lib/api";
import { errorMessage, formatDate, t } from "../i18n";
import { keyOptions, keyValue, METER_DENOMINATORS } from "../lib/music";
import { useToast } from "../components/Toasts";
import { Transport, useTransport } from "../components/Transport";
import { AudioEditor } from "./AudioEditor";
import { AnalysisDialog, TransposeDialog } from "../components/ProjectTools";
import { ScoreEditor } from "./ScoreEditor";
import { Learn } from "./Learn";
import { Rhythms } from "./Rhythms";

type Run = (cmd: DomainCommand) => Promise<void>;

export type WorkspaceView = "overview" | "audio" | "score" | "learn" | "rhythms";

export function Workspace({
  project,
  setProject,
  onClose,
  view = "overview",
}: {
  project: ProjectView;
  setProject: (p: ProjectView) => void;
  onClose: () => void;
  view?: WorkspaceView;
}) {
  const toast = useToast();
  const { refresh: refreshTransport } = useTransport();
  // La duración y el estado del transporte dependen del contenido del proyecto.
  useEffect(() => refreshTransport(), [project, refreshTransport]);
  const run: Run = async (cmd) => {
    try {
      setProject(await api.execute(cmd));
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };
  const call = async (fn: () => Promise<ProjectView>, success?: string) => {
    try {
      setProject(await fn());
      if (success) toast("success", success);
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const close = async () => {
    if (project.dirty) {
      const ok = await ask(t("workspace.confirm_close_body"), {
        title: t("workspace.confirm_close_title"),
        kind: "warning",
      });
      if (!ok) return;
    }
    onClose();
  };

  const undoTitle = project.undoLabel ? `${t("workspace.undo")} ${t(project.undoLabel)} (Ctrl+Z)` : t("workspace.undo");

  return (
    <>
      <header className="workspace-header">
        <div className="workspace-title">
          <h1>{project.title}</h1>
          <div className="path" title={project.path}>
            {project.path}
          </div>
        </div>
        <span className={`save-state ${project.dirty ? "dirty" : ""}`} aria-live="polite">
          {project.dirty ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
          {project.dirty ? t("workspace.unsaved") : t("workspace.saved")}
        </span>
        <Transport hasAudio={project.tracks.some((tr) => tr.clipCount > 0 || tr.noteCount > 0)} />
        <div className="toolbar">
          <button className="btn icon-btn" title={undoTitle} aria-label={undoTitle} disabled={!project.canUndo} onClick={() => call(api.undo)}>
            <Undo2 size={16} />
          </button>
          <button
            className="btn icon-btn"
            title={`${t("workspace.redo")} (Ctrl+Y)`}
            aria-label={t("workspace.redo")}
            disabled={!project.canRedo}
            onClick={() => call(api.redo)}
          >
            <Redo2 size={16} />
          </button>
        </div>
        <button className="btn btn-primary" onClick={() => call(api.save, t("workspace.saved"))} title="Ctrl+S">
          <Save size={16} /> {t("workspace.save")}
        </button>
        <button className="btn btn-ghost icon-btn" title={t("workspace.close")} aria-label={t("workspace.close")} onClick={close}>
          <X size={18} />
        </button>
      </header>

      {project.missingMedia.length > 0 && (
        <div className="banner" role="alert">
          <AlertTriangle size={16} /> {t("workspace.missing_media", { count: project.missingMedia.length })}
        </div>
      )}

      {view === "audio" ? (
        <AudioEditor project={project} run={run} setProject={setProject} />
      ) : view === "score" ? (
        <ScoreEditor project={project} run={run} setProject={setProject} />
      ) : view === "learn" ? (
        <Learn project={project} />
      ) : view === "rhythms" ? (
        <Rhythms project={project} setProject={setProject} />
      ) : (
        <div className="workspace-body">
          <MusicalProperties project={project} run={run} setProject={setProject} />
          <Tracks project={project} run={run} setProject={setProject} />
          <Credits project={project} run={run} />
          <Rights project={project} run={run} />
          <Versions project={project} setProject={setProject} />
          <Export project={project} />
        </div>
      )}
    </>
  );
}

function MusicalProperties({ project, run, setProject }: { project: ProjectView; run: Run; setProject: (p: ProjectView) => void }) {
  const [dialog, setDialog] = useState<null | "transpose" | "analyze">(null);
  const [tempo, setTempo] = useState(String(project.tempoBpm));
  useEffect(() => setTempo(String(project.tempoBpm)), [project.tempoBpm]);
  const [num, den] = project.meter;
  const keys = keyOptions();

  const applyTempo = () => {
    const bpm = Number(tempo.replace(",", "."));
    if (bpm !== project.tempoBpm) run({ type: "set_tempo", at: 0, bpm });
  };

  return (
    <section className="panel" aria-labelledby="props-title">
      <h2 id="props-title">
        <Music2 size={18} /> {t("props.title")}
      </h2>
      <div className="row">
        <label className="field" style={{ width: 120 }}>
          <span>{t("props.tempo")}</span>
          <input
            className="input"
            inputMode="decimal"
            value={tempo}
            onChange={(e) => setTempo(e.target.value)}
            onBlur={applyTempo}
            onKeyDown={(e) => e.key === "Enter" && applyTempo()}
            aria-describedby="tempo-unit"
          />
        </label>
        <span id="tempo-unit" className="small muted" style={{ paddingBottom: 8 }}>
          {t("props.tempo_unit")}
        </span>
      </div>
      <div className="row">
        <label className="field">
          <span>{t("props.meter")}</span>
          <div className="row" style={{ alignItems: "center" }}>
            <select
              className="select"
              aria-label={t("props.meter_numerator")}
              value={num}
              onChange={(e) => run({ type: "set_meter", bar: 0, signature: { numerator: Number(e.target.value), denominator: den } })}
            >
              {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span aria-hidden>/</span>
            <select
              className="select"
              aria-label={t("props.meter_denominator")}
              value={den}
              onChange={(e) => run({ type: "set_meter", bar: 0, signature: { numerator: num, denominator: Number(e.target.value) } })}
            >
              {METER_DENOMINATORS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </label>
        <label className="field" style={{ flex: 1, minWidth: 220 }}>
          <span>{t("props.key")}</span>
          <select
            className="select"
            value={keyValue(project.keyFifths, project.keyMode)}
            onChange={(e) => {
              const k = keys.find((o) => keyValue(o.fifths, o.mode) === e.target.value)!;
              run({ type: "set_key", change: { at: 0, key: { fifths: k.fifths, mode: k.mode }, confidence: null } });
            }}
          >
            {keys.map((k) => (
              <option key={keyValue(k.fifths, k.mode)} value={keyValue(k.fifths, k.mode)}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <button className="btn" onClick={() => setDialog("analyze")}>
          {t("props.analyze")}
        </button>
        <button className="btn" onClick={() => setDialog("transpose")}>
          {t("props.transpose")}
        </button>
      </div>
      <TransposeDialog open={dialog === "transpose"} onClose={() => setDialog(null)} setProject={setProject} />
      <AnalysisDialog open={dialog === "analyze"} onClose={() => setDialog(null)} run={run} />
    </section>
  );
}

function Tracks({ project, run, setProject }: { project: ProjectView; run: Run; setProject: (p: ProjectView) => void }) {
  const [importing, setImporting] = useState(false);
  const toast = useToast();

  const importAudio = async () => {
    const path = await openDialog({
      multiple: false,
      title: t("tracks.import"),
      filters: [{ name: t("tracks.import_filter"), extensions: ["wav", "flac", "mp3", "ogg", "aif", "aiff", "m4a", "mp4", "aac"] }],
    });
    if (typeof path !== "string") return;
    setImporting(true);
    try {
      setProject(await api.importAudio(path));
      toast("info", t("tracks.imported"));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setImporting(false);
    }
  };

  const importMidi = async () => {
    const path = await openDialog({
      multiple: false,
      title: t("tracks.import_midi"),
      filters: [{ name: t("tracks.score_filter"), extensions: ["mid", "midi", "musicxml", "xml", "mxl"] }],
    });
    if (typeof path !== "string") return;
    setImporting(true);
    try {
      setProject(await api.importScore(path));
      toast("info", t("tracks.imported_midi"));
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setImporting(false);
    }
  };

  const setMix = (tr: TrackView, patch: Partial<{ volume_db: number; pan: number; mute: boolean; solo: boolean }>) =>
    run({
      type: "set_track_mix",
      id: tr.id,
      mix: { volume_db: tr.volumeDb, pan: tr.pan, mute: tr.mute, solo: tr.solo, ...patch },
    });

  return (
    <section className="panel" aria-labelledby="tracks-title">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 id="tracks-title">
          <Layers size={18} /> {t("tracks.title")}
        </h2>
        <div className="row">
          <button className="btn" onClick={importMidi} disabled={importing}>
            <FileMusic size={16} /> {t("tracks.import_midi")}
          </button>
          <button className="btn" onClick={importAudio} disabled={importing}>
            <FileAudio size={16} /> {importing ? t("tracks.importing") : t("tracks.import")}
          </button>
        </div>
      </div>
      {project.tracks.length === 0 ? (
        <div className="empty">
          <strong>{t("tracks.empty_title")}</strong>
          <span className="small">{t("tracks.empty_body")}</span>
        </div>
      ) : (
        <ul className="list">
          {project.tracks.map((tr) => (
            <li key={tr.id} className="track-row">
              <span className="track-swatch" style={{ background: `var(--track-${tr.color % 8})` }} aria-hidden />
              <span className="grow track-name">
                <span className="ellipsis" title={tr.name}>
                  {tr.name}
                </span>
                <span className="small muted">
                  {tr.kind === "instrument"
                    ? tr.noteCount === 1
                      ? t("tracks.notes_one")
                      : t("tracks.notes", { count: tr.noteCount })
                    : tr.clipCount === 1
                      ? t("tracks.clips_one")
                      : t("tracks.clips", { count: tr.clipCount })}
                </span>
              </span>
              <span className="track-controls">
                {tr.kind === "audio" && (
                  <>
                    <VolumeSlider track={tr} onCommit={(db) => setMix(tr, { volume_db: db })} />
                    <button
                      className={`btn icon-btn toggle ${tr.mute ? "on warn" : ""}`}
                      aria-pressed={tr.mute}
                      title={t("tracks.mute")}
                      aria-label={`${t("tracks.mute")}: ${tr.name}`}
                      onClick={() => setMix(tr, { mute: !tr.mute })}
                    >
                      M
                    </button>
                    <button
                      className={`btn icon-btn toggle ${tr.solo ? "on" : ""}`}
                      aria-pressed={tr.solo}
                      title={t("tracks.solo")}
                      aria-label={`${t("tracks.solo")}: ${tr.name}`}
                      onClick={() => setMix(tr, { solo: !tr.solo })}
                    >
                      S
                    </button>
                  </>
                )}
                <button
                  className="btn btn-ghost icon-btn"
                  title={t("tracks.remove")}
                  aria-label={`${t("tracks.remove")}: ${tr.name}`}
                  onClick={() => run({ type: "remove_track", id: tr.id })}
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Deslizador de volumen: muestra el valor al arrastrar y confirma un solo comando al soltar. */
function VolumeSlider({ track, onCommit }: { track: TrackView; onCommit: (db: number) => void }) {
  const [value, setValue] = useState(track.volumeDb);
  useEffect(() => setValue(track.volumeDb), [track.volumeDb]);
  const commit = () => {
    if (value !== track.volumeDb) onCommit(value);
  };
  return (
    <label className="volume">
      <input
        type="range"
        min={-60}
        max={6}
        step={0.5}
        value={value}
        aria-label={t("tracks.volume", { name: track.name })}
        onChange={(e) => setValue(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="small muted">{t("tracks.db", { value: value.toFixed(1) })}</span>
    </label>
  );
}

const ROLES: Role[] = ["Composer", "Lyricist", "Arranger", "Transcriber", "Performer", "Producer", "Editor"];

function Credits({ project, run }: { project: ProjectView; run: Run }) {
  const [name, setName] = useState("");
  const registered = !!project.registered;
  // En una obra registrada no se añaden compositores ni letristas, y el
  // arreglista solo si hay un arreglo.
  const allowed = (r: Role) =>
    !registered || (r !== "Composer" && r !== "Lyricist" && (r !== "Arranger" || !!project.hasArrangement));
  const [role, setRole] = useState<Role>("Composer");
  useEffect(() => {
    if (!allowed(role)) setRole(ROLES.find(allowed) ?? "Performer");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registered, project.hasArrangement]);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !allowed(role)) return;
    run({
      type: "add_contributor",
      contributor: { id: newId(), name: name.trim(), role, declared_by_user: true, locked: false },
    }).then(() => setName(""));
  };
  return (
    <section className="panel" aria-labelledby="credits-title">
      <h2 id="credits-title">
        <Users size={18} /> {t("credits.title")}
      </h2>
      {registered && (
        <p className="small registered-note" role="note">
          <Lock size={14} /> {t(project.hasArrangement ? "credits.registered_with_arrangement" : "credits.registered")}
        </p>
      )}
      {project.contributors.length === 0 ? (
        <p className="muted small">{t("credits.empty")}</p>
      ) : (
        <ul className="list">
          {project.contributors.map((c) => (
            <li key={c.id}>
              <span className="grow">
                {c.name}
                {c.locked && (
                  <span className="small muted" title={t("credits.locked")}>
                    {" "}
                    <Lock size={12} aria-label={t("credits.locked")} />
                  </span>
                )}
              </span>
              <span className="badge info">{t(`role.${c.role}`)}</span>
              {!c.locked && (
                <button
                  className="btn btn-ghost icon-btn"
                  aria-label={`${t("common.remove")}: ${c.name}`}
                  title={t("common.remove")}
                  onClick={() => run({ type: "remove_contributor", id: c.id })}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="row" onSubmit={add}>
        <label className="field" style={{ flex: 1, minWidth: 160 }}>
          <span>{t("credits.name")}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </label>
        <label className="field">
          <span>{t("credits.role")}</span>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r} disabled={!allowed(r)}>
                {t(`role.${r}`)}
                {!allowed(r) ? ` — ${t(r === "Arranger" ? "credits.needs_arrangement" : "credits.owner_fixed")}` : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit" disabled={!name.trim()}>
          {t("common.add")}
        </button>
      </form>
      <p className="small muted">{t("credits.arranger_note")}</p>
    </section>
  );
}

const LAYERS: RightsLayer[] = ["Composition", "Lyrics", "Arrangement", "Performance", "Recording", "Samples", "Edition"];
const STATUS_KINDS = ["original", "public_domain", "open_license", "protected", "unknown"] as const;
type StatusKind = (typeof STATUS_KINDS)[number];

function statusFrom(kind: StatusKind, extra: string): RightsStatus {
  switch (kind) {
    case "open_license":
      return { kind, spdx: extra.trim() };
    case "protected":
      return { kind, permission: extra.trim() || null };
    default:
      return { kind };
  }
}

function decisionBadge(d: ExportDecision) {
  const cls = { allowed: "ok", allowed_with_warnings: "warn", requires_confirmation: "warn", blocked: "error" }[d.decision];
  return <span className={`badge ${cls}`}>{t(`decision.${d.decision}`)}</span>;
}

function Rights({ project, run }: { project: ProjectView; run: Run }) {
  const [layer, setLayer] = useState<RightsLayer>("Composition");
  const [kind, setKind] = useState<StatusKind>("original");
  const [extra, setExtra] = useState("");
  const [attribution, setAttribution] = useState("");
  const [decisions, setDecisions] = useState<Partial<Record<ExportPurpose, ExportDecision>>>({});

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.exportCheck("Private"), api.exportCheck("Distribution")])
      .then(([p, d]) => !cancelled && setDecisions({ Private: p, Distribution: d }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [project.rights]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (kind === "open_license" && !extra.trim()) return;
    run({
      type: "add_rights",
      record: {
        id: newId(),
        subject: { kind: "project" },
        layer,
        status: statusFrom(kind, extra),
        attribution: attribution.trim() || null,
        source: null,
        notes: null,
        locked: false,
      },
    }).then(() => {
      setExtra("");
      setAttribution("");
    });
  };

  return (
    <section className="panel" aria-labelledby="rights-title">
      <h2 id="rights-title">
        <Scale size={18} /> {t("rights.title")}
      </h2>
      {project.rights.length === 0 ? (
        <p className="muted small">{t("rights.empty")}</p>
      ) : (
        <ul className="list">
          {project.rights.map((r) => (
            <li key={r.id}>
              <span className="grow">
                {t(`layer.${r.layer}`)}
                {r.subject.kind === "asset" && r.source && (
                  <span className="small muted"> · {t("rights.subject_asset", { name: r.source })}</span>
                )}
                {r.attribution && <span className="small muted"> · {r.attribution}</span>}
                {r.locked && (
                  <span className="small muted" title={t("rights.locked")}>
                    {" "}
                    <Lock size={12} aria-label={t("rights.locked")} />
                  </span>
                )}
              </span>
              {r.status.kind === "open_license" || r.status.kind === "ai_generated" ? (
                <span className="badge info">
                  {t(`status.${r.status.kind}`)}
                  {r.status.kind === "open_license" && ` ${r.status.spdx}`}
                </span>
              ) : (
                <select
                  className={`select status-select ${r.status.kind === "unknown" ? "warn" : ""}`}
                  value={r.status.kind}
                  aria-label={t("rights.change_status", { name: t(`layer.${r.layer}`) })}
                  onChange={(e) => {
                    const kind = e.target.value as "original" | "public_domain" | "protected" | "unknown";
                    run({ type: "update_rights", record: { ...r, status: statusFrom(kind, "") } });
                  }}
                >
                  {(["original", "public_domain", "protected", "unknown"] as const).map((k) => (
                    <option key={k} value={k}>
                      {t(`status.${k}`)}
                    </option>
                  ))}
                </select>
              )}
              {!r.locked && (
                <button
                  className="btn btn-ghost icon-btn"
                  aria-label={`${t("common.remove")}: ${t(`layer.${r.layer}`)}`}
                  title={t("common.remove")}
                  onClick={() => run({ type: "remove_rights", id: r.id })}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="row" onSubmit={add}>
        <label className="field">
          <span>{t("rights.layer")}</span>
          <select className="select" value={layer} onChange={(e) => setLayer(e.target.value as RightsLayer)}>
            {LAYERS.map((l) => (
              <option key={l} value={l}>
                {t(`layer.${l}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("rights.status")}</span>
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as StatusKind)}>
            {STATUS_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`status.${k}`)}
              </option>
            ))}
          </select>
        </label>
        {(kind === "open_license" || kind === "protected") && (
          <label className="field" style={{ flex: 1, minWidth: 160 }}>
            <span>{kind === "open_license" ? t("rights.license") : t("rights.permission")}</span>
            <input
              className="input"
              value={extra}
              placeholder={kind === "open_license" ? "CC-BY-4.0" : ""}
              onChange={(e) => setExtra(e.target.value)}
            />
          </label>
        )}
        <label className="field" style={{ flex: 1, minWidth: 160 }}>
          <span>{t("rights.attribution")}</span>
          <input className="input" value={attribution} onChange={(e) => setAttribution(e.target.value)} />
        </label>
        <button className="btn" type="submit" disabled={kind === "open_license" && !extra.trim()}>
          {t("common.add")}
        </button>
      </form>
      <ul className="list" aria-label={t("rights.export_eval")}>
        {(["Private", "Distribution"] as ExportPurpose[]).map((purpose) => {
          const d = decisions[purpose];
          return (
            <li key={purpose} style={{ flexDirection: "column", alignItems: "stretch" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span>{t(purpose === "Private" ? "rights.export_private" : "rights.export_distribution")}</span>
                {d && decisionBadge(d)}
              </div>
              {d && "reasons" in d && (
                <ul className="reasons">
                  {d.reasons.map((r) => (
                    <li key={r}>{t(`reason.${r}`)}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <p className="small muted">{t("rights.disclaimer")}</p>
    </section>
  );
}

function Versions({ project, setProject }: { project: ProjectView; setProject: (p: ProjectView) => void }) {
  const [versions, setVersions] = useState<VersionInfo[] | null>(null);
  const [name, setName] = useState("");
  const toast = useToast();
  const load = () =>
    api
      .listVersions()
      .then(setVersions)
      .catch((e) => toast("error", errorMessage(e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createVersion(name);
      setName("");
      await load();
    } catch (err) {
      toast("error", errorMessage(err));
    }
  };

  const restore = async (v: VersionInfo) => {
    const ok = await ask(t("versions.restore_confirm", { name: v.name }), { title: t("versions.restore"), kind: "warning" });
    if (!ok) return;
    try {
      setProject(await api.restoreVersion(v.id));
      await load();
    } catch (err) {
      toast("error", errorMessage(err));
    }
  };

  return (
    <section className="panel" aria-labelledby="versions-title">
      <h2 id="versions-title">
        <HistoryIcon size={18} /> {t("versions.title")}
      </h2>
      <form className="row" onSubmit={create}>
        <input
          className="input"
          style={{ flex: 1 }}
          value={name}
          aria-label={t("versions.name_placeholder")}
          placeholder={t("versions.name_placeholder")}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
        />
        <button className="btn" type="submit" disabled={!name.trim()}>
          {t("versions.create")}
        </button>
      </form>
      {versions === null ? (
        <p className="muted">{t("common.loading")}</p>
      ) : versions.length === 0 ? (
        <p className="muted small">{t("versions.empty")}</p>
      ) : (
        <ul className="list">
          {[...versions].reverse().map((v) => (
            <li key={v.id}>
              <Clock size={14} className="muted" aria-hidden />
              <span className="grow">
                {v.name}
                <span className="small muted" style={{ display: "block" }}>
                  {formatDate(v.created_ms)} · {v.author === "user" ? t("versions.by_user") : v.author}
                </span>
              </span>
              <button className="btn" onClick={() => restore(v)}>
                {t("versions.restore")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Export({ project }: { project: ProjectView }) {
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const hasNotes = project.tracks.some((tr) => tr.noteCount > 0);
  const hasParts = project.tracks.some((tr) => tr.kind === "instrument");
  const hasSound = hasNotes || project.tracks.some((tr) => tr.clipCount > 0);

  const run = async (kind: "wav" | "midi" | "musicxml") => {
    const ext = { wav: "wav", midi: "mid", musicxml: "musicxml" }[kind];
    const path = await saveDialog({
      title: t(`export.${kind}`),
      defaultPath: `${project.title}.${ext}`,
      filters: [{ name: kind.toUpperCase(), extensions: [ext] }],
    });
    if (!path) return;
    setBusy(kind);
    try {
      if (kind === "wav") {
        const secs = await api.exportWav(path);
        toast("success", t("export.done_wav", { seconds: secs.toFixed(1) }));
      } else if (kind === "midi") {
        await api.exportMidi(path);
        toast("success", t("export.done_midi"));
      } else {
        await api.exportMusicXml(path);
        toast("success", t("export.done_musicxml"));
      }
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel" aria-labelledby="export-title">
      <h2 id="export-title">
        <Download size={18} /> {t("export.title")}
      </h2>
      <div className="row">
        <button className="btn" disabled={!hasSound || busy !== null} onClick={() => run("wav")}>
          {busy === "wav" ? t("export.working") : t("export.wav")}
        </button>
        <button className="btn" disabled={!hasNotes || busy !== null} onClick={() => run("midi")}>
          {busy === "midi" ? t("export.working") : t("export.midi")}
        </button>
        <button className="btn" disabled={!hasParts || busy !== null} onClick={() => run("musicxml")}>
          {busy === "musicxml" ? t("export.working") : t("export.musicxml")}
        </button>
      </div>
      <p className="small muted">{t("export.notes")}</p>
    </section>
  );
}
