// Contrato IPC con el núcleo Rust: AccordoBackend/desktop/src/lib.rs.
// Los tipos reflejan la serialización serde del backend.
import { invoke } from "@tauri-apps/api/core";

export type Mode = "Major" | "Minor" | "Dorian" | "Phrygian" | "Lydian" | "Mixolydian" | "Locrian";
export type TrackKind = "audio" | "instrument";
export type Role =
  | "Composer"
  | "Lyricist"
  | "Arranger"
  | "Transcriber"
  | "Performer"
  | "Producer"
  | "Editor"
  | "AiModel";
export type RightsLayer =
  | "Composition"
  | "Lyrics"
  | "Arrangement"
  | "Performance"
  | "Recording"
  | "Samples"
  | "Edition"
  | "AiContent";

export type RightsStatus =
  | { kind: "original" }
  | { kind: "public_domain" }
  | { kind: "open_license"; spdx: string }
  | { kind: "protected"; permission: string | null }
  | { kind: "unknown" }
  | { kind: "ai_generated"; model: string; output_license: string | null };

export type RightsSubject = { kind: "project" } | { kind: "asset"; id: string } | { kind: "track"; id: string };

export interface Contributor {
  id: string;
  name: string;
  role: Role;
  declared_by_user: boolean;
  /** Propietario de una obra registrada: no se puede quitar. */
  locked?: boolean;
}

export interface RightsRecord {
  id: string;
  subject: RightsSubject;
  layer: RightsLayer;
  status: RightsStatus;
  attribution: string | null;
  source: string | null;
  notes: string | null;
  /** Derivado de una obra registrada: el propietario no se puede cambiar. */
  locked?: boolean;
}

export interface TrackView {
  id: string;
  name: string;
  kind: TrackKind;
  color: number;
  volumeDb: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  instrumentId: string | null;
  noteCount: number;
  clipCount: number;
  clips: ClipView[];
}

/** Clip de audio; posiciones en muestras a la frecuencia del proyecto. */
export interface ClipView {
  id: string;
  assetId: string;
  startFrame: number;
  sourceOffsetFrame: number;
  lengthFrames: number;
  gainDb: number;
}

/** Picos de forma de onda (−127..127) a la frecuencia original del medio. */
export interface PeaksView {
  sampleRate: number;
  framesPerPeak: number;
  min: number[];
  max: number[];
}

export interface ProjectView {
  id: string;
  path: string;
  title: string;
  description: string;
  createdMs: number;
  modifiedMs: number;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  tempoBpm: number;
  tempoChanges: number;
  meter: [number, number];
  keyFifths: number;
  keyMode: Mode;
  keyTonic: string;
  tracks: TrackView[];
  contributors: Contributor[];
  rights: RightsRecord[];
  missingMedia: string[];
  sampleRate: number;
  /** Obra registrada: propietarios bloqueados. */
  registered?: boolean;
  /** Hay un arreglo (de la persona usuaria o de ACCORDO). */
  hasArrangement?: boolean;
}

export interface OpenResult {
  project: ProjectView;
  recoveryAvailable: boolean;
  recoveryWrittenMs: number | null;
}

export interface RecentProject {
  path: string;
  title: string;
  openedMs: number;
  missing: boolean;
}

export interface VersionInfo {
  id: string;
  parent_id: string | null;
  name: string;
  author: string;
  created_ms: number;
}

export type ExportPurpose = "Private" | "Distribution";
export type ExportDecision =
  | { decision: "allowed" }
  | { decision: "allowed_with_warnings"; reasons: string[] }
  | { decision: "requires_confirmation"; reasons: string[] }
  | { decision: "blocked"; reasons: string[] };

export interface ApiError {
  code: string;
  message: string;
}

export function isApiError(e: unknown): e is ApiError {
  return typeof e === "object" && e !== null && "code" in e && "message" in e;
}

/** Comandos del dominio (ver AccordoBackend/crates/accordo-domain/src/command.rs). */
export type DomainCommand =
  | { type: "set_title"; title: string }
  | { type: "set_description"; description: string }
  | { type: "set_tempo"; at: number; bpm: number }
  | { type: "set_meter"; bar: number; signature: { numerator: number; denominator: number } }
  | { type: "set_key"; change: { at: number; key: { fifths: number; mode: Mode }; confidence: number | null } }
  | { type: "add_contributor"; contributor: Contributor }
  | { type: "remove_contributor"; id: string }
  | { type: "add_rights"; record: RightsRecord }
  | { type: "remove_rights"; id: string }
  | { type: "update_rights"; record: RightsRecord }
  | { type: "set_track_mix"; id: string; mix: { volume_db: number; pan: number; mute: boolean; solo: boolean } }
  | { type: "rename_track"; id: string; name: string }
  | { type: "remove_track"; id: string }
  | { type: "batch"; label: string; commands: DomainCommand[] }
  | { type: "insert_note"; track: string; note: NoteEvent }
  | { type: "remove_note"; track: string; note_id: string }
  | { type: "replace_note"; track: string; note: NoteEvent }
  | { type: "replace_clips"; label: string; track: string; remove: string[]; add: ClipPayload[] };

