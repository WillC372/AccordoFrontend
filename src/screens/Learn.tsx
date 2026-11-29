import { useEffect, useState } from "react";
import { BarChart3, GraduationCap, Lightbulb, Play, Ruler } from "lucide-react";
import { api, type PracticeReport, type ProjectView, type Recommendation } from "../lib/api";
import { errorMessage, t } from "../i18n";
import { midiNameEs } from "../lib/pitch";
import { useTransport } from "../components/Transport";

/** Vista Aprender: informe de estudio de una parte. */
export function Learn({ project }: { project: ProjectView }) {
  const tracks = project.tracks.filter((tr) => tr.kind === "instrument");
  const [trackId, setTrackId] = useState<string | null>(tracks[0]?.id ?? null);
  const [report, setReport] = useState<PracticeReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const transport = useTransport();

  useEffect(() => {
    if (!trackId || !tracks.some((tr) => tr.id === trackId)) setTrackId(tracks[0]?.id ?? null);
  }, [tracks, trackId]);

  useEffect(() => {
    if (!trackId) return setReport(null);
    let live = true;
    api
      .practiceReport(trackId)
      .then((r) => live && (setReport(r), setError(null)))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [trackId, project]);

  if (tracks.length === 0) {
    return (
      <div className="empty" style={{ margin: 24 }}>
        <GraduationCap size={24} />
        <p>{t("learn.empty_tracks")}</p>
      </div>
    );
  }

  const listen = (seconds: number) => {
    transport.seek(seconds);
    if (!transport.state.playing) transport.toggle();
  };

  return (
    <div className="learn">
      <div className="score-toolbar" role="toolbar" aria-label={t("learn.title")}>
        <label className="field-inline">
          <span>{t("learn.part")}</span>
          <select className="select" value={trackId ?? ""} onChange={(e) => setTrackId(e.target.value)}>
            {tracks.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {tr.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <div className="banner" role="alert">
          {error}
        </div>
      )}
      {report && report.noteCount === 0 && (
        <div className="empty" style={{ margin: 24 }}>
          <p>{t("learn.empty_notes")}</p>
        </div>
      )}
      {report && report.noteCount > 0 && (
        <div className="workspace-body">
          <section className="panel" aria-labelledby="learn-register">
            <h2 id="learn-register">
              <Ruler size={18} /> {t("learn.register")}
            </h2>
            <dl className="facts">
              <Fact label={t("learn.range")} value={range(report.lowest, report.highest)} />
              {report.tessitura && <Fact label={t("learn.tessitura")} value={range(...report.tessitura)} />}
              {report.instrumentRange && (
                <Fact label={t("learn.instrument_range")} value={range(...report.instrumentRange)} />
              )}
              <Fact label={t("learn.out_of_range")} value={String(report.outOfRange.length)} />
            </dl>
          </section>

          <section className="panel" aria-labelledby="learn-density">
            <h2 id="learn-density">
              <BarChart3 size={18} /> {t("learn.density")}
            </h2>
            <dl className="facts">
              <Fact label={t("learn.notes")} value={String(report.noteCount)} />
              <Fact label={t("learn.duration")} value={`${report.durationSeconds.toFixed(1).replace(".", ",")} s`} />
              <Fact label={t("learn.average")} value={num(report.averageNps)} />
              {report.hardestPassage && (
                <Fact
                  label={t("learn.hardest")}
                  value={t(
                    report.hardestPassage.firstBar === report.hardestPassage.lastBar
                      ? "learn.hardest_single"
                      : "learn.hardest_value",
                    {
                      from: report.hardestPassage.firstBar,
                      to: report.hardestPassage.lastBar,
                      nps: num(report.hardestPassage.notesPerSecond),
                    },
                  )}
                />
              )}
              <Fact
                label={t("learn.leap")}
                value={t("learn.leap_value", { n: report.largestLeap, over: report.leapsOverOctave })}
              />
            </dl>
            {report.hardestPassage && transport.state.available && (
              <div className="row">
                <button className="btn" onClick={() => listen(report.hardestPassage!.startSeconds)}>
                  <Play size={14} /> {t("learn.listen")}
                </button>
              </div>
            )}
          </section>

          {report.difficulty && (
            <section className="panel" aria-labelledby="learn-difficulty">
              <h2 id="learn-difficulty">
                <GraduationCap size={18} /> {t("learn.difficulty")}
              </h2>
              <p>
                <strong>{t("learn.level", { level: report.difficulty.level })}</strong> ·{" "}
                {t(`learn.level_${report.difficulty.level}`)}
              </p>
              {(["density", "leaps", "register", "span"] as const).map((f) => (
                <div key={f} className="factor">
                  <span className="small">{t(`learn.factor_${f}`)}</span>
                  <meter min={0} max={1} value={report.difficulty![f]} aria-label={t(`learn.factor_${f}`)} />
                </div>
              ))}
            </section>
          )}

          <section className="panel" aria-labelledby="learn-recs">
            <h2 id="learn-recs">
              <Lightbulb size={18} /> {t("learn.recommendations")}
            </h2>
            {report.recommendations.length === 0 ? (
              <p className="muted">{t("learn.no_recommendations")}</p>
            ) : (
              <ul className="recs">
                {report.recommendations.map((r, i) => (
                  <li key={i}>{recommendation(r)}</li>
                ))}
              </ul>
            )}
            <p className="small muted">{t("learn.limits")}</p>
          </section>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="small muted">{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

const num = (x: number) => x.toFixed(1).replace(".", ",");
const range = (lo: number | null, hi: number | null) =>
  lo === null || hi === null ? "—" : lo === hi ? midiNameEs(lo) : `${midiNameEs(lo)} – ${midiNameEs(hi)}`;

export function recommendation(r: Recommendation): string {
  switch (r.code) {
    case "out_of_range":
      return t("learn.rec.out_of_range", { count: r.count });
    case "slow_practice":
      return t("learn.rec.slow_practice", { bpm: r.bpm, original: r.original_bpm });
    case "isolate_passage":
      return t("learn.rec.isolate_passage", { from: r.first_bar, to: r.last_bar });
    case "leaps":
      return t("learn.rec.leaps", { largest: r.largest });
    case "extreme_register":
      return t("learn.rec.extreme_register", { percent: r.percent });
    case "unvalidated_instrument":
      return t("learn.rec.unvalidated_instrument");
  }
}
