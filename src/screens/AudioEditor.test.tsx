// Editor de audio con el backend SIMULADO (mockIPC): se verifica qué comandos
// envía la interfaz. La edición real de clips se prueba en AccordoBackend.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { AudioEditor, clearPeaksCache, LABEL_WIDTH, ZOOM_LEVELS } from "./AudioEditor";
import { TransportProvider } from "../components/Transport";
import { ToastProvider } from "../components/Toasts";
import type { DomainCommand, ProjectView } from "../lib/api";

const SR = 48000;
const clip = { id: "c1", assetId: "a1", startFrame: SR, sourceOffsetFrame: 0, lengthFrames: 2 * SR, gainDb: 0 };

function project(): ProjectView {
  return {
    id: "p",
    path: "/p.accordo",
    title: "P",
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
    tracks: [
      { id: "t1", name: "Quena", kind: "audio", color: 1, volumeDb: 0, pan: 0, mute: false, solo: false, instrumentId: null, noteCount: 0, clipCount: 1, clips: [clip] },
    ],
    contributors: [],
    rights: [],
    missingMedia: [],
    sampleRate: SR,
  };
}

function setup(positionSeconds = 0) {
  const sent: DomainCommand[] = [];
  const run = vi.fn(async (cmd: DomainCommand) => {
    sent.push(cmd);
  });
  mockIPC((cmd) => {
    if (cmd === "audio_transport") return { available: true, playing: false, positionSeconds, lengthSeconds: 3, device: null };
    if (cmd === "asset_peaks") return { sampleRate: SR, framesPerPeak: 256, min: [-60, -30], max: [60, 30] };
    if (cmd === "audio_seek") return { available: true, playing: false, positionSeconds: 2.5, lengthSeconds: 3, device: null };
    return null;
  });
  render(
    <ToastProvider>
      <TransportProvider>
        <AudioEditor project={project()} run={run} />
      </TransportProvider>
    </ToastProvider>,
  );
  return sent;
}

beforeEach(() => clearPeaksCache());
afterEach(() => clearMocks());

const pps = ZOOM_LEVELS[3];

test("dibuja el clip en su posición y tamaño", async () => {
  setup();
  const el = await screen.findByRole("button", { name: /Clip de Quena, de 0:01.000 a 0:03.000/ });
  expect(el.style.left).toBe(`${pps}px`);
  expect(el.style.width).toBe(`${2 * pps}px`);
});

test("eliminar el clip seleccionado con Supr", async () => {
  const user = userEvent.setup();
  const sent = setup();
  await user.click(await screen.findByRole("button", { name: /Clip de Quena/ }));
  await user.keyboard("{Delete}");
  expect(sent).toEqual([{ type: "replace_clips", label: "cmd.delete_clip", track: "t1", remove: ["c1"], add: [] }]);
});

test("dividir en el cursor crea dos clips contiguos", async () => {
  const user = userEvent.setup();
  const sent = setup(1.5);
  await user.click(await screen.findByRole("button", { name: /Clip de Quena/ }));
  await waitFor(() => expect(screen.getByRole("button", { name: /Dividir/ })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: /Dividir/ }));
  const cmd = sent[0] as Extract<DomainCommand, { type: "replace_clips" }>;
  expect(cmd.label).toBe("cmd.split_clip");
  expect(cmd.remove).toEqual(["c1"]);
  const [left, right] = cmd.add;
  expect(left).toMatchObject({ id: "c1", start_frame: SR, length_frames: SR / 2, source_offset_frame: 0 });
  expect(right).toMatchObject({ start_frame: 1.5 * SR, length_frames: 1.5 * SR, source_offset_frame: SR / 2 });
  expect(right.id).not.toBe("c1");
});

test("dividir está deshabilitado si el cursor no está dentro del clip", async () => {
  const user = userEvent.setup();
  setup(0.2);
  await user.click(await screen.findByRole("button", { name: /Clip de Quena/ }));
  expect(screen.getByRole("button", { name: /Dividir/ })).toBeDisabled();
});

test("arrastrar y flechas mueven el clip", async () => {
  const sent = setup();
  const el = await screen.findByRole("button", { name: /Clip de Quena/ });
  fireEvent.pointerDown(el, { clientX: 100, pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: 100 + pps, pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: 100 + pps, pointerId: 1 });
  expect(sent[0]).toMatchObject({ label: "cmd.move_clip", remove: ["c1"], add: [{ id: "c1", start_frame: 2 * SR }] });
  act(() => {
    fireEvent.keyDown(window, { key: "ArrowLeft", shiftKey: true });
  });
  expect(sent[1]).toMatchObject({ add: [{ start_frame: 0 }] });
});

test("clic en la regla mueve el cursor", async () => {
  const calls: string[] = [];
  setup();
  mockIPC((cmd, args) => {
    calls.push(`${cmd}:${JSON.stringify(args ?? {})}`);
    return { available: true, playing: false, positionSeconds: 2.5, lengthSeconds: 3, device: null };
  });
  const ruler = await screen.findByRole("slider", { name: /Regla de tiempo/ });
  ruler.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.pointerDown(ruler, { clientX: 2.5 * pps });
  await waitFor(() => expect(calls.some((c) => c.startsWith("audio_seek") && c.includes('"seconds":2.5'))).toBe(true));
  expect(LABEL_WIDTH).toBe(200);
});