/** Forma serializada de un clip en los comandos (snake_case como en Rust). */
export interface ClipPayload {
  id: string;
  asset_id: string;
  start_frame: number;
  source_offset_frame: number;
  length_frames: number;
  gain_db: number;
}

export function clipPayload(c: ClipView): ClipPayload {
  return {
    id: c.id,
    asset_id: c.assetId,
    start_frame: c.startFrame,
    source_offset_frame: c.sourceOffsetFrame,
    length_frames: c.lengthFrames,
    gain_db: c.gainDb,
  };
}

export interface Passage {
  start: number;
  end: number;
  startSeconds: number;
  firstBar: number;
  lastBar: number;
  notesPerSecond: number;
}

export interface Difficulty {
  level: number;
  score: number;
  density: number;
  leaps: number;
  register: number;
  span: number;
}

export type Recommendation =
  | { code: "out_of_range"; count: number }
  | { code: "slow_practice"; bpm: number; original_bpm: number }
  | { code: "isolate_passage"; first_bar: number; last_bar: number }
  | { code: "leaps"; largest: number; over_octave: number }
  | { code: "extreme_register"; percent: number }
  | { code: "unvalidated_instrument" };

export interface PracticeReport {
  noteCount: number;
  durationSeconds: number;
  lowest: number | null;
  highest: number | null;
  tessitura: [number, number] | null;
  instrumentRange: [number, number] | null;
  outOfRange: string[];
  averageNps: number;
  hardestPassage: Passage | null;
  largestLeap: number;
  leapsOverOctave: number;
  difficulty: Difficulty | null;
  recommendations: Recommendation[];
}

export interface RecordingView {
  recording: boolean;
  seconds: number;
  peak: number;
  device: string | null;
}

export interface TransportView {
  available: boolean;
  playing: boolean;
  positionSeconds: number;
  lengthSeconds: number;
  device: string | null;
}

export type StepName = "C" | "D" | "E" | "F" | "G" | "A" | "B";

export interface SpelledPitch {
  step: StepName;
  alter: number;
  octave: number;
}

/** Nota del modelo (serialización snake_case de Rust). */
export interface NoteEvent {
  id: string;
  start: number;
  duration: number;
  pitch: SpelledPitch;
  velocity: number;
  voice: number;
  staff: number;
  tie_to_next: boolean;
  status: "manual" | "automatic" | "corrected" | "validated";
  confidence: number | null;
  articulations?: Articulation[];
  dynamic?: Dynamic | null;
  lyric?: string | null;
  slur_to?: string | null;
  /** Sílabas de las estrofas 2, 3…; "" = sin sílaba. */
  more_verses?: string[];
}

export type Articulation = "staccato" | "accent" | "tenuto" | "marcato" | "fermata";
export type Dynamic = "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "sfz";

export interface Interval {
  steps: number;
  semitones: number;
}

export type Family = "keyboards" | "strings" | "woodwinds" | "brass" | "percussion" | "voice" | "andean";

export type ChordQuality = "major" | "minor" | "diminished";

export interface ChordChoice {
  start: number;
  end: number;
  degree: number;
  root: SpelledPitch;
  quality: ChordQuality;
  roman: string;
}

export interface HarmonyView {
  chords: ChordChoice[];
  options: ChordChoice[][];
}

export type BassDegree = "root" | "third" | "fifth" | "octave" | "low_fifth";

export interface RhythmPattern {
  id: string;
  name: string;
  genre: string;
  genre_id?: string | null;
  meter: { numerator: number; denominator: number };
  bars: number;
  bass: { at: number; dur: number; degree: BassDegree; velocity: number }[];
  harmony: { at: number; dur: number; velocity: number }[];
  percussion: { at: number; dur: number; key: number; velocity: number }[];
  source: string | null;
  validated: boolean;
  notes: string;
}

export type VoiceInterval = "third_below" | "sixth_below" | "third_above";

export interface ArrangeResult {
  project: ProjectView;
  report: string[];
}

export interface LayerMatch {
  layer: string;
  score: number;
  matched: string[];
  missing: string[];
  extra: string[];
  inPattern: boolean;
  inAudio: boolean;
}

