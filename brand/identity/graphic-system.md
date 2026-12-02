# Sistema gráfico — Boxik

Todo sale del box: un espacio cuadrado, recto por dentro, redondeado por fuera.

## Formas

| Forma | Origen | Uso |
|---|---|---|
| **Box** | Cuadrado con esquinas al 20% del lado | Avatares, celdas, indicadores, viñetas |
| **Box ocupado** | Box con bloque naranja | Marcador de "en curso", destaque |
| **Carril** | Fila de bloques horizontales sobre una línea | Agenda, progreso, divisores, fondos |
| **Fila de boxes** | 4 boxes, el último naranja | Recurso de firma en piezas de marca |

### Radios

| Elemento | Radio |
|---|---|
| Chips, avatares | 6 px |
| Botones y campos | 8 px |
| Tarjetas, tablas | 12 px |
| Modales, hojas | 16 px |
| Ícono de aplicación | 22% del lado |

Nada es completamente redondo: los avatares y chips también son boxes.

## Líneas

- Bordes de 1 px: Concreto en claro, `rgba(245,246,246,.10)` en oscuro.
- Sin líneas punteadas, salvo horarios libres en la agenda.
- La línea "ahora" de la agenda es naranja, de 2 px, con un box de 10 px arriba.

## Profundidad

Plano. Una sola sombra para lo que flota:

```css
--sombra: 0 1px 2px rgba(16,20,24,.06), 0 8px 24px rgba(16,20,24,.12);
```

## Espaciado

Escala de 4 px: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96.

## Patrones

1. **Grilla de boxes** (`assets/social/patron-boxes.svg`): retícula de boxes, uno naranja. Portadas, fondos de redes, separadores.
2. **Carriles** (`assets/social/patron-carriles.svg`): filas de bloques sobre líneas; un día de agenda hecho textura. Login, encabezados, banners.

Opacidad máxima: 6% en claro, 8% en oscuro (salvo piezas donde el patrón es protagonista). Nunca detrás de texto de lectura.

## Iconografía

Conjunto propio en `/brand/assets/icons/` (SVG + `boxik-icons-sprite.svg` + PNG).

| Regla | Valor |
|---|---|
| Grilla | 24 × 24, área útil 20 × 20 |
| Trazo | 2 px, extremos y uniones redondeados |
| Relleno | Ninguno; `stroke="currentColor"` |
| Esquinas | Radio 2 |
| Tamaños | 16, 20, 24 px |

Íconos: agenda, turno, vehiculo, cliente, equipo, trabajos, servicios, caja, ingreso, egreso, fidelizacion, mensaje, reportes, empresa, ajustes, buscar, mas, listo, alerta, box.

Para ampliar: **Lucide** (ISC), con trazo 2.

El ícono de vehículo es de navegación; no se usa en piezas de marca.

## Ilustración

- Solo boxes, carriles y bloques.
- Colores: Asfalto, Tiza, Acero y un punto naranja.
- Explica el producto (un día de agenda, el estado de los boxes). No decora.

## Fotografía

| Sí | No |
|---|---|
| Boxes reales, luz de taller, piso de cemento | Stock genérico |
| Manos trabajando, herramientas en su lugar | Gente sonriendo a cámara |
| Señalización, líneas de piso, conos | Espuma en primer plano |
| Personas usando el celular en el box | Autos de lujo ajenos al cliente |

Tratamiento: contraste medio, temperatura neutra o fría, sin filtros. Recorte en box (radio 12–16). Texto sobre foto con velo Asfalto al 60% o más.

## Composición

1. Retícula de 12 columnas (escritorio) y 4 (móvil).
2. Logo arriba a la izquierda; fila de boxes arriba a la derecha o abajo a la derecha.
3. Un titular, una bajada, una acción.
4. El naranja va al final del recorrido: la palabra clave, el dato o la acción.

## Movimiento

- 120 ms (estado), 180 ms (entradas), 260 ms (hojas y modales).
- Curva `cubic-bezier(.2,.8,.2,1)`.
- Carga: los boxes de la fila se encienden en secuencia.
- Respetar `prefers-reduced-motion`. Sin rebotes ni giros.
