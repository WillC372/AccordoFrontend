import { useCallback, useEffect, useState } from "react";
import { AudioWaveform, Drum, FileMusic, FolderKanban, GraduationCap, Home, Moon, Sun } from "lucide-react";
import { api, type ProjectView } from "./lib/api";
import { errorMessage, formatDate, t } from "./i18n";
import { AccordoSymbol } from "./components/Logo";
import { Modal } from "./components/Modal";
import { useToast } from "./components/Toasts";
import { TransportProvider } from "./components/Transport";
import { Welcome } from "./screens/Welcome";
import { Workspace } from "./screens/Workspace";
import { open as openDialog } from "@tauri-apps/plugin-dialog";

type Screen = "home" | "project" | "audio" | "score" | "learn" | "rhythms";

export function App() {
  const [project, setProject] = useState<ProjectView | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [recovery, setRecovery] = useState<number | null>(null);
  const [createRequested, setCreateRequested] = useState(false);
  const [version, setVersion] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("accordo.theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("accordo.theme", theme);
    } catch {
      /* preferencia no persistente */
    }
  }, [theme]);
  const toast = useToast();

  useEffect(() => {
    api.appInfo().then((i) => setVersion(i.version)).catch(() => {});
    api.currentProject().then((p) => {
      if (p) {
        setProject(p);
        setScreen("project");
      }
    }).catch(() => {});
  }, []);

  const openPath = useCallback(
    async (path: string) => {
      try {
        const r = await api.openProject(path);
        setProject(r.project);
        setScreen("project");
        setRecovery(r.recoveryAvailable ? r.recoveryWrittenMs : null);
      } catch (e) {
        toast("error", errorMessage(e));
      }
    },
    [toast],
  );

  const afterCreate = useCallback(async () => {
    const p = await api.currentProject();
    if (p) {
      setProject(p);
      setScreen("project");
    }
  }, []);

  const closeProject = useCallback(async () => {
    try {
      await api.closeProject();
      setProject(null);
      setScreen("home");
    } catch (e) {
      toast("error", errorMessage(e));
    }
  }, [toast]);

  // Atajos de teclado globales.
  useEffect(() => {
    const onKey = async (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement;
      const editingText = target.tagName === "INPUT" || target.tagName === "TEXTAREA";
      const key = e.key.toLowerCase();
      try {
        if (key === "s" && project) {
          e.preventDefault();
          setProject(await api.save());
          toast("success", t("workspace.saved"));
        } else if (key === "z" && !e.shiftKey && project && !editingText) {
          e.preventDefault();
          if (project.canUndo) setProject(await api.undo());
        } else if ((key === "y" || (key === "z" && e.shiftKey)) && project && !editingText) {
          e.preventDefault();
          if (project.canRedo) setProject(await api.redo());
        } else if (key === "n" && !project) {
          e.preventDefault();
          setScreen("home");
          setCreateRequested(true);
        } else if (key === "o" && !project) {
          e.preventDefault();
          const path = await openDialog({ directory: true, title: t("welcome.open") });
          if (typeof path === "string") openPath(path);
        }
      } catch (err) {
        toast("error", errorMessage(err));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, openPath, toast]);

  return (
    <TransportProvider>
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <AccordoSymbol size={64} />
          <span className="brand-wordmark">ACCORDO</span>
          <span className="brand-slogan">{t("app.slogan")}</span>
        </div>
        <nav className="nav" aria-label={t("nav.label")}>
          <button className="nav-item" aria-current={screen === "home" ? "page" : undefined} onClick={() => setScreen("home")}>
            <Home size={16} /> {t("nav.home")}
          </button>
          {project && (
            <button
              className="nav-item"
              aria-current={screen === "project" ? "page" : undefined}
              onClick={() => setScreen("project")}
            >
              <FolderKanban size={16} /> {t("nav.project")}
            </button>
          )}
          {project && (
            <button
              className="nav-item"
              aria-current={screen === "audio" ? "page" : undefined}
              onClick={() => setScreen("audio")}
            >
              <AudioWaveform size={16} /> {t("nav.audio")}
            </button>
          )}
          {project && (
            <button
              className="nav-item"
              aria-current={screen === "score" ? "page" : undefined}
              onClick={() => setScreen("score")}
            >
              <FileMusic size={16} /> {t("nav.score")}
            </button>
          )}
          {project && (
            <button
              className="nav-item"
              aria-current={screen === "rhythms" ? "page" : undefined}
              onClick={() => setScreen("rhythms")}
            >
              <Drum size={16} /> {t("nav.rhythms")}
            </button>
          )}
          {project && (
            <button
              className="nav-item"
              aria-current={screen === "learn" ? "page" : undefined}
              onClick={() => setScreen("learn")}
            >
              <GraduationCap size={16} /> {t("nav.learn")}
            </button>
          )}
        </nav>
        <div className="sidebar-footer">
          <button className="nav-item" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />} {t(theme === "dark" ? "theme.toggle_light" : "theme.toggle_dark")}
          </button>
          <div style={{ padding: "8px 12px 0" }}>ACCORDO {version && `v${version}`}</div>
        </div>
      </aside>

      <main className="main">
        {screen !== "home" && project ? (
          <Workspace
            project={project}
            setProject={setProject}
            onClose={closeProject}
            view={screen === "project" ? "overview" : screen}
          />
        ) : (
          <Welcome
            onOpenPath={openPath}
            onCreated={afterCreate}
            createRequested={createRequested}
            onCreateHandled={() => setCreateRequested(false)}
          />
        )}
      </main>

      <Modal open={recovery !== null} title={t("recovery.title")} onClose={() => setRecovery(null)}>
        <p>{t("recovery.body", { date: recovery ? formatDate(recovery) : "" })}</p>
        <div className="modal-actions">
          <button
            className="btn"
            onClick={async () => {
              await api.discardRecovery().catch((e) => toast("error", errorMessage(e)));
              setRecovery(null);
            }}
          >
            {t("recovery.discard")}
          </button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              try {
                setProject(await api.applyRecovery());
              } catch (e) {
                toast("error", errorMessage(e));
              }
              setRecovery(null);
            }}
          >
            {t("recovery.apply")}
          </button>
        </div>
      </Modal>
    </div>
    </TransportProvider>
  );
}
