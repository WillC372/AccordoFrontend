// Vista Ritmos con el backend SIMULADO (mockIPC). El motor real se prueba en
// AccordoBackend (crate accordo-style y sesión).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { Rhythms } from "./Rhythms";
import { ToastProvider } from "../components/Toasts";
import type { ProjectView, RhythmPattern } from "../lib/api";

const track = (id: string, name: string, kind: "instrument" | "audio", noteCount: number, clips = 0) => ({
  id,
  name,
  kind,
  color: 1,
  volumeDb: 0,
  pan: 0,
  mute: false,
  solo: false,
  instrumentId: kind === "instrument" ? "andean.quena" : null,
  noteCount,
  clipCount: clips,
  clips: Array.from({ length: clips }, (_, i) => ({ id: `c${i}`, assetId: "a", startFrame: 0, sourceOffsetFrame: 0, lengthFrames: 48000, gainDb: 0 })),
});

function project(): ProjectView {
  return {
    id: "p", path: "/p", title: "P", description: "", createdMs: 0, modifiedMs: 0, dirty: false, canUndo: false, canRedo: false,
    undoLabel: null, tempoBpm: 120, tempoChanges: 1, meter: [6, 8], keyFifths: 0, keyMode: "Major", keyTonic: "Do",
    tracks: [track("t1", "Quena", "instrument", 8), track("t2", "Referencia", "audio", 0, 1)],
    contributors: [], rights: [], missingMedia: [], sampleRate: 48000,
  };
}

const pat = (id: string, genre: string, num: number, den: number): RhythmPattern => ({
  id, name: "Base", genre, meter: { numerator: num, denominator: den }, bars: 1, bass: [], harmony: [], percussion: [],
  source: null, validated: false, notes: "",
});
const BAMBUCO = pat("p-bam", "Bambuco sureño", 6, 8);
const CUMBIA = pat("p-cum", "Cumbia", 2, 4);

function setup(extra: RhythmPattern[] = []) {
  const calls: { cmd: string; args: unknown }[] = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === "list_patterns") return [BAMBUCO, CUMBIA, ...extra];
    if (cmd === "list_genres")
      return [
        {
          id: "albazo", name: "Albazo", family: "andean_mestizo", meters: [[6, 8]], tempo: null, lead: ["andean.requinto"], base: ["strings.guitar"],
          description: "Presenta un compás compuesto de 6/8", inferred: null, familyLead: [], familyBase: [], patterns: 0, validated: 0,
        },
        {
          id: "tribal", name: "Tribal (tribal guarachero / andino)", family: "fusion", meters: [[4, 4]], tempo: [126, 130], lead: [], base: [],
          description: "Pulso electrónico de house", inferred: "Compás 4/4 inferido de «four-on-the-floor»", familyLead: [], familyBase: [], patterns: 2, validated: 1,
        },
      ];
    if (cmd === "instrument_catalog")
      return [
        { id: "strings.electric_bass", name: "Bajo eléctrico", family: "strings", low: 28, high: 67, notes: "", staves: 1, transposing: true, needsValidation: false },
        { id: "traditional.tiple", name: "Tiple colombiano", family: "andean", low: 50, high: 81, notes: "", staves: 1, transposing: true, needsValidation: true },
        { id: "strings.guitar", name: "Guitarra", family: "strings", low: 40, high: 83, notes: "", staves: 1, transposing: true, needsValidation: false },
        { id: "percussion.drums", name: "Batería", family: "percussion", low: 35, high: 81, notes: "", staves: 1, transposing: false, needsValidation: false },
      ];
    if (cmd === "learn_pattern")
      return {
        pattern: { ...pat("p-new", "Bambuco sureño", 6, 8), source: "ref.wav", percussion: [{ at: 0, dur: 240, key: 36, velocity: 100 }] },
        report: { barsAnalyzed: 12, drums: 0.9, harmony: 0.75, bass: 0.8 },
      };
    if (cmd === "convert_rhythm") return project();
    if (cmd === "install_draft_patterns")
      return {
        added: ["Albazo", "Capishca"],
        kept: ["Currulao"],
        without: [["Chicha", "Tu descripción es melódica."]],
      };
    if (cmd === "identify_rhythm")
      return {
        source: "ref.wav",
        windows: 9,
        key: {
          key: { fifths: 1, mode: "Minor" },
          name: "Mi menor",
          confidence: "alta",
          alternatives: [["Sol mayor", 0.6], ["La menor", 0.5]],
          tuningCents: 18,
          explanation: ["Tonalidad: Mi menor (confianza alta).", "La grabación está afinada +18 cents respecto a La = 440 Hz; se compensó antes de calcular."],
        },
        melody: {
          notes: 120, diatonicFit: 0.95, pentatonicFit: 0.93, extraDegrees: 0.02, extraPcs: [9, 2], rangeSemitones: 14,
          intervals: [0.2, 0.4, 0.3, 0.1], descendingPhrases: 0.7, stepsUp: 0.3, stepsDown: 0.5, parallelThirds: 0.25, ostinato: 0.3, notesPerSecond: 3,
        },
        melodySource: "voz",
        summary: ["Se compararon 2 plantilla(s) con 9 tramo(s).", "Lo más parecido: Bambuco sureño («Base») con 82 %."],
        candidates: [
          {
            patternId: "p-bam", name: "Base", genre: "Bambuco sureño", genreId: "bambuco_sureno", meter: [6, 8], validated: false, score: 0.82,
            pulseBpm: 92, coverage: 0.9, layers: [], melodic: [], rhythmScore: 0.82,
            explanation: ["Bambuco sureño · Base (6/8): coincidencia 82 %.", "Bombo: 90 %. Coinciden: pulso 1."],
          },
          {
            patternId: "p-cum", name: "Base", genre: "Cumbia", genreId: null, meter: [2, 4], validated: true, score: 0.4,
            pulseBpm: 140, coverage: 0.6, layers: [], melodic: [], rhythmScore: 0.4,
            explanation: ["Cumbia · Base (2/4): coincidencia 40 %.", "Caja: 20 %. En la plantilla pero no se oye: pulso 2."],
          },
        ],
      };
    if (cmd === "auto_arrange")
      return { project: project(), report: ["Ritmo: Bambuco sureño, con la plantilla «Base» (6/8, 1 compás(es)).", "Sin percusión: la plantilla no tiene golpes de percusión."] };
    return null;
  });
  const setProject = vi.fn();
  render(
    <ToastProvider>
      <Rhythms project={project()} setProject={setProject} />
    </ToastProvider>,
  );
  return { calls, setProject };
}

