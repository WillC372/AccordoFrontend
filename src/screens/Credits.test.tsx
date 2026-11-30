// Créditos y derechos de una obra registrada (backend SIMULADO). Las reglas
// se aplican también en el núcleo; aquí se comprueba lo que ve el usuario.
import { render, screen, within } from "@testing-library/react";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { Workspace } from "./Workspace";
import { TransportProvider } from "../components/Transport";
import { ToastProvider } from "../components/Toasts";
import type { ProjectView } from "../lib/api";

function project(hasArrangement: boolean): ProjectView {
  return {
    id: "p", path: "/p", title: "La Guaneña", description: "", createdMs: 0, modifiedMs: 0, dirty: false, canUndo: false, canRedo: false,
    undoLabel: null, tempoBpm: 120, tempoChanges: 1, meter: [6, 8], keyFifths: 0, keyMode: "Major", keyTonic: "Do",
    tracks: [],
    contributors: [
      { id: "c1", name: "Autor Registrado", role: "Composer", declared_by_user: false, locked: true },
      { id: "c2", name: "Intérprete", role: "Performer", declared_by_user: true, locked: false },
    ],
    rights: [
      { id: "r1", subject: { kind: "project" }, layer: "Composition", status: { kind: "protected", permission: null }, attribution: "Autor Registrado", source: null, notes: null, locked: true },
    ],
    missingMedia: [], sampleRate: 48000, registered: true, hasArrangement,
  };
}

function setup(hasArrangement: boolean) {
  mockIPC((cmd) => {
    if (cmd === "export_check") return { decision: "allowed" };
    if (cmd === "audio_transport") return { available: false, playing: false, positionSeconds: 0, lengthSeconds: 0, device: null };
    if (cmd === "list_versions") return [];
    return null;
  });
  render(
    <ToastProvider>
      <TransportProvider>
        <Workspace project={project(hasArrangement)} setProject={vi.fn()} onClose={vi.fn()} />
      </TransportProvider>
    </ToastProvider>,
  );
}

afterEach(() => clearMocks());

test("obra registrada: el propietario no se puede quitar ni se añaden compositores", async () => {
  setup(false);
  const credits = screen.getByRole("region", { name: /Créditos/ });
  expect(within(credits).getByRole("note")).toHaveTextContent(/Obra registrada/);
  expect(within(credits).queryByRole("button", { name: /Quitar: Autor Registrado/ })).not.toBeInTheDocument();
  expect(within(credits).getByRole("button", { name: /Quitar: Intérprete/ })).toBeInTheDocument();
  const options = within(credits).getAllByRole("option") as HTMLOptionElement[];
  const byValue = (v: string) => options.find((o) => o.value === v)!;
  expect(byValue("Composer").disabled).toBe(true);
  expect(byValue("Lyricist").disabled).toBe(true);
  expect(byValue("Arranger").disabled).toBe(true);
  expect(byValue("Arranger").textContent).toMatch(/requiere un arreglo/);
  expect(byValue("Performer").disabled).toBe(false);
  // El registro de derechos bloqueado no tiene botón de quitar.
  const rights = screen.getByRole("region", { name: /Derechos/ });
  expect(within(rights).queryByRole("button", { name: /Quitar: Composición/ })).not.toBeInTheDocument();
});

test("con un arreglo se puede acreditar al arreglista", async () => {
  setup(true);
  const credits = screen.getByRole("region", { name: /Créditos/ });
  const arranger = (within(credits).getAllByRole("option") as HTMLOptionElement[]).find((o) => o.value === "Arranger")!;
  expect(arranger.disabled).toBe(false);
  expect(within(credits).getByRole("note")).toHaveTextContent(/puedes acreditar a quien lo hizo/);
});
