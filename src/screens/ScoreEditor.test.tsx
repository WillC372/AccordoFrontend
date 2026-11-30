// Editor de partituras con backend y Verovio SIMULADOS: se comprueban los
// comandos enviados. El grabado real se valida en AccordoBackend (crate
// accordo-notation) y en la app real.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { ScoreEditor, withVerse } from "./ScoreEditor";
import { ToastProvider } from "../components/Toasts";
import type { DomainCommand, NoteEvent, ProjectView, ScoreView } from "../lib/api";

vi.mock("../lib/verovio", () => ({
  renderMei: async (mei: string) => [`<svg><g class="measure" data-id="m1"><g class="note" data-id="${mei}"><text>nota</text></g></g></svg>`],
}));

const NOTE: NoteEvent = {
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  start: 0,
  duration: 960,
  pitch: { step: "A", alter: 0, octave: 4 },
  velocity: 80,
  voice: 1,
  staff: 0,
  tie_to_next: false,
  status: "automatic",
  confidence: 0.4,
};

function project(kind: "instrument" | "none" = "instrument"): ProjectView {
  return {
    id: "p", path: "/p", title: "P", description: "", createdMs: 0, modifiedMs: 0, dirty: false, canUndo: false, canRedo: false,
    undoLabel: null, tempoBpm: 120, tempoChanges: 1, meter: [4, 4], keyFifths: 0, keyMode: "Major", keyTonic: "Do",
    tracks: kind === "none" ? [] : [{ id: "t1", name: "Clarinete en Si♭", kind: "instrument", color: 0, volumeDb: 0, pan: 0, mute: false, solo: false, instrumentId: "woodwinds.clarinet_bb", noteCount: 1, clipCount: 0, clips: [] }],
    contributors: [], rights: [], missingMedia: [], sampleRate: 48000,
  };
}

function scoreView(notes: NoteEvent[]): ScoreView {
  return {
    trackId: "t1", instrumentId: "woodwinds.clarinet_bb",
    // El mock de Verovio usa el MEI como id de la nota dibujada.
    mei: `n${NOTE.id.replace(/-/g, "")}_0`,
    measureBounds: [0, 3840, 7680, 11520, 15360], ppq: 960, staves: 1, low: 50, high: 94,
    transposition: { steps: -1, semitones: -2 }, writtenKeyFifths: 2, notes,
  };
}

function setup(notes: NoteEvent[] = [NOTE], kind: "instrument" | "none" = "instrument") {
  const sent: DomainCommand[] = [];
  const calls: string[] = [];
  mockIPC((cmd, args) => {
    calls.push(cmd);
    if (cmd === "score_view") return scoreView(notes);
    if (cmd === "instrument_catalog")
      return [
        { id: "andean.quena", name: "Quena", family: "andean", low: 67, high: 98, notes: "Afinada en Sol", staves: 1, transposing: false, needsValidation: true },
        { id: "strings.violin", name: "Violín", family: "strings", low: 55, high: 105, notes: "", staves: 1, transposing: false, needsValidation: false },
      ];
    if (cmd === "suggest_chords") {
      const mk = (start: number, degree: number, step: string, quality: string, roman: string) => ({
        start, end: start + 3840, degree, root: { step, alter: 0, octave: 3 }, quality, roman,
      });
      const options = (start: number) => [
        mk(start, 0, "C", "major", "I"), mk(start, 1, "D", "minor", "ii"), mk(start, 2, "E", "minor", "iii"),
        mk(start, 3, "F", "major", "IV"), mk(start, 4, "G", "major", "V"), mk(start, 5, "A", "minor", "vi"),
        mk(start, 6, "B", "diminished", "vii°"),
      ];
      return { chords: [options(0)[0], options(3840)[4]], options: [options(0), options(3840)] };
    }
    if (cmd === "apply_accompaniment") return project();
    if (cmd === "second_voice") return { project: project(), report: ["Segunda voz en terceras por debajo tocada por Violín: 1 nota(s) en paralelo."] };
    if (cmd === "add_instrument_track") return { ...project(), tracks: [...project().tracks, { ...project().tracks[0], id: "t2", name: "Quena", instrumentId: (args as { instrumentId: string }).instrumentId }] };
    return null;
  });
  const run = vi.fn(async (c: DomainCommand) => {
    sent.push(c);
  });
  const setProject = vi.fn();
  render(
    <ToastProvider>
      <ScoreEditor project={project(kind)} run={run} setProject={setProject} />
    </ToastProvider>,
  );
  return { sent, calls, setProject };
}

