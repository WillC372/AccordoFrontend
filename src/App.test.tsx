// Pruebas de interfaz. El núcleo Rust se SIMULA con mockIPC: aquí se verifica
// el comportamiento de la UI y el contrato de llamadas, no la persistencia
// (que se prueba en Rust en AccordoBackend: crates/accordo-store y desktop/src/session.rs).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { App } from "./App";
import { ToastProvider } from "./components/Toasts";
import type { ProjectView, RecentProject } from "./lib/api";

function baseProject(): ProjectView {
  return {
    id: "p1",
    path: "C:\\Música\\Huayno.accordo",
    title: "Huayno",
    description: "",
    createdMs: 0,
    modifiedMs: 0,
    dirty: false,
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    tempoBpm: 120,
    tempoChanges: 1,
    meter: [4, 4],
    keyFifths: 0,
    keyMode: "Major",
    keyTonic: "Do",
    tracks: [],
    contributors: [],
    rights: [],
    missingMedia: [],
    sampleRate: 48000,
  };
}

interface Call {
  cmd: string;
  args: Record<string, unknown>;
}

function setup(recent: RecentProject[] = []) {
  const calls: Call[] = [];
  let project = baseProject();
  mockIPC((cmd, args) => {
    calls.push({ cmd, args: (args ?? {}) as Record<string, unknown> });
    switch (cmd) {
      case "app_info":
        return { version: "0.1.0", os: "windows", arch: "x86_64" };
      case "current_project":
        return null;
      case "recent_projects":
        return recent;
      case "open_project":
        return { project, recoveryAvailable: false, recoveryWrittenMs: null };
      case "list_versions":
        return [];
      case "audio_transport":
        return { available: false, playing: false, positionSeconds: 0, lengthSeconds: 0, device: null };
      case "export_check":
        return { decision: "blocked", reasons: ["rights.unknown_origin_blocks_distribution"] };
      case "execute": {
        const c = (args as { command: { type: string; bpm?: number } }).command;
        if (c.type === "set_tempo") project = { ...project, tempoBpm: c.bpm!, dirty: true, canUndo: true, undoLabel: "cmd.set_tempo" };
        return project;
      }
      case "undo":
        project = { ...project, tempoBpm: 120, dirty: false, canUndo: false, canRedo: true, undoLabel: null };
        return project;
      case "save_project":
        project = { ...project, dirty: false };
        return project;
      default:
        return null;
    }
  });
  return calls;
}

const renderApp = () =>
  render(
    <ToastProvider>
      <App />
    </ToastProvider>,
  );

afterEach(() => clearMocks());

test("muestra el estado vacío de proyectos recientes", async () => {
  setup();
  renderApp();
  expect(await screen.findByText("Aún no hay proyectos")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Crear proyecto/ })).toBeEnabled();
  expect(screen.getByText("ACCORDO v0.1.0")).toBeInTheDocument();
});

test("un proyecto reciente inexistente aparece marcado y deshabilitado", async () => {
  setup([
    { path: "/a/Uno.accordo", title: "Uno", openedMs: 0, missing: false },
    { path: "/a/Dos.accordo", title: "Dos", openedMs: 0, missing: true },
  ]);
  renderApp();
  const missing = await screen.findByRole("button", { name: /^Dos/ });
  expect(missing).toBeDisabled();
  expect(within(missing).getByText("No encontrado")).toBeInTheDocument();
});

