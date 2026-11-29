// Vista Aprender con el backend SIMULADO (mockIPC): se verifica cómo se
// presenta el informe. El cálculo real se prueba en AccordoBackend
// (accordo-analysis/src/practice.rs).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { Learn } from "./Learn";
import { TransportProvider } from "../components/Transport";
import type { PracticeReport, ProjectView } from "../lib/api";
import { midiNameEs } from "../lib/pitch";

const track = (id: string, name: string) => ({
  id,
  name,
  kind: "instrument" as const,
  color: 1,
  volumeDb: 0,
  pan: 0,
  mute: false,
  solo: false,
  instrumentId: "andean.quena",
  noteCount: 3,
  clipCount: 0,
  clips: [],
});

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
    tracks: [track("t1", "Quena"), track("t2", "Charango")],
    contributors: [],
    rights: [],
    missingMedia: [],
    sampleRate: 48000,
  };
}

const REPORT: PracticeReport = {
  noteCount: 17,
  durationSeconds: 6,
  lowest: 60,
  highest: 76,
  tessitura: [67, 74],
  instrumentRange: [67, 98],
  outOfRange: ["x"],
  averageNps: 2.8,
  hardestPassage: { start: 7680, end: 11520, startSeconds: 4, firstBar: 3, lastBar: 3, notesPerSecond: 8 },
  largestLeap: 16,
  leapsOverOctave: 1,
  difficulty: { level: 3, score: 0.5, density: 1, leaps: 0.6, register: 0.2, span: 0.5 },
  recommendations: [
    { code: "out_of_range", count: 1 },
    { code: "slow_practice", bpm: 60, original_bpm: 120 },
    { code: "isolate_passage", first_bar: 3, last_bar: 3 },
  ],
};

afterEach(() => clearMocks());

test("nombres de altura MIDI", () => {
  expect(midiNameEs(60)).toBe("Do4");
  expect(midiNameEs(70)).toBe("La♯4");
  expect(midiNameEs(21)).toBe("La0");
});

test("muestra el informe, cambia de parte y reproduce el pasaje", async () => {
  const calls: { cmd: string; args: unknown }[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "practice_report") return REPORT;
    if (cmd === "audio_transport" || cmd === "audio_seek" || cmd === "audio_play")
      return { available: true, playing: cmd === "audio_play", positionSeconds: 4, lengthSeconds: 10, device: null };
    return null;
  });
  const user = userEvent.setup();
  render(
    <TransportProvider>
      <Learn project={project()} />
    </TransportProvider>,
  );
  expect(await screen.findByText("Do4 – Mi5")).toBeInTheDocument();
  expect(screen.getByText("Sol4 – Re5")).toBeInTheDocument();
  expect(screen.getByText("compás 3 · 8,0 ataques/s")).toBeInTheDocument();
  expect(screen.getByText(/Nivel 3 de 5/)).toBeInTheDocument();
  expect(screen.getByText(/Empieza a 60 BPM \(el original es 120 BPM\)/)).toBeInTheDocument();
  expect(screen.getByText(/no ha sido validada por pedagogos/)).toBeInTheDocument();
  expect(calls.find((c) => c.cmd === "practice_report")?.args).toEqual({ trackId: "t1" });

  await user.selectOptions(screen.getByLabelText("Parte"), "t2");
  await waitFor(() => expect(calls.filter((c) => c.cmd === "practice_report").at(-1)?.args).toEqual({ trackId: "t2" }));

  await user.click(await screen.findByRole("button", { name: /Escuchar el pasaje/ }));
  await waitFor(() => expect(calls.some((c) => c.cmd === "audio_play")).toBe(true));
  expect(calls.find((c) => c.cmd === "audio_seek")?.args).toEqual({ seconds: 4 });
});