afterEach(() => clearMocks());

test("escribir una letra inserta la nota escrita convertida a concierto", async () => {
  const user = userEvent.setup();
  const { sent } = setup([]);
  await screen.findByText("nota");
  // Clarinete en Si♭, Re mayor escrito: «F» es Fa♯ escrito → Mi de concierto.
  await user.keyboard("f");
  const cmd = sent[0] as Extract<DomainCommand, { type: "insert_note" }>;
  expect(cmd.type).toBe("insert_note");
  expect(cmd.note.pitch).toEqual({ step: "E", alter: 0, octave: 5 });
  expect(cmd.note).toMatchObject({ start: 0, duration: 960, staff: 0, status: "manual" });
  // Corchea con puntillo y siguiente nota a continuación.
  await user.keyboard("3.");
  await user.keyboard("g");
  const second = sent[1] as Extract<DomainCommand, { type: "insert_note" }>;
  expect(second.note).toMatchObject({ start: 960, duration: 720 });
  expect(screen.getByText(/Compás 1, pulso 2/)).toBeInTheDocument();
});

test("seleccionar una nota y cambiarla marca las automáticas como corregidas", async () => {
  const user = userEvent.setup();
  const { sent } = setup();
  await user.click(await screen.findByText("nota"));
  // Escrita: La4 + segunda mayor = Si4; suena La4.
  expect(screen.getByText(/Si4 \(suena La4\)/)).toBeInTheDocument();
  await user.keyboard("{ArrowUp}");
  const cmd = sent[0] as Extract<DomainCommand, { type: "replace_note" }>;
  expect(cmd.type).toBe("replace_note");
  // Si4 escrito → Do♯5 escrito (Re mayor) → suena Si4.
  expect(cmd.note.pitch).toEqual({ step: "B", alter: 0, octave: 4 });
  expect(cmd.note.status).toBe("corrected");
  await user.keyboard("{Control>}{ArrowDown}{/Control}");
  expect((sent[1] as Extract<DomainCommand, { type: "replace_note" }>).note.pitch).toEqual({ step: "A", alter: 0, octave: 3 });
  await user.keyboard("{Delete}");
  expect(sent[2]).toEqual({ type: "remove_note", track: "t1", note_id: NOTE.id });
});

test("añadir instrumento desde el catálogo agrupado", async () => {
  const user = userEvent.setup();
  const { calls, setProject } = setup([], "none");
  expect(screen.getByText("No hay pistas de instrumento")).toBeInTheDocument();
  await user.click(screen.getAllByRole("button", { name: /Añadir instrumento/ })[0]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Andinos y tradicionales")).toBeInTheDocument();
  expect(within(dialog).getByText("Registro por validar")).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: /Quena/ }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls).toContain("add_instrument_track");
});

