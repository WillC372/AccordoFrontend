# ACCORDO — Frontend

*The Art of Music, Reimagined.*

Interfaz de escritorio de ACCORDO: pantallas, componentes, sistema de diseño y textos en español. Se ejecuta dentro de la aplicación Tauri del repositorio hermano [AccordoBackend](https://github.com/WillC372/AccordoBackend), que aporta el núcleo musical, el audio y la persistencia.

## Contenido

```
AccordoFrontend/
├─ src/
│  ├─ screens/          Bienvenida y espacio de proyecto
│  ├─ components/       Logotipo, transporte, diálogos, avisos
│  ├─ lib/api.ts        Contrato IPC con el backend (tipos y llamadas)
│  ├─ i18n/es.json      Todos los textos visibles
│  └─ styles/           Estilos basados en los tokens
├─ packages/design-tokens/  Colores, tipografía, espaciado (fuente única + pruebas de contraste)
├─ public/              Símbolo de la marca
└─ docs/diseno.md       Sistema de diseño
```

## Desarrollo

Requisitos: Node.js 22 y pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

Con `pnpm dev` la interfaz queda en `http://localhost:5173`. Para verla dentro de la aplicación real, ejecuta en paralelo la aplicación de escritorio desde AccordoBackend (ver su README). Ambos repositorios deben estar clonados uno al lado del otro.

Comprobaciones:

```bash
pnpm lint
```

```bash
pnpm test
```

```bash
pnpm test:tokens
```

Las pruebas de interfaz simulan el backend con `mockIPC`; la lógica real se prueba en AccordoBackend.

## Reglas

- Todo texto visible va en `src/i18n/es.json`; una prueba falla si se usa una clave inexistente.
- Los colores salen de `packages/design-tokens/tokens.json` (`pnpm tokens` regenera CSS y TS) y deben pasar el contraste AA.
- No hay botones sin función: lo que no está implementado no se muestra.

## Licencia

Todos los derechos reservados (decisión del propietario del 30/11/2026). Que el código sea visible no concede permiso para usarlo, copiarlo, modificarlo ni distribuirlo.
