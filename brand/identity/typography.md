# Tipografía — Boxik

Dos familias con licencia **SIL Open Font License 1.1**: uso comercial libre, se pueden incrustar y servir desde el propio servidor.

| Rol | Familia | Para qué |
|---|---|---|
| **Principal** | **Archivo** (variable: peso y ancho) | Todo: producto, sitio, documentos. En titulares se ensancha |
| **Datos** | **IBM Plex Mono** | Patentes, horarios, códigos, importes en tablas técnicas |

El logotipo está dibujado desde Archivo y convertido a trazados.

## Por qué estas

- **Archivo** nació para titulares de diario y rinde muy bien en interfaces. Su eje de **ancho** permite una sola familia con dos voces: normal (100%) para trabajar y ensanchada (112–125%) para titulares, que da el aire técnico de los tableros y la cartelería automotriz sin caer en tipografías "racing".
- **IBM Plex Mono** es una monoespaciada de ingeniería, sobria y muy legible. Una patente es un código: `AB 123 CD`.
- Ningún competidor relevado usa una sans ensanchada.

## Pesos

| Familia | Pesos | Ancho |
|---|---|---|
| Archivo | 400 · 500 · 600 · 650 | 100% en texto; 112% en titulares y cifras; 125% en piezas de impacto |
| IBM Plex Mono | 500 | — |

## Jerarquía — producto (base 14 px)

| Estilo | Peso / ancho | Tamaño / interlínea | Interletrado |
|---|---|---|---|
| Título de página | 650 / 112% | 24 / 32 | −0,02 |
| Título de sección | 600 / 100% | 18 / 26 | −0,01 |
| Título de tarjeta | 600 / 100% | 15 / 22 | 0 |
| Cuerpo | 400 / 100% | 14 / 20 | 0 |
| Cuerpo fuerte | 500 / 100% | 14 / 20 | 0 |
| Secundario | 400 / 100% | 13 / 18 | 0 |
| Etiqueta | 500 / 100% | 12 / 16 | +0,01 |
| Sobretítulo | 600 / 100% | 11 / 16 | +0,06, mayúsculas |
| Cifra destacada | 650 / 112%, tabular | 30 / 38 | −0,02 |
| Patente / hora | Plex Mono 500 | 13 / 18 | +0,01, mayúsculas |

En el celular el cuerpo sube a 16 / 24.

## Jerarquía — sitio y documentos

| Estilo | Peso / ancho | Tamaño / interlínea | Interletrado |
|---|---|---|---|
| Titular | 650 / 112% | 88 / 92 (móvil 44 / 48) | −0,03 |
| Subtítulo | 650 / 112% | 40 / 46 | −0,02 |
| Encabezado | 600 / 100% | 22 / 30 | −0,01 |
| Bajada | 400 / 100% | 20 / 30 | 0 |
| Cuerpo | 400 / 100% | 17 / 28 | 0 |
| Pie | 400 / 100% | 13 / 20 | 0 |

## Reglas

1. **El acento es de color, no de tipografía.** La palabra clave del titular va en Naranja Señal (solo en tamaños grandes).
2. **Cifras tabulares** en tablas, caja e indicadores.
3. Importes: `$ 482.500`.
4. Alineación a la izquierda. Centrado solo en pantallas vacías y portadas.
5. Mayúsculas solo en sobretítulos y patentes.
6. Nunca itálicas sintéticas ni anchos por debajo de 100%.

## Implementación

```css
@font-face{font-family:"Archivo";src:url(/fonts/Archivo[wdth,wght].woff2) format("woff2");
  font-weight:100 900;font-stretch:62% 125%;font-display:swap}
:root{
  --fuente:"Archivo",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --fuente-mono:"IBM Plex Mono",ui-monospace,Menlo,monospace;
}
body{font-family:var(--fuente);font-size:14px;line-height:20px}
h1,.titular,.cifra{font-stretch:112%;font-weight:650;letter-spacing:-.02em}
.cifra,td.num{font-variant-numeric:tabular-nums}
.patente{font-family:var(--fuente-mono);font-weight:500;text-transform:uppercase}
```

## Respaldo

Sin fuentes cargadas (correo, documentos de oficina): **Arial** y **Courier New**.

## Fuentes y licencias

- Archivo — Omnibus-Type — OFL 1.1 — Google Fonts
- IBM Plex Mono — IBM — OFL 1.1 — github.com/IBM/plex

Confirmar el `OFL.txt` de cada descarga al integrarlas.
