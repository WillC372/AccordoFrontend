import { useEffect, useState } from "react";
import { api, type AnalysisSource, type DomainCommand, type ProjectView } from "../lib/api";
import { errorMessage, t } from "../i18n";
import { keyOptions, keyValue } from "../lib/music";
import { Modal } from "./Modal";
import { useToast } from "./Toasts";

/** Intervalos para transportar: [clave de texto, grados, semitonos]. */
export const INTERVALS: [string, number, number][] = [
  ["interval.m2", 1, 1],
  ["interval.M2", 1, 2],
  ["interval.m3", 2, 3],
  ["interval.M3", 2, 4],
  ["interval.P4", 3, 5],
  ["interval.A4", 3, 6],
  ["interval.P5", 4, 7],
  ["interval.m6", 5, 8],
  ["interval.M6", 5, 9],
  ["interval.m7", 6, 10],
  ["interval.M7", 6, 11],
  ["interval.P8", 7, 12],
];

export function TransposeDialog({ open, onClose, setProject }: { open: boolean; onClose: () => void; setProject: (p: ProjectView) => void }) {
  const [index, setIndex] = useState(1);
  const [down, setDown] = useState(false);
  const toast = useToast();
  const apply = async () => {
    const [, steps, semis] = INTERVALS[index];
    try {
      setProject(await api.transposeProject(down ? -steps : steps, down ? -semis : semis));
      onClose();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };
  return (
    <Modal open={open} title={t("transpose.title")} onClose={onClose}>
      <div className="row">
        <label className="field" style={{ flex: 1 }}>
          <span>{t("transpose.interval")}</span>
          <select className="select" value={index} onChange={(e) => setIndex(Number(e.target.value))}>
            {INTERVALS.map(([label], i) => (
              <option key={label} value={i}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("transpose.direction")}</span>
          <select className="select" value={down ? "down" : "up"} onChange={(e) => setDown(e.target.value === "down")}>
            <option value="up">{t("transpose.up")}</option>
            <option value="down">{t("transpose.down")}</option>
          </select>
        </label>
      </div>
      <p className="small muted">{t("transpose.notes")}</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-primary" onClick={apply}>
          {t("transpose.apply")}
        </button>
      </div>
    </Modal>
  );
}

export function AnalysisDialog({ open, onClose, run }: { open: boolean; onClose: () => void; run: (c: DomainCommand) => Promise<void> }) {
  const [results, setResults] = useState<AnalysisSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keyLabels = new Map(keyOptions().map((k) => [keyValue(k.fifths, k.mode), k.label]));
  useEffect(() => {
    if (!open) return;
    setResults(null);
    setError(null);
    api
      .analyze()
      .then(setResults)
      .catch((e) => setError(errorMessage(e)));
  }, [open]);
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  return (
    <Modal open={open} title={t("analysis.title")} onClose={onClose}>
      {error ? (
        <p className="muted">{error}</p>
      ) : results === null ? (
        <p className="muted">{t("analysis.working")}</p>
      ) : results.length === 0 ? (
        <p className="muted">{t("analysis.nothing")}</p>
      ) : (
        <div className="analysis">
          {results.map((r) => (
            <section key={r.trackId ?? "score"}>
              <h3 className="small">{r.trackId ? t("analysis.audio_source", { name: r.name, seconds: Math.round(r.seconds) }) : t("analysis.score_source")}</h3>
              <ul className="list">
                {r.keys.map((k, i) => (
                  <li key={`k${i}`}>
                    <span className="grow">
                      {keyLabels.get(keyValue(k.key.fifths, k.key.mode)) ?? `${k.key.fifths}`}
                      {i === 0 && <span className="small muted"> · {t("analysis.most_likely")}</span>}
                    </span>
                    <span className={`badge ${k.confidence >= 0.5 ? "ok" : "warn"}`}>{pct(k.confidence)}</span>
                    <button className="btn" onClick={() => run({ type: "set_key", change: { at: 0, key: k.key, confidence: k.confidence } })}>
                      {t("analysis.apply")}
                    </button>
                  </li>
                ))}
                {r.tempos.map((tp, i) => (
                  <li key={`t${i}`}>
                    <span className="grow">{t("analysis.tempo", { bpm: tp.bpm.toFixed(1) })}</span>
                    <span className={`badge ${tp.confidence >= 0.5 ? "ok" : "warn"}`}>{pct(tp.confidence)}</span>
                    <button className="btn" onClick={() => run({ type: "set_tempo", at: 0, bpm: Math.round(tp.bpm * 10) / 10 })}>
                      {t("analysis.apply")}
                    </button>
                  </li>
                ))}
                {r.trackId && r.tempos.length === 0 && <li className="small muted">{t("analysis.no_tempo")}</li>}
              </ul>
            </section>
          ))}
          <p className="small muted">{t("analysis.disclaimer")}</p>
        </div>
      )}
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          {t("common.close")}
        </button>
      </div>
    </Modal>
  );
}