export interface RhythmCandidate {
  patternId: string;
  name: string;
  genre: string;
  genreId: string | null;
  meter: [number, number];
  validated: boolean;
  score: number;
  pulseBpm: number;
  coverage: number;
  layers: LayerMatch[];
  melodic: { trait: string; ok: boolean; explanation: string }[];
  rhythmScore: number;
  explanation: string[];
}

export interface KeyReport {
  key: { fifths: number; mode: string };
  name: string;
  confidence: "alta" | "media" | "baja";
  alternatives: [string, number][];
  tuningCents: number;
  explanation: string[];
}

export interface MelodyFeatures {
  notes: number;
  diatonicFit: number;
  pentatonicFit: number;
  extraDegrees: number;
  extraPcs: [number, number];
  rangeSemitones: number;
  intervals: [number, number, number, number];
  descendingPhrases: number;
  stepsUp: number;
  stepsDown: number;
  parallelThirds: number;
  ostinato: number;
  notesPerSecond: number;
}

export interface IdentifyResult {
  candidates: RhythmCandidate[];
  summary: string[];
  windows: number;
  source: string;
  key: KeyReport | null;
  melody: MelodyFeatures | null;
  melodySource: string | null;
}

export interface DraftsInstalled {
  added: string[];
  kept: string[];
  without: [string, string][];
}

export type GenreFamily = "andean_mestizo" | "pacific" | "tropical" | "fusion";

export interface GenreView {
  id: string;
  name: string;
  family: GenreFamily;
  meters: [number, number][];
  tempo: [number, number] | null;
  lead: string[];
  base: string[];
  description: string;
  inferred: string | null;
  familyLead: string[];
  familyBase: string[];
  patterns: number;
  validated: number;
}

export interface LearnReport {
  barsAnalyzed: number;
  drums: number;
  harmony: number;
  bass: number;
}

export interface RhythmSection {
  startBar: number;
  endBar: number;
  bass: string | null;
  harmony: string | null;
  percussion: string | null;
}

export interface RhythmRequest {
  melody: string;
  sections: RhythmSection[];
  quantize: "exact" | "sixteenth";
  keepBeatDuration: boolean;
  chordsPerBar: number;
  bassInstrument: string;
  harmonyInstrument: string;
  percussionInstrument: string;
}

export type SeparationMode = "vocals_accompaniment" | "four_stems";

export type AccompanimentStyle = "sustained" | "bass_chord" | "arpeggio";

export interface TranscriptionResult {
  project: ProjectView;
  trackId: string | null;
  noteCount: number;
}

export interface InstrumentView {
  id: string;
  name: string;
  family: Family;
  low: number;
  high: number;
  notes: string;
  staves: number;
  transposing: boolean;
  needsValidation: boolean;
}

export interface ScoreView {
  trackId: string;
  instrumentId: string;
  mei: string;
  measureBounds: number[];
  ppq: number;
  staves: number;
  low: number | null;
  high: number | null;
  transposition: Interval;
  writtenKeyFifths: number;
  notes: NoteEvent[];
}

export interface KeyCandidate {
  key: { fifths: number; mode: Mode };
  correlation: number;
  confidence: number;
}

export interface TempoCandidate {
  bpm: number;
  confidence: number;
}

export interface AnalysisSource {
  trackId: string | null;
  name: string;
  keys: KeyCandidate[];
  tempos: TempoCandidate[];
  seconds: number;
}

export interface AppInfo {
  version: string;
  os: string;
  arch: string;
}

