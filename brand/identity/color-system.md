# Sistema cromático — Boxik

## Criterio

La categoría usa azul cian y verde. Boxik toma dos colores del mundo vehicular: **el asfalto** (base, seriedad, tecnología) y **el naranja de señalización** (conos, pit lane, seguridad: atención y movimiento). Un solo acento, sin degradados.

Proporción orientativa: **60% tiza o asfalto · 30% el otro · 10% naranja**.

## Colores de marca

| Rol | Nombre | HEX | RGB | CMYK* | Función |
|---|---|---|---|---|---|
| **Principal** | Asfalto | `#101418` | 16, 20, 24 | 33 / 17 / 0 / 91 | Logotipo, texto, fondos oscuros, botón principal en claro |
| **Acento de marca** | Naranja Señal | `#FF5A1F` | 255, 90, 31 | 0 / 65 / 88 / 0 | Bloque del isotipo, ícono de app, dato destacado, botón principal en oscuro |
| **Secundario** | Acero | `#3A5263` | 58, 82, 99 | 41 / 17 / 0 / 61 | Enlaces, selección, gráficos, estado Confirmado |
| Apoyo | Naranja Profundo | `#C2410C` | 194, 65, 12 | 0 / 66 / 94 / 24 | Naranja para texto chico sobre claro |
| Apoyo | Naranja Claro | `#FFE6DB` | 255, 230, 219 | 0 / 10 / 14 / 0 | Fondos de realce |

\* CMYK por conversión matemática, sin perfil. **Validar con prueba de imprenta.** El Naranja Señal está fuera de gama en cuatricromía: para piezas impresas clave, pedir tinta directa contra muestra.

## Neutros

| Nombre | HEX | RGB | Función |
|---|---|---|---|
| Asfalto 2 | `#1A2026` | 26, 32, 38 | Superficies sobre fondo oscuro |
| Grafito | `#2A3138` | 42, 49, 56 | Texto secundario |
| Humo | `#5E6871` | 94, 104, 113 | Texto terciario, íconos inactivos |
| Aluminio | `#A9B0B6` | 169, 176, 182 | Deshabilitado; texto secundario sobre oscuro |
| Línea | `#D5DADD` | 213, 218, 221 | Bordes de campos |
| Concreto | `#E4E7E9` | 228, 231, 233 | Bordes de tarjetas, divisores |
| Tiza | `#F5F6F6` | 245, 246, 246 | Fondo general |
| Blanco | `#FFFFFF` | 255, 255, 255 | Tarjetas, tablas, campos |

## Fondos

| Contexto | Fondo | Superficie | Texto |
|---|---|---|---|
| Producto claro | Tiza | Blanco | Asfalto |
| Producto oscuro | Asfalto | Asfalto 2 | Tiza |
| Piezas de marca | Asfalto | — | Tiza + Naranja |
| Piezas de impacto | Naranja Señal | — | Asfalto |

## Estados

Siempre con ícono y palabra; el color nunca es la única señal. **El naranja de marca no es un estado.**

| Estado | Color | Fondo | Contraste |
|---|---|---|---|
| Pendiente | `#8F5B00` | `#FEF3C7` | 5,2 : 1 |
| Confirmado | `#3A5263` | `#E3EAEF` | 6,7 : 1 |
| En proceso | `#1D4ED8` | `#DBEAFE` | 5,5 : 1 |
| Listo | `#15803D` | `#DCFCE7` | 4,6 : 1 |
| Cancelado | `#B91C1C` | `#FEE2E2` | 5,3 : 1 |

## Contraste (WCAG 2.1)

| Combinación | Relación | Uso permitido |
|---|---|---|
| Asfalto sobre Tiza | 17,1 : 1 | Todo |
| Asfalto sobre Naranja Señal | 5,9 : 1 | Todo |
| Naranja Señal sobre Asfalto | 5,9 : 1 | Todo |
| **Blanco sobre Naranja Señal** | **3,1 : 1** | **Solo texto grande (≥ 24 px, o ≥ 19 px en negrita). Nunca en botones** |
| Naranja Señal sobre Tiza/Blanco | 3,0 : 1 | Solo titulares grandes |
| Naranja Profundo sobre Blanco | 5,2 : 1 | Texto chico, enlaces |
| Acero sobre Blanco | 8,2 : 1 | Todo |
| Grafito sobre Tiza | 12,2 : 1 | Todo |
| Humo sobre Tiza | 5,3 : 1 | Todo |
| Aluminio sobre Asfalto | 8,4 : 1 | Todo |

## Reglas

1. **Sobre Naranja Señal, el texto es Asfalto.** Nunca blanco en tamaño chico.
2. **Un solo elemento naranja por pantalla o pieza**, además del isotipo.
3. Botón principal: Asfalto en claro; Naranja con texto Asfalto en oscuro.
4. El botón flotante de "Nuevo turno" en el celular es naranja: es la acción del negocio.
5. Sin degradados ni transparencias de color sobre fotos.

## Gráficos

Serie principal Asfalto (o el color del espacio), comparación Aluminio, valor destacado Naranja Señal. Series adicionales: Acero, `#7A8D9C`, Humo. Sobre oscuro: Tiza, Naranja, `#7A8D9C`, Humo.

## Variables

`/brand/assets/tokens.css` y `tokens.json`.