test("escribir sobre una nota la reemplaza y Mayús+letra forma un acorde", async () => {
  const user = userEvent.setup();
  const { sent } = setup([{ ...NOTE, start: 0, duration: 1920 }]);
  await screen.findByText("nota");
  // Cursor en 0: la nueva negra sustituye a la blanca existente (una sola acción).
  await user.keyboard("c");
  const batch = sent[0] as Extract<DomainCommand, { type: "batch" }>;
  expect(batch.type).toBe("batch");
  expect(batch.commands[0]).toEqual({ type: "remove_note", track: "t1", note_id: NOTE.id });
  expect(batch.commands[1].type).toBe("insert_note");

  // Seleccionar la nota existente y añadir una tercera por encima como acorde.
  await user.click(screen.getByText("nota"));
  await user.keyboard("{Shift>}D{/Shift}");
  const chord = sent[1] as Extract<DomainCommand, { type: "insert_note" }>;
  expect(chord.type).toBe("insert_note");
  expect(chord.note).toMatchObject({ start: 0, duration: 1920 });
  // Escrito: Si4 seleccionado → Re5 por encima → suena Do5.
  expect(chord.note.pitch).toEqual({ step: "C", alter: 0, octave: 5 });
});

test("cambiar de instrumento recomienda la octava con menos notas fuera de registro", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  // Notas graves (La3) que la quena (Sol4–Re7) solo cubre una octava arriba.
  const low: NoteEvent = { ...NOTE, pitch: { step: "A", alter: 0, octave: 3 } };
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "score_view") return scoreView([low]);
    if (cmd === "instrument_catalog")
      return [{ id: "andean.quena", name: "Quena", family: "andean", low: 67, high: 98, notes: "Afinada en Sol", staves: 1, transposing: false, needsValidation: true }];
    if (cmd === "change_instrument") return project();
    return null;
  });
  render(
    <ToastProvider>
      <ScoreEditor project={project()} run={vi.fn(async () => {})} setProject={vi.fn()} />
    </ToastProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "Cambiar instrumento…" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /Quena/ }));
  const option = await screen.findByText(/1 octava\(s\) arriba: 0 notas fuera del registro/);
  expect(within(option.parentElement!).getByText("recomendado")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Cambiar" }));
  await waitFor(() => expect(calls.find((c) => c.cmd === "change_instrument")?.args).toEqual({ trackId: "t1", instrumentId: "andean.quena", octaves: 1 }));
});

test("marcas: articulación, dinámica y letra sobre la nota seleccionada", async () => {
  const user = userEvent.setup();
  const second: NoteEvent = { ...NOTE, id: "1f8fad5b-d9cb-469f-a165-70867728950e", start: 960 };
  const { sent } = setup([NOTE, second]);
  await user.click(await screen.findByText("nota"));
  await user.click(screen.getByRole("button", { name: "Staccato" }));
  expect(sent[0]).toMatchObject({ type: "replace_note", note: { id: NOTE.id, articulations: ["staccato"] } });
  await user.selectOptions(screen.getByLabelText("Dinámica"), "mf");
  expect(sent[1]).toMatchObject({ type: "replace_note", note: { dynamic: "mf" } });
  // Con el foco en el selector el atajo no actúa; se suelta el foco como haría el usuario.
  (document.activeElement as HTMLElement).blur();
  await user.keyboard("l");
  const input = await screen.findByLabelText("Sílaba de la nota seleccionada");
  await user.type(input, "Huay{Enter}");
  expect(sent[2]).toMatchObject({ type: "replace_note", note: { id: NOTE.id, lyric: "Huay" } });
  // Enter pasó a la nota siguiente: la siguiente sílaba va a esa nota.
  await user.type(screen.getByLabelText("Sílaba de la nota seleccionada"), "no{Enter}");
  expect(sent[3]).toMatchObject({ type: "replace_note", note: { id: second.id, lyric: "no" } });
});

