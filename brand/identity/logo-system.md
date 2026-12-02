# Sistema de logotipo — Boxik

Archivos en `/brand/assets/logo/` (`svg/`, `png/`, `pdf/`). Los SVG son los originales; la palabra está convertida a trazados y no depende de fuentes instaladas.

## Piezas

| Pieza | Uso | Archivo base |
|---|---|---|
| **Logotipo principal** (horizontal) | Uso por defecto | `boxik-logo-horizontal-*` |
| **Logotipo vertical** | Formatos cuadrados o angostos | `boxik-logo-vertical-*` |
| **Logotipo secundario** (solo palabra) | Cuando el isotipo ya está cerca | `boxik-logotipo-*` |
| **Isotipo** (la *b* con box) | Avatar, sello, barra lateral, marca de agua | `boxik-isotipo-*` |
| **Ícono de aplicación** | PWA, pantalla de inicio | `boxik-app-icon*` |
| **Favicon** | Pestaña del navegador | `favicon.svg`, `favicon.ico`, `favicon-16/32/48/180.png` |

## Versiones

| Sufijo | Letra | Bloque | Palabra | Fondo |
|---|---|---|---|---|
| `-color` | Asfalto | Naranja | Asfalto | Claros |
| `-negativo` | Tiza | Naranja | Tiza | Oscuros |
| `-naranja` | Asfalto | Tiza | Asfalto | Naranja Señal |
| `-mono-negro` | Negro | Negro | Negro | Una tinta |
| `-mono-blanco` | Blanco | Blanco | Blanco | Fotos, colores plenos |

`…-con-fondo` incluye el fondo, para vista previa.

## Construcción del isotipo

Grilla de 100 × 100:

- **Asta:** de x = 6 a 30 (ancho 24), desde y = 4.
- **Panza:** rectángulo de x = 6 a 94 y de y = 24 a 96, esquinas de radio 20 (salvo la superior izquierda, que continúa el asta).
- **Contraforma (el box):** rectángulo recto de x = 30 a 70 y de y = 46 a 74. Esquinas vivas: es un espacio, no una forma blanda.
- **Bloque:** rectángulo de 20 × 14 centrado en el box, radio 3, en Naranja Señal.
- Grosores: asta 24, paredes del box 22 a 24. Se ve pareja a cualquier tamaño.

```
Letra (evenodd): M6 4h24v20h44a20 20 0 0 1 20 20v32a20 20 0 0 1-20 20H26A20 20 0 0 1 6 76Z M30 46h40v28H30Z
Bloque:          M43 53h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H43a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3Z
```

## Construcción del logotipo

- Palabra **boxik** en minúsculas, dibujada desde **Archivo** (SIL OFL) con peso 650 y ancho 112%, interletrado −2%, convertida a trazados.
- **Horizontal:** la altura de las ascendentes (*b*, *k*) es el 80% del isotipo; base de la palabra alineada con la base del isotipo; separación = 26% del isotipo.
- **Vertical:** palabra de 40% de alto, a 24% debajo del isotipo, centrada.

## Área de respeto

¼ del alto del isotipo en cada lado. Ya incluida en los archivos.

## Tamaños mínimos

| Pieza | Pantalla | Impresión |
|---|---|---|
| Logotipo horizontal | 80 px de ancho | 20 mm |
| Isotipo con bloque | 24 px | 7 mm |
| Ícono sobre placa (sin bloque) | 16 px | 5 mm |

## Ícono de aplicación y favicon

- **Ícono:** lienzo 1024, placa Naranja Señal con radio 228 y la *b* en Asfalto **sin bloque** (a tamaño de ícono el bloque se empasta). La contraforma queda naranja: el box sigue ahí.
- `boxik-app-icon-maskable`: sin esquinas y con la letra dentro de la zona segura de Android.
- `boxik-app-icon-oscuro`: placa Asfalto, letra Naranja.
- **Favicon:** misma lógica sobre placa naranja. Exportado a 16, 32, 48 y 180 px.

```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/favicon-180.png">
```

## Usos correctos

- Color sobre claros, negativo sobre oscuros, versión naranja sobre Naranja Señal.
- El isotipo solo cuando el nombre ya está presente.
- Firma del fabricante en texto: "Un producto de PRAGMA Studio".

## Usos incorrectos

1. Cambiar colores fuera de las cinco versiones.
2. Pintar el bloque de otro color que no sea Naranja (o Tiza en la versión naranja).
3. Redondear la contraforma o moverla.
4. Usar la letra naranja con bloque naranja.
5. Girar, inclinar o espejar.
6. Deformar o cambiar proporciones.
7. Reescribir la palabra con otra tipografía o en mayúsculas.
8. Agregar sombras, contornos, brillos o degradados.
9. Ubicarlo sobre fondos sin contraste.
10. Sumarle autos, gotas, banderas o guantes de boxeo.

## Pendiente legal

El isotipo es un diseño original. **No se hizo búsqueda figurativa.** Una *b* geométrica es una forma simple: conviene que el agente la revise antes de registrar la marca mixta.