afterEach(() => clearMocks());

test("lista las plantillas y crea una nueva en la cuadrícula", async () => {
  const user = userEvent.setup();
  const { calls } = setup();
  expect(await screen.findByText("Bambuco sureño")).toBeInTheDocument();
  expect(screen.getAllByText("Sin validar")).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: /Nueva/ }));
  await user.clear(screen.getByLabelText("Ritmo o género"));
  await user.type(screen.getByLabelText("Ritmo o género"), "Prueba");
  // Bajo en el paso 1 (raíz → tercera con dos clics), acorde en el paso 3, bombo en el 1.
  const grid = screen.getByRole("grid");
  await user.click(within(grid).getByRole("button", { name: "Bajo, paso 1" }));
  await user.click(within(grid).getByRole("button", { name: "Bajo, paso 1" }));
  await user.click(within(grid).getByRole("button", { name: "Acorde, paso 3" }));
  await user.click(within(grid).getByRole("button", { name: "Bombo, paso 1" }));
  expect(within(grid).getByRole("button", { name: "Bajo, paso 1" })).toHaveTextContent("3");
  await user.click(screen.getByRole("button", { name: /Guardar plantilla/ }));
  await waitFor(() => expect(calls.some((c) => c.cmd === "save_pattern")).toBe(true));
  const saved = (calls.find((c) => c.cmd === "save_pattern")!.args as { pattern: RhythmPattern }).pattern;
  expect(saved.genre).toBe("Prueba");
  expect(saved.bass).toEqual([{ at: 0, dur: 1920, degree: "third", velocity: 90 }]);
  expect(saved.harmony).toEqual([{ at: 480, dur: 1440, velocity: 75 }]);
  expect(saved.percussion).toEqual([{ at: 0, dur: 240, key: 36, velocity: 100 }]);
});