test("ligadura de expresión: botón o S y clic en la nota final; Esc cancela", async () => {
  const user = userEvent.setup();
  const second: NoteEvent = { ...NOTE, id: "1f8fad5b-d9cb-469f-a165-70867728950e", start: 960 };
  const { sent } = setup([NOTE, second]);
  await user.click(await screen.findByText("nota"));
  await user.click(screen.getByRole("button", { name: /Ligadura de expresión/ }));
  expect(screen.getByText(/nota donde termina/)).toBeInTheDocument();
  // Esc cancela; se vuelve a activar con la tecla S.
  await user.keyboard("{Escape}");
  expect(screen.queryByText(/nota donde termina/)).not.toBeInTheDocument();
  await user.click(screen.getByText("nota"));
  await user.keyboard("s");
  // El mock dibuja una sola nota: se simula el clic final eligiendo la segunda por su id.
  const el = document.querySelector(".note") as HTMLElement;
  el.setAttribute("data-id", `n${second.id.replace(/-/g, "")}_0`);
  await user.click(screen.getByText("nota"));
  expect(sent.at(-1)).toMatchObject({ type: "replace_note", note: { id: NOTE.id, slur_to: second.id } });
});

test("una ligadura hacia una nota anterior se rechaza", async () => {
  const user = userEvent.setup();
  const first: NoteEvent = { ...NOTE, id: "1f8fad5b-d9cb-469f-a165-70867728950e", start: 0 };
  const later: NoteEvent = { ...NOTE, start: 960 };
  const { sent } = setup([first, later]);
  await user.click(await screen.findByText("nota"));
  await user.keyboard("s");
  const el = document.querySelector(".note") as HTMLElement;
  el.setAttribute("data-id", `n${first.id.replace(/-/g, "")}_0`);
  await user.click(screen.getByText("nota"));
  expect(sent.some((c) => c.type === "replace_note")).toBe(false);
  expect(await screen.findByText(/debe terminar en una nota posterior/)).toBeInTheDocument();
});

test("quitar una ligadura de expresión existente", async () => {
  const user = userEvent.setup();
  const second: NoteEvent = { ...NOTE, id: "1f8fad5b-d9cb-469f-a165-70867728950e", start: 960 };
  const { sent } = setup([{ ...NOTE, slur_to: second.id }, second]);
  await user.click(await screen.findByText("nota"));
  await user.click(screen.getByRole("button", { name: /Quitar ligadura/ }));
  expect(sent.at(-1)).toMatchObject({ type: "replace_note", note: { id: NOTE.id, slur_to: null } });
});

test("armonizar: muestra los acordes sugeridos, permite cambiarlos y crea el acompañamiento", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  setup();
  // Se envuelve el mock para registrar los argumentos.
  const base = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
  const original = base.invoke;
  base.invoke = (c, a) => {
    calls.push({ cmd: c, args: a });
    return original(c, a);
  };
  await screen.findByText("nota");
  await user.click(screen.getByRole("button", { name: "Armonizar…" }));
  const list = await screen.findByRole("list", { name: "Acordes sugeridos" });
  const selects = within(list).getAllByRole("combobox");
  expect(selects).toHaveLength(2);
  expect((selects[0] as HTMLSelectElement).selectedOptions[0].textContent).toBe("Do (I)");
  expect((selects[1] as HTMLSelectElement).selectedOptions[0].textContent).toBe("Sol (V)");
  expect(within(list).getAllByRole("option", { name: "Si° (vii°)" })).toHaveLength(2);
  await user.selectOptions(selects[1], "1");
  await user.selectOptions(screen.getByLabelText("Acompañamiento"), "arpeggio");
  await waitFor(() => expect(screen.getByRole("option", { name: "Quena" })).toBeInTheDocument());
  await user.selectOptions(screen.getByLabelText("Instrumento"), "andean.quena");
  await user.click(screen.getByRole("button", { name: "Crear acompañamiento" }));
  await waitFor(() => expect(calls.some((c) => c.cmd === "apply_accompaniment")).toBe(true));
  expect(calls.find((c) => c.cmd === "apply_accompaniment")?.args).toMatchObject({
    trackId: "t1",
    chords: [
      { start: 0, end: 3840, degree: 0 },
      { start: 3840, end: 7680, degree: 1 },
    ],
    instrumentId: "andean.quena",
    style: "arpeggio",
  });
  expect(await screen.findByText(/Acompañamiento creado/)).toBeInTheDocument();
});

