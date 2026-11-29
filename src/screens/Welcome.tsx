import { useEffect, useState } from "react";
import { FolderOpen, Plus, X } from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api, type RecentProject } from "../lib/api";
import { errorMessage, formatDate, t } from "../i18n";
import { AccordoSymbol } from "../components/Logo";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toasts";

export function Welcome({
  onOpenPath,
  onCreated,
  createRequested,
  onCreateHandled,
}: {
  onOpenPath: (path: string) => void;
  onCreated: () => void;
  createRequested: boolean;
  onCreateHandled: () => void;
}) {
  const [recent, setRecent] = useState<RecentProject[] | null>(null);
  const [creating, setCreating] = useState(false);
  const toast = useToast();

  const loadRecent = () =>
    api
      .recentProjects()
      .then(setRecent)
      .catch((e) => {
        setRecent([]);
        toast("error", errorMessage(e));
      });

  useEffect(() => {
    loadRecent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (createRequested) {
      setCreating(true);
      onCreateHandled();
    }
  }, [createRequested, onCreateHandled]);

  const pickProject = async () => {
    const path = await openDialog({ directory: true, title: t("welcome.open") });
    if (typeof path === "string") onOpenPath(path);
  };

  return (
    <div className="welcome">
      <section className="hero" aria-labelledby="welcome-title">
        <div>
          <h1 id="welcome-title">{t("welcome.title")}</h1>
          <p>{t("app.tagline")}</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => setCreating(true)}>
              <Plus size={18} /> {t("welcome.create")}
            </button>
            <button className="btn btn-lg" onClick={pickProject}>
              <FolderOpen size={18} /> {t("welcome.open")}
            </button>
          </div>
          <p className="small muted" style={{ marginTop: 16, marginBottom: 0 }}>
            {t("welcome.shortcuts")}
          </p>
        </div>
        <div className="hero-symbol">
          <AccordoSymbol size={220} />
        </div>
      </section>

      <section aria-labelledby="recent-title">
        <div className="section-head">
          <h2 id="recent-title">{t("welcome.recent")}</h2>
        </div>
        {recent === null ? (
          <p className="muted">{t("common.loading")}</p>
        ) : recent.length === 0 ? (
          <div className="empty">
            <strong>{t("welcome.recent_empty_title")}</strong>
            <span>{t("welcome.recent_empty_body")}</span>
          </div>
        ) : (
          <ul className="recent-grid">
            {recent.map((r) => (
              <li key={r.path} className="recent-item">
                <button className="recent-card" disabled={r.missing} onClick={() => onOpenPath(r.path)}>
                  <span className="recent-glyph" aria-hidden>
                    {r.title.charAt(0).toUpperCase()}
                  </span>
                  <span className="recent-meta">
                    <span className="recent-title">{r.title}</span>
                    <span className="small muted" style={{ display: "block" }}>
                      {r.missing ? (
                        <span className="badge warn">{t("welcome.recent_missing")}</span>
                      ) : (
                        formatDate(r.openedMs)
                      )}
                    </span>
                  </span>
                </button>
                <button
                  className="btn btn-ghost icon-btn forget"
                  title={t("welcome.recent_forget")}
                  aria-label={`${t("welcome.recent_forget")}: ${r.title}`}
                  onClick={() => api.forgetRecent(r.path).then(loadRecent)}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CreateProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          onCreated();
        }}
      />
    </div>
  );
}

function CreateProjectDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (open) {
      setTitle("");
      setBusy(false);
    }
  }, [open]);

  const chooseFolder = async () => {
    const path = await openDialog({ directory: true, title: t("create.folder") });
    if (typeof path === "string") setFolder(path);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folder || !title.trim()) return;
    setBusy(true);
    try {
      await api.createProject(folder, title.trim());
      onCreated();
    } catch (err) {
      toast("error", errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={t("create.title")} onClose={onClose}>
      <form onSubmit={submit} style={{ display: "contents" }}>
        <label className="field">
          <span>{t("create.name")}</span>
          <input
            className="input"
            autoFocus
            value={title}
            maxLength={120}
            placeholder={t("create.name_placeholder")}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <div className="field">
          <span>{t("create.folder")}</span>
          <div className="row" style={{ alignItems: "center" }}>
            <button type="button" className="btn" onClick={chooseFolder}>
              <FolderOpen size={16} /> {t("create.choose_folder")}
            </button>
            <span className="small muted" style={{ fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
              {folder ?? t("create.no_folder")}
            </span>
          </div>
        </div>
        {title.trim() && <p className="small muted">{t("create.hint", { name: title.trim() })}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!folder || !title.trim() || busy}>
            {t("create.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