test("aprender de un clip abre la plantilla con el informe para revisarla", async () => {
  const user = userEvent.setup();
  const { calls } = setup();
  await screen.findByText("Cumbia");
  await user.click(screen.getByRole("button", { name: /Aprender de una canción/ }));
  await user.type(screen.getByLabelText("Ritmo o género", { selector: "input[placeholder]" }), "Bambuco sureño");
  await user.click(screen.getByRole("button", { name: "Aprender" }));
  expect(await screen.findByText(/Aprendida de 12 compases/)).toBeInTheDocument();
  expect(calls.find((c) => c.cmd === "learn_pattern")?.args).toMatchObject({ trackId: "t2", clipId: "c0", genre: "Bambuco sureño", patternBars: 1, threshold: 0.5 });
  expect(screen.getByRole("button", { name: "Bombo, paso 1" })).toHaveAttribute("aria-pressed", "true");
});

test("mezcla de ritmos por secciones y por capas", async () => {
  const user = userEvent.setup();
  const { calls, setProject } = setup();
  await screen.findByText("Cumbia");
  await user.selectOptions(screen.getByLabelText("Sección 1: Bajo"), "p-bam");
  await user.selectOptions(screen.getByLabelText("Sección 1: Acorde"), "p-bam");
  // Capas de compás distinto en la misma sección: se avisa y no se puede aplicar.
  await user.selectOptions(screen.getByLabelText("Sección 1: Percusión"), "p-cum");
  expect(screen.getByRole("alert")).toHaveTextContent(/mismo compás/);
  expect(screen.getByRole("button", { name: "Aplicar ritmos" })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("Sección 1: Percusión"), "p-bam");
  await user.click(screen.getByRole("button", { name: /Añadir sección/ }));
  await user.selectOptions(screen.getByLabelText("Sección 2: Bajo"), "p-cum");
  await user.selectOptions(screen.getByLabelText("Sección 2: Percusión"), "p-cum");
  await waitFor(() => expect(screen.getByRole("option", { name: "Tiple colombiano" })).toBeInTheDocument());
  await user.selectOptions(screen.getByLabelText("Instrumento de los acordes"), "traditional.tiple");
  await user.click(screen.getByRole("button", { name: "Aplicar ritmos" }));
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls.find((c) => c.cmd === "convert_rhythm")?.args).toEqual({
    request: {
      melody: "t1",
      sections: [
        { startBar: 0, endBar: 4, bass: "p-bam", harmony: "p-bam", percussion: "p-bam" },
        { startBar: 4, endBar: 8, bass: "p-cum", harmony: null, percussion: "p-cum" },
      ],
      quantize: "exact",
      keepBeatDuration: true,
      chordsPerBar: 1,
      bassInstrument: "strings.electric_bass",
      harmonyInstrument: "traditional.tiple",
      percussionInstrument: "percussion.drums",
    },
  });
});

test("catálogo de ritmos con las descripciones y aprender desde una ficha", async () => {
  const user = userEvent.setup();
  const { calls } = setup();
  const catalog = await screen.findByRole("region", { name: "Catálogo de ritmos" });
  expect(within(catalog).getByText("Albazo")).toBeInTheDocument();
  expect(within(catalog).getByText("Sin plantillas")).toBeInTheDocument();
  expect(within(catalog).getByText("2 plantilla(s), 1 validada(s)")).toBeInTheDocument();
  expect(within(catalog).getByText(/Inferido: Compás 4\/4/)).toBeInTheDocument();
  expect(within(catalog).getByText(/≈126–130 BPM/)).toBeInTheDocument();
  await user.click(within(catalog).getByText("Albazo"));
  await user.click(within(catalog).getAllByRole("button", { name: /Aprender este ritmo/ })[0]);
  expect(screen.getByLabelText("Ritmo o género", { selector: "input[placeholder]" })).toHaveValue("Albazo");
  await user.click(screen.getByRole("button", { name: "Aprender" }));
  await waitFor(() => expect(calls.find((c) => c.cmd === "learn_pattern")?.args).toMatchObject({ genre: "Albazo" }));
});

