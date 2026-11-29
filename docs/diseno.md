# Sistema de diseño

La fuente única es `packages/design-tokens/tokens.json`. El comando `pnpm tokens` genera `tokens.css` y `tokens.ts`; la integración continua falla si no están al día.

## Principios

- Tema oscuro principal (negro obsidiana, dorado champán, marfil); tema claro profesional disponible en tokens.
- Contraste de texto mínimo 4,5:1 (WCAG 2.2 AA) en ambos temas, comprobado por `contrast.test.mjs`.
- El dorado se reserva para la acción principal, la selección y la marca. Los estados siempre combinan icono + texto + color.
- Densidad profesional: texto base de 13 px, espaciado en múltiplos de 4 px, bordes de 1 px.
- Movimiento breve (120–180 ms) y desactivado si el sistema pide reducir movimiento.

## Tipografía (licencia SIL OFL, incluida en la aplicación)

| Uso | Fuente |
| --- | --- |
| Marca | Cormorant Garamond |
| Interfaz | Inter |
| Datos y rutas | JetBrains Mono |

## Iconos

Lucide (licencia ISC), trazo de 1,5–2 px. Los iconos musicales propios se añadirán con la misma rejilla de 24 px.

## Textos

Todo texto visible está en `apps/desktop/src/i18n/es.json`. Una prueba falla si el código usa una clave inexistente.
