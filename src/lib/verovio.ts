// Carga perezosa de Verovio (LGPL-3.0). Se mantiene como módulo separado y
// reemplazable: el bundler lo emite en su propio archivo.
type Toolkit = {
  setOptions(o: Record<string, unknown>): void;
  loadData(data: string): boolean;
  getPageCount(): number;
  renderToSVG(page: number): string;
};

let toolkit: Promise<Toolkit> | null = null;

function getToolkit(): Promise<Toolkit> {
  if (!toolkit) {
    toolkit = (async () => {
      const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([
        import("verovio/wasm"),
        import("verovio/esm"),
      ]);
      const module = await createVerovioModule();
      return new VerovioToolkit(module) as unknown as Toolkit;
    })();
    toolkit.catch(() => {
      toolkit = null;
    });
  }
  return toolkit;
}

/** Graba MEI a SVG, una cadena por página, ajustado al ancho disponible (px). */
export async function renderMei(mei: string, widthPx: number, scale = 55): Promise<string[]> {
  const tk = await getToolkit();
  tk.setOptions({
    scale,
    pageWidth: Math.max(600, Math.round((widthPx * 100) / scale)),
    pageHeight: 60000,
    adjustPageHeight: true,
    breaks: "auto",
    header: "none",
    footer: "none",
    pageMarginLeft: 40,
    pageMarginRight: 40,
    pageMarginTop: 40,
    svgHtml5: true,
  });
  if (!tk.loadData(mei)) throw new Error("verovio could not load MEI");
  const pages: string[] = [];
  for (let i = 1; i <= tk.getPageCount(); i++) pages.push(tk.renderToSVG(i));
  return pages;
}