test("abrir, cambiar tempo, deshacer y guardar llaman al núcleo", async () => {
  const user = userEvent.setup();
  const calls = setup([{ path: "/a/Huayno.accordo", title: "Huayno", openedMs: 0, missing: false }]);
  renderApp();
  await user.click(await screen.findByRole("button", { name: /^Huayno/ }));
  expect(await screen.findByRole("heading", { name: "Huayno", level: 1 })).toBeInTheDocument();
  expect(calls.find((c) => c.cmd === "open_project")?.args).toEqual({ path: "/a/Huayno.accordo" });

  const tempo = screen.getByLabelText("Tempo inicial");
  await user.clear(tempo);
  await user.type(tempo, "96{Enter}");
  await waitFor(() => expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument());
  const exec = calls.find((c) => c.cmd === "execute");
  expect(exec?.args).toEqual({ command: { type: "set_tempo", at: 0, bpm: 96 } });

  await user.click(screen.getByRole("button", { name: /Deshacer/ }));
  await waitFor(() => expect(screen.getByLabelText("Tempo inicial")).toHaveValue("120"));
  expect(screen.getByRole("button", { name: "Rehacer" })).toBeEnabled();

  await user.keyboard("{Control>}s{/Control}");
  await waitFor(() => expect(calls.some((c) => c.cmd === "save_project")).toBe(true));
});

test("la evaluación de derechos muestra el bloqueo y su motivo", async () => {
  const user = userEvent.setup();
  setup([{ path: "/a/Huayno.accordo", title: "Huayno", openedMs: 0, missing: false }]);
  renderApp();
  await user.click(await screen.findByRole("button", { name: /^Huayno/ }));
  expect(await screen.findAllByText("Bloqueado hasta clasificar")).toHaveLength(2);
  expect(screen.getAllByText("No se puede distribuir material de procedencia desconocida.").length).toBeGreaterThan(0);
});

test("importar audio llama al núcleo y la barra de transporte se habilita", async () => {
  const user = userEvent.setup();
  const calls: Call[] = [];
  let project = baseProject();
  let playing = false;
  mockIPC((cmd, args) => {
    calls.push({ cmd, args: (args ?? {}) as Record<string, unknown> });
    switch (cmd) {
      case "recent_projects":
        return [{ path: "/a/Huayno.accordo", title: "Huayno", openedMs: 0, missing: false }];
      case "open_project":
        return { project, recoveryAvailable: false, recoveryWrittenMs: null };
      case "plugin:dialog|open":
        return "/home/u/Toma quena.wav";
      case "import_audio":
        project = {
          ...project,
          dirty: true,
          canUndo: true,
          tracks: [
            { id: "t1", name: "Toma quena", kind: "audio", color: 0, volumeDb: 0, pan: 0, mute: false, solo: false, instrumentId: null, noteCount: 0, clipCount: 1, clips: [] },
          ],
        };
        return project;
      case "audio_play":
        playing = true;
        return { available: true, playing, positionSeconds: 0.5, lengthSeconds: 2, device: "Altavoces" };
      case "audio_transport":
        return { available: playing, playing, positionSeconds: playing ? 0.5 : 0, lengthSeconds: 2, device: null };
      case "export_check":
        return { decision: "allowed" };
      case "list_versions":
        return [];
      default:
        return null;
    }
  });
  renderApp();
  await user.click(await screen.findByRole("button", { name: /^Huayno/ }));
  const play = await screen.findByRole("button", { name: "Reproducir (Espacio)" });
  expect(play).toBeDisabled();
  await user.click(screen.getByRole("button", { name: /Importar audio/ }));
  expect(await screen.findByText("Toma quena")).toBeInTheDocument();
  expect(calls.find((c) => c.cmd === "import_audio")?.args).toEqual({ path: "/home/u/Toma quena.wav" });
  expect(play).toBeEnabled();
  await user.click(play);
  expect(await screen.findByRole("button", { name: "Pausa (Espacio)" })).toBeInTheDocument();
  expect(screen.getByLabelText("Posición")).toHaveTextContent("0:00.500");
  await user.click(screen.getByRole("button", { name: "Silenciar: Toma quena" }));
  expect(calls.find((c) => c.cmd === "execute")?.args).toEqual({
    command: { type: "set_track_mix", id: "t1", mix: { volume_db: 0, pan: 0, mute: true, solo: false } },
  });
});