test("tempo y tono procesa el clip seleccionado", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "audio_transport") return { available: true, playing: false, positionSeconds: 0, lengthSeconds: 3, device: null };
    if (cmd === "asset_peaks") return { sampleRate: SR, framesPerPeak: 256, min: [-60], max: [60] };
    if (cmd === "process_clip") return project();
    return null;
  });
  const setProject = vi.fn();
  render(
    <ToastProvider>
      <TransportProvider>
        <AudioEditor project={project()} run={vi.fn(async () => {})} setProject={setProject} />
      </TransportProvider>
    </ToastProvider>,
  );
  await user.click(await screen.findByRole("button", { name: /Clip de Quena/ }));
  await user.click(screen.getByRole("button", { name: /Tempo y tono/ }));
  const tempo = await screen.findByLabelText("Tempo (%)");
  await user.clear(tempo);
  await user.type(tempo, "125");
  // jsdom pierde el signo al teclear «-» en campos numéricos: se fija el valor.
  fireEvent.change(screen.getByLabelText("Tono (semitonos)"), { target: { value: "-2" } });
  await user.click(screen.getByRole("button", { name: "Aplicar" }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls.find((c) => c.cmd === "process_clip")?.args).toEqual({ trackId: "t1", clipId: "c1", mode: "stretch", tempoRatio: 1.25, semitones: -2 });
});

test("transcribir el clip seleccionado a una pista de partitura", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "audio_transport") return { available: true, playing: false, positionSeconds: 0, lengthSeconds: 3, device: null };
    if (cmd === "asset_peaks") return { sampleRate: SR, framesPerPeak: 256, min: [-60], max: [60] };
    if (cmd === "instrument_catalog")
      return [
        { id: "keys.piano", name: "Piano", family: "keyboards", low: 21, high: 108, notes: "", staves: 2, transposing: false, needsValidation: false },
        { id: "andean.quena", name: "Quena", family: "andean", low: 67, high: 98, notes: "", staves: 1, transposing: false, needsValidation: true },
      ];
    if (cmd === "transcribe_clip") return { project: project(), trackId: "t9", noteCount: 12 };
    return null;
  });
  const setProject = vi.fn();
  render(
    <ToastProvider>
      <TransportProvider>
        <AudioEditor project={project()} run={vi.fn(async () => {})} setProject={setProject} />
      </TransportProvider>
    </ToastProvider>,
  );
  await user.click(await screen.findByRole("button", { name: /Clip de Quena/ }));
  await user.click(screen.getByRole("button", { name: /Transcribir a partitura/ }));
  const select = await screen.findByLabelText("Escribir para");
  await waitFor(() => expect(screen.getByRole("option", { name: "Quena" })).toBeInTheDocument());
  await user.selectOptions(select, "andean.quena");
  await user.click(screen.getByLabelText(/Ignorar notas débiles/));
  await user.click(screen.getByRole("button", { name: "Transcribir" }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls.find((c) => c.cmd === "transcribe_clip")?.args).toEqual({
    trackId: "t1",
    clipId: "c1",
    instrumentId: "andean.quena",
    ignoreWeak: false,
    instrumentRange: true,
  });
  expect(await screen.findByText(/12 notas transcritas/)).toBeInTheDocument();
});

test("separar el clip seleccionado en cuatro fuentes", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "audio_transport") return { available: true, playing: false, positionSeconds: 0, lengthSeconds: 3, device: null };
    if (cmd === "asset_peaks") return { sampleRate: SR, framesPerPeak: 256, min: [-60], max: [60] };
    if (cmd === "separate_clip") return project();
    return null;
  });
  const setProject = vi.fn();
  render(
    <ToastProvider>
      <TransportProvider>
        <AudioEditor project={project()} run={vi.fn(async () => {})} setProject={setProject} />
      </TransportProvider>
    </ToastProvider>,
  );
  await user.click(await screen.findByRole("button", { name: /Clip de Quena/ }));
  await user.click(screen.getByRole("button", { name: /Separar fuentes/ }));
  await user.click(await screen.findByLabelText(/4 pistas/));
  await user.click(screen.getByRole("button", { name: "Separar" }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls.find((c) => c.cmd === "separate_clip")?.args).toEqual({ trackId: "t1", clipId: "c1", mode: "four_stems" });
  expect(await screen.findByText(/separados en cuatro pistas nuevas/)).toBeInTheDocument();
});

test("grabar: empieza, muestra tiempo y nivel, y al detener añade la toma", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  let seconds = 0;
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "audio_transport") return { available: true, playing: false, positionSeconds: 0, lengthSeconds: 3, device: null };
    if (cmd === "asset_peaks") return { sampleRate: SR, framesPerPeak: 256, min: [-60], max: [60] };
    if (cmd === "start_recording") return { recording: true, seconds: 0, peak: 0, device: "Mic" };
    if (cmd === "recording_status") return { recording: true, seconds: (seconds += 1.5), peak: 0.5, device: "Mic" };
    if (cmd === "stop_recording") return project();
    return null;
  });
  const setProject = vi.fn();
  render(
    <ToastProvider>
      <TransportProvider>
        <AudioEditor project={project()} run={vi.fn(async () => {})} setProject={setProject} />
      </TransportProvider>
    </ToastProvider>,
  );
  await user.click(screen.getByLabelText(/Reproducir el proyecto mientras grabo/));
  await user.click(await screen.findByRole("button", { name: /Grabar/ }));
  expect(calls.find((c) => c.cmd === "start_recording")?.args).toEqual({ playAlong: false });
  expect(await screen.findByRole("status", { name: /Grabando: 0:01/ }, { timeout: 2000 })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Detener/ }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(await screen.findByText(/Toma añadida/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Grabar/ })).toBeInTheDocument();
});