test("tresillo: T escribe corcheas de 320 tics seguidas; el puntillo lo desactiva", async () => {
  const user = userEvent.setup();
  const { sent } = setup([]);
  await screen.findByText("nota");
  await user.keyboard("3t");
  expect(screen.getByRole("button", { name: "Tresillo" })).toHaveAttribute("aria-pressed", "true");
  await user.keyboard("c");
  await user.keyboard("d");
  await user.keyboard("e");
  const starts = sent.map((c) => (c as Extract<DomainCommand, { type: "insert_note" }>).note);
  expect(starts.map((n) => [n.start, n.duration])).toEqual([
    [0, 320],
    [320, 320],
    [640, 320],
  ]);
  await user.keyboard(".");
  expect(screen.getByRole("button", { name: "Tresillo" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Puntillo" })).toHaveAttribute("aria-pressed", "true");
});

test("letra: segunda estrofa sin tocar la primera", async () => {
  const user = userEvent.setup();
  const second: NoteEvent = { ...NOTE, id: "1f8fad5b-d9cb-469f-a165-70867728950e", start: 960 };
  const { sent } = setup([{ ...NOTE, lyric: "Can-" }, second]);
  await user.click(await screen.findByText("nota"));
  await user.keyboard("l");
  await user.selectOptions(await screen.findByLabelText("Estrofa"), "2");
  const input = screen.getByLabelText("Sílaba de la nota seleccionada");
  expect(input).toHaveValue("");
  await user.type(input, "Mi{Enter}");
  expect(sent.at(-1)).toMatchObject({ type: "replace_note", note: { id: NOTE.id, lyric: "Can-", more_verses: ["Mi"] } });
  // La estrofa elegida se mantiene al pasar a la siguiente nota.
  await user.type(screen.getByLabelText("Sílaba de la nota seleccionada"), "tie-{Enter}");
  expect(sent.at(-1)).toMatchObject({ type: "replace_note", note: { id: second.id, more_verses: ["tie-"] } });
});

test("withVerse rellena y recorta estrofas vacías", () => {
  expect(withVerse(NOTE, 3, "Sol")).toEqual({ more_verses: ["", "Sol"] });
  expect(withVerse({ ...NOTE, more_verses: ["", "Sol"] }, 3, " ")).toEqual({ more_verses: [] });
  expect(withVerse(NOTE, 1, " ")).toEqual({ lyric: null });
});

test("segunda voz: envía intervalo e instrumento y muestra la explicación", async () => {
  const user = userEvent.setup();
  const calls: { cmd: string; args: unknown }[] = [];
  const { setProject } = setup();
  const base = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
  const original = base.invoke;
  base.invoke = (c, a) => {
    calls.push({ cmd: c, args: a });
    return original(c, a);
  };
  await screen.findByText("nota");
  await user.click(screen.getByRole("button", { name: "Segunda voz…" }));
  // El clarinete de la pista no está en el catálogo simulado: se elige el primero que sí está.
  const instrument = await screen.findByLabelText("Instrumento");
  await waitFor(() => expect(instrument).toHaveValue("andean.quena"));
  await user.selectOptions(screen.getByLabelText("Intervalo"), "sixth_below");
  await user.selectOptions(instrument, "strings.violin");
  await user.click(screen.getByRole("button", { name: "Crear segunda voz" }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls.find((c) => c.cmd === "second_voice")?.args).toEqual({ trackId: "t1", interval: "sixth_below", instrumentId: "strings.violin" });
  const dialog = await screen.findByRole("dialog", { name: "Qué se hizo y por qué" });
  expect(within(dialog).getByText(/tocada por Violín/)).toBeInTheDocument();
});