test("exportar WAV pide la ruta y llama al núcleo", async () => {
  const user = userEvent.setup();
  const calls: Call[] = [];
  const project = { ...baseProject(), tracks: [{ id: "t1", name: "Quena", kind: "instrument" as const, color: 0, volumeDb: 0, pan: 0, mute: false, solo: false, instrumentId: "andean.quena", noteCount: 3, clipCount: 0, clips: [] }] };
  mockIPC((cmd, args) => {
    calls.push({ cmd, args: (args ?? {}) as Record<string, unknown> });
    if (cmd === "recent_projects") return [{ path: "/a/Huayno.accordo", title: "Huayno", openedMs: 0, missing: false }];
    if (cmd === "open_project") return { project, recoveryAvailable: false, recoveryWrittenMs: null };
    if (cmd === "plugin:dialog|save") return "/home/u/Huayno.wav";
    if (cmd === "export_wav") return 4.5;
    if (cmd === "export_check") return { decision: "allowed" };
    if (cmd === "list_versions") return [];
    if (cmd === "audio_transport") return { available: false, playing: false, positionSeconds: 0, lengthSeconds: 0, device: null };
    return null;
  });
  renderApp();
  await user.click(await screen.findByRole("button", { name: /^Huayno/ }));
  await user.click(await screen.findByRole("button", { name: "Mezcla en WAV…" }));
  expect(await screen.findByText("Mezcla exportada (4.5 s).")).toBeInTheDocument();
  expect(calls.find((c) => c.cmd === "export_wav")?.args).toEqual({ path: "/home/u/Huayno.wav" });
  expect(screen.getByRole("button", { name: "MIDI…" })).toBeEnabled();
});

test("analizar muestra candidatos con confianza y aplica la tonalidad elegida", async () => {
  const user = userEvent.setup();
  const calls: Call[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args: (args ?? {}) as Record<string, unknown> });
    if (cmd === "recent_projects") return [{ path: "/a/Huayno.accordo", title: "Huayno", openedMs: 0, missing: false }];
    if (cmd === "open_project") return { project: baseProject(), recoveryAvailable: false, recoveryWrittenMs: null };
    if (cmd === "analyze")
      return [
        { trackId: null, name: "", seconds: 0, tempos: [], keys: [
          { key: { fifths: 1, mode: "Minor" }, correlation: 0.8, confidence: 0.62 },
          { key: { fifths: 1, mode: "Major" }, correlation: 0.7, confidence: 0.25 },
        ] },
        { trackId: "a1", name: "Toma", seconds: 30, keys: [], tempos: [{ bpm: 96.2, confidence: 0.7 }] },
      ];
    if (cmd === "execute") return baseProject();
    if (cmd === "transpose_project") return baseProject();
    if (cmd === "export_check") return { decision: "allowed" };
    if (cmd === "list_versions") return [];
    if (cmd === "audio_transport") return { available: false, playing: false, positionSeconds: 0, lengthSeconds: 0, device: null };
    return null;
  });
  renderApp();
  await user.click(await screen.findByRole("button", { name: /^Huayno/ }));
  await user.click(await screen.findByRole("button", { name: "Analizar…" }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText(/Mi menor \(1 sostenido\)/)).toBeInTheDocument();
  expect(within(dialog).getByText("62 %")).toBeInTheDocument();
  expect(within(dialog).getByText("96.2 BPM")).toBeInTheDocument();
  await user.click(within(dialog).getAllByRole("button", { name: "Aplicar" })[0]);
  expect(calls.find((c) => c.cmd === "execute")?.args).toEqual({
    command: { type: "set_key", change: { at: 0, key: { fifths: 1, mode: "Minor" }, confidence: 0.62 } },
  });
  await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
  await user.click(screen.getByRole("button", { name: "Transportar…" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Transportar" }));
  expect(calls.find((c) => c.cmd === "transpose_project")?.args).toEqual({ steps: 1, semitones: 2 });
});