export const api = {
  appInfo: () => invoke<AppInfo>("app_info"),
  createProject: (parentDir: string, title: string) =>
    invoke<ProjectView>("create_project", { parentDir, title }),
  openProject: (path: string) => invoke<OpenResult>("open_project", { path }),
  applyRecovery: () => invoke<ProjectView>("apply_recovery"),
  discardRecovery: () => invoke<void>("discard_recovery"),
  closeProject: () => invoke<void>("close_project"),
  currentProject: () => invoke<ProjectView | null>("current_project"),
  execute: (command: DomainCommand) => invoke<ProjectView>("execute", { command }),
  undo: () => invoke<ProjectView>("undo"),
  redo: () => invoke<ProjectView>("redo"),
  save: () => invoke<ProjectView>("save_project"),
  createVersion: (name: string) => invoke<VersionInfo>("create_version", { name }),
  listVersions: () => invoke<VersionInfo[]>("list_versions"),
  restoreVersion: (id: string) => invoke<ProjectView>("restore_version", { id }),
  exportCheck: (purpose: ExportPurpose) => invoke<ExportDecision>("export_check", { purpose }),
  importAudio: (path: string) => invoke<ProjectView>("import_audio", { path }),
  play: () => invoke<TransportView>("audio_play"),
  pause: () => invoke<TransportView>("audio_pause"),
  stop: () => invoke<TransportView>("audio_stop"),
  seek: (seconds: number) => invoke<TransportView>("audio_seek", { seconds }),
  transport: () => invoke<TransportView>("audio_transport"),
  importMidi: (path: string) => invoke<ProjectView>("import_midi", { path }),
  startRecording: (playAlong: boolean) => invoke<RecordingView>("start_recording", { playAlong }),
  recordingStatus: () => invoke<RecordingView>("recording_status"),
  stopRecording: () => invoke<ProjectView>("stop_recording"),
  cancelRecording: () => invoke<void>("cancel_recording"),
  suggestChords: (trackId: string, perBar: number) => invoke<HarmonyView>("suggest_chords", { trackId, perBar }),
  applyAccompaniment: (
    trackId: string,
    chords: { start: number; end: number; degree: number }[],
    instrumentId: string,
    style: AccompanimentStyle,
  ) => invoke<ProjectView>("apply_accompaniment", { trackId, chords, instrumentId, style }),
  secondVoice: (trackId: string, interval: VoiceInterval, instrumentId: string) =>
    invoke<ArrangeResult>("second_voice", { trackId, interval, instrumentId }),
  autoArrange: (request: { melody: string; pattern: string; secondVoice: VoiceInterval | null }) =>
    invoke<ArrangeResult>("auto_arrange", { request }),
  listGenres: () => invoke<GenreView[]>("list_genres"),
  listPatterns: () => invoke<RhythmPattern[]>("list_patterns"),
  savePattern: (pattern: RhythmPattern) => invoke<void>("save_pattern", { pattern }),
  deletePattern: (id: string) => invoke<void>("delete_pattern", { id }),
  importPattern: (path: string) => invoke<RhythmPattern>("import_pattern", { path }),
  exportPattern: (id: string, path: string) => invoke<void>("export_pattern", { id, path }),
  learnPattern: (trackId: string, clipId: string, name: string, genre: string, patternBars: number, threshold: number) =>
    invoke<{ pattern: RhythmPattern; report: LearnReport }>("learn_pattern", { trackId, clipId, name, genre, patternBars, threshold }),
  installDraftPatterns: () => invoke<DraftsInstalled>("install_draft_patterns"),
  identifyRhythm: (trackId: string, clipId: string) => invoke<IdentifyResult>("identify_rhythm", { trackId, clipId }),
  convertRhythm: (request: RhythmRequest) => invoke<ProjectView>("convert_rhythm", { request }),
  separateClip: (trackId: string, clipId: string, mode: SeparationMode) =>
    invoke<ProjectView>("separate_clip", { trackId, clipId, mode }),
  transcribeClip: (trackId: string, clipId: string, instrumentId: string, ignoreWeak: boolean, instrumentRange: boolean) =>
    invoke<TranscriptionResult>("transcribe_clip", { trackId, clipId, instrumentId, ignoreWeak, instrumentRange }),
  processClip: (trackId: string, clipId: string, mode: "stretch" | "varispeed", tempoRatio: number, semitones: number) =>
    invoke<ProjectView>("process_clip", { trackId, clipId, mode, tempoRatio, semitones }),
  importScore: (path: string) => invoke<ProjectView>("import_score", { path }),
  exportMusicXml: (path: string) => invoke<void>("export_musicxml", { path }),
  exportMidi: (path: string) => invoke<void>("export_midi", { path }),
  exportWav: (path: string) => invoke<number>("export_wav", { path }),
  transposeProject: (steps: number, semitones: number) => invoke<ProjectView>("transpose_project", { steps, semitones }),
  changeInstrument: (trackId: string, instrumentId: string, octaves: number) =>
    invoke<ProjectView>("change_instrument", { trackId, instrumentId, octaves }),
  analyze: () => invoke<AnalysisSource[]>("analyze"),
  instrumentCatalog: () => invoke<InstrumentView[]>("instrument_catalog"),
  addInstrumentTrack: (instrumentId: string) => invoke<ProjectView>("add_instrument_track", { instrumentId }),
  scoreView: (trackId: string) => invoke<ScoreView>("score_view", { trackId }),
  practiceReport: (trackId: string) => invoke<PracticeReport>("practice_report", { trackId }),
  assetPeaks: (assetId: string) => invoke<PeaksView>("asset_peaks", { assetId }),
  recentProjects: () => invoke<RecentProject[]>("recent_projects"),
  forgetRecent: (path: string) => invoke<void>("forget_recent", { path }),
};

export function newId(): string {
  return crypto.randomUUID();
}