test("arreglo automático: envía melodía, plantilla y segunda voz y explica el resultado", async () => {
  const user = userEvent.setup();
  const { calls, setProject } = setup();
  await screen.findByText("Cumbia");
  const panel = screen.getByRole("region", { name: /Arreglo automático/ });
  const run = within(panel).getByRole("button", { name: "Crear arreglo" });
  expect(run).toBeDisabled();
  await user.selectOptions(within(panel).getByLabelText("Plantilla de ritmo"), "p-bam");
  await user.selectOptions(within(panel).getByLabelText("Segunda voz"), "");
  await user.click(run);
  await waitFor(() => expect(setProject).toHaveBeenCalled());
  expect(calls.find((c) => c.cmd === "auto_arrange")?.args).toEqual({ request: { melody: "t1", pattern: "p-bam", secondVoice: null } });
  const dialog = await screen.findByRole("dialog", { name: "Qué se hizo y por qué" });
  expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
  expect(within(dialog).getByText(/Sin percusión/)).toBeInTheDocument();
});

test("identificar ritmo: compara el clip con las plantillas y explica el resultado", async () => {
  const user = userEvent.setup();
  const { calls } = setup();
  await screen.findByText("Cumbia");
  await user.click(screen.getByRole("button", { name: /Identificar ritmo/ }));
  const dialog = screen.getByRole("dialog", { name: "Identificar el ritmo y la tonalidad de una canción" });
  await user.click(within(dialog).getByRole("button", { name: "Identificar" }));
  const list = await within(dialog).findByRole("list", { name: "Plantillas de más a menos parecida" });
  expect(calls.find((c) => c.cmd === "identify_rhythm")?.args).toEqual({ trackId: "t2", clipId: "c0" });
  expect(within(dialog).getByText(/Lo más parecido: Bambuco sureño/)).toBeInTheDocument();
  const items = within(list).getAllByRole("listitem").filter((li) => li.parentElement === list);
  expect(items).toHaveLength(2);
  expect(within(items[0]).getByText("82 %")).toBeInTheDocument();
  expect(within(items[0]).getByText(/Coinciden: pulso 1/)).toBeInTheDocument();
  // El primero va abierto; los demás se abren al pulsar.
  expect(items[0].querySelector("details")).toHaveAttribute("open");
  expect(items[1].querySelector("details")).not.toHaveAttribute("open");
  expect(within(dialog).getByRole("button", { name: "Volver a identificar" })).toBeEnabled();
  // Tonalidad y melodía medida.
  const key = within(dialog).getByRole("region", { name: "Tonalidad" });
  expect(within(key).getByText(/Mi menor/)).toBeInTheDocument();
  expect(within(key).getByText("confianza alta")).toBeInTheDocument();
  expect(within(key).getByText(/\+18 cents/)).toBeInTheDocument();
  expect(within(key).getByText("Otras posibles: Sol mayor, La menor.")).toBeInTheDocument();
  const melody = within(dialog).getByRole("region", { name: "Melodía medida" });
  expect(melody).toHaveTextContent("Tomada de voz (120 notas). Las notas La y Re, que la pentatónica no tiene, ocupan el 2 %");
});

test("añadir plantillas de referencia: dice qué se añadió, qué se conservó y qué no tiene plantilla", async () => {
  const user = userEvent.setup();
  const { calls } = setup();
  await screen.findByText("Cumbia");
  await user.click(screen.getByRole("button", { name: /Añadir plantillas de referencia/ }));
  const dialog = await screen.findByRole("dialog", { name: "Plantillas de referencia (sin validar)" });
  expect(calls.some((c) => c.cmd === "install_draft_patterns")).toBe(true);
  expect(within(dialog).getByText("Añadidos: Albazo, Capishca.")).toBeInTheDocument();
  expect(within(dialog).getByText(/1 ya estaban y no se tocaron/)).toBeInTheDocument();
  expect(within(dialog).getByText(/Chicha: sin plantilla/)).toBeInTheDocument();
  // La biblioteca se vuelve a cargar.
  expect(calls.filter((c) => c.cmd === "list_patterns").length).toBeGreaterThan(1);
});

test("el editor avisa de golpes fuera de la cuadrícula (tresillos)", async () => {
  const user = userEvent.setup();
  const tribal = { ...pat("p-tri", "Tribal", 4, 4), percussion: [{ at: 320, dur: 120, key: 63, velocity: 70 }] };
  setup([tribal]);
  await screen.findByText("Tribal");
  await user.click(screen.getByText("Cumbia"));
  expect(screen.queryByRole("note")).not.toBeInTheDocument();
  await user.click(screen.getByText("Tribal"));
  expect(screen.getByRole("note")).toHaveTextContent(/1 golpe\(s\) fuera de la cuadrícula/);
});
