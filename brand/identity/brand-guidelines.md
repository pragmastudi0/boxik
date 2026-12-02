# Guía de marca — Boxik

Documento maestro. Resume el sistema y contiene la **identidad digital** para el desarrollo del producto. El detalle de cada tema está en los archivos vecinos.

| Tema | Archivo |
|---|---|
| Dirección creativa | `visual-direction.md` |
| Logotipo | `logo-system.md` |
| Color | `color-system.md` |
| Tipografía | `typography.md` |
| Formas, íconos, foto | `graphic-system.md` |
| Estrategia y voz | `../strategy/` |
| Versión diseñada | `../presentations/brand-book.pdf` |

---

## 1. La marca en una página

- **Nombre:** Boxik. *Box* —el puesto de trabajo del lavadero, el taller y el lubricentro— más el sufijo *-ik*. Nombre inventado.
- **Qué es:** software de gestión para lavaderos y servicios vehiculares.
- **Lema:** Tu lavadero, box por box.
- **Promesa:** Todo lo que pasa en tus boxes, en una pantalla.
- **Personalidad:** precisa, ágil, del rubro, tecnológica, confiable, directa.
- **Concepto visual:** el box — una *b* cuya contraforma es un box, con un bloque naranja adentro.
- **Colores:** Asfalto `#101418` · Naranja Señal `#FF5A1F` · Acero `#3A5263` · Tiza `#F5F6F6`.
- **Tipografías:** Archivo (con eje de ancho) · IBM Plex Mono (patentes y datos).
- **Fabricante:** PRAGMA Studio.

## 2. Diez reglas

1. El logotipo va en minúsculas; el nombre en texto, con mayúscula inicial.
2. La contraforma del isotipo es recta; el bloque, naranja.
3. Un solo elemento naranja por pieza.
4. Sobre naranja, el texto es Asfalto.
5. Sin degradados, brillos ni sombras decorativas.
6. Sin autos, gotas, banderas ni guantes de boxeo.
7. Fondo de marca: Asfalto o Tiza.
8. Titulares en Archivo ensanchada; la palabra clave en naranja.
9. Las patentes, siempre en monoespaciada.
10. Voseo, verbo primero, sin exclamaciones.

---

## 3. Identidad digital

Especificaciones para el producto. Medidas en px sobre base 14. Variables en `/brand/assets/tokens.css`.

### 3.1 Dos capas: Boxik y el workspace

El producto tiene una identidad fija y una capa que cada empresa configura.

| Capa | Quién la define | Qué incluye |
|---|---|---|
| **Sistema (fija)** | Boxik | Tipografías, espaciado, radios, íconos, estructura, colores de estado, neutros, modo oscuro, textos de sistema |
| **Workspace (configurable)** | Cada empresa | Nombre comercial, logo, **un** color de marca, datos de contacto para mensajes de WhatsApp y comprobantes |

**Dónde aparece la marca del workspace**

- Encabezado de la barra lateral: logo o inicial + nombre.
- Pantalla de inicio de la PWA y selector de espacios.
- Todo lo que ve el cliente final: mensajes de WhatsApp, comprobantes, página de reservas si existe.
- Reportes exportados.

**Dónde actúa el color del workspace**

- Elemento de navegación activo, avatar del espacio, barras del gráfico principal y enlaces de piezas hacia el cliente final.
- Se guarda como `--marca-espacio`. Si no se elige, vale Acero.

**Lo que el workspace no puede cambiar**

- Botón principal (Asfalto / Naranja), el naranja de marca, colores de estado, tipografía, íconos, fondos.
- Motivo: los estados y las acciones tienen que significar lo mismo en todos los espacios, y el soporte tiene que poder guiar a cualquier usuario.

**Resguardos**

- Al elegir color, calcular el contraste contra Blanco y contra Asfalto y usar para el texto el que supere 4,5 : 1.
- Rechazar tonos naranjas cercanos a Naranja Señal (para no confundir la marca del espacio con la de Boxik) y sugerir otro.
- Rechazar colores con contraste menor a 3 : 1 contra Tiza (no se verían como elemento activo) y sugerir el tono más cercano válido.
- Logo: SVG o PNG con transparencia, dentro de 32 × 32 (lateral) y 120 × 40 (documentos). Si no hay logo, box de radio 8 con las iniciales sobre `--marca-espacio`.

**Dónde aparece Boxik cuando manda el workspace**

- Login y pantallas previas a elegir espacio: marca Boxik completa.
- Pie de la barra lateral: isotipo.
- Pie de piezas al cliente final: "Hecho con Boxik", 11 px, Humo. Puede ocultarse en el plan superior.

### 3.2 Estructura

| Dispositivo | Ancho | Navegación |
|---|---|---|
| Escritorio | ≥ 1200 | Barra lateral fija de 248 |
| Tablet | 768 – 1199 | Barra lateral colapsada a 64 (solo íconos) |
| Celular | < 768 | Barra inferior de 5 destinos + botón de acción |

Contenido: ancho máximo 1280, margen 32 (16 en celular).

### 3.3 Login

- Dos columnas en escritorio: izquierda, panel Asfalto con logotipo negativo, lema con la palabra clave en naranja y patrón Carriles al 5%; derecha, formulario sobre Tiza.
- En celular, una columna: isotipo arriba, formulario debajo, sin panel.
- Formulario de 360 de ancho: título "Entrá a tu espacio" (24/32, 600), correo, contraseña, botón principal de ancho completo, enlace "Olvidé mi contraseña".
- Sin imagen de fondo, sin carrusel.

### 3.4 Dashboard ("Hoy")

- Encabezado: saludo breve + fecha ("Hoy, lunes 1 de diciembre") + botón **Nuevo turno**.
- Fila de 4 indicadores: Turnos de hoy · En el box · Ingresos del día · Clientes por recuperar.
- Cuerpo en dos columnas (2/3 + 1/3): agenda del día por box a la izquierda; caja del día y clientes inactivos a la derecha.
- Una sola cifra por tarjeta, con su variación en texto ("4 más que el lunes pasado"), no solo una flecha.

### 3.5 Barra lateral

- Fondo Asfalto en ambos modos. Ancho 248, relleno 12.
- Arriba: logo y nombre del workspace, con selector si el usuario tiene más de uno.
- Grupos con sobretítulo (11 px, mayúsculas, Humo claro): OPERACIÓN (Hoy, Agenda, Trabajos) · CLIENTES (Clientes, Vehículos, Fidelización) · NEGOCIO (Caja, Servicios, Equipo, Reportes).
- Ítem: alto 36, radio 6, ícono 20 + texto 14/500, color Aluminio.
- Ítem activo: fondo `rgba(245,246,246,.08)`, texto Tiza, marca de 3 px a la izquierda en `--marca-espacio`.
- Abajo: usuario, ajustes e isotipo de Boxik.

### 3.6 Navegación móvil

- Barra inferior de 64 de alto + área segura, fondo Blanco, borde superior Concreto.
- Cinco destinos: Hoy · Agenda · **＋** · Clientes · Caja. El resto, en "Más" dentro del perfil.
- El **＋** central es un box de 52 (radio 14) en Naranja Señal con ícono Asfalto: nuevo turno. Es la única pieza naranja de la pantalla.
- Activo: ícono y texto en Asfalto; inactivo: Humo. Etiquetas siempre visibles (11/500).
- Área táctil mínima 48 × 48.

### 3.7 Botones

| Tipo | Claro | Oscuro | Uso |
|---|---|---|---|
| Principal | Fondo Asfalto, texto Blanco | Fondo Naranja Señal, texto Asfalto | Una por pantalla |
| Secundario | Fondo Blanco, borde Línea, texto Asfalto | Fondo Asfalto 2, borde 10%, texto Tiza | Acciones alternativas |
| Terciario | Sin fondo, texto Acero | Sin fondo, texto Tiza | Acciones menores |
| Destructivo | Fondo Cancelado, texto Blanco | Igual | Confirmar una eliminación |

Alto 40 (36 compacto, 48 en celular). Relleno horizontal 16. Radio 8. Texto 14/500. Ícono 16 a la izquierda, separación 8.
Estados: *hover* aclara u oscurece 6% · presionado 10% · foco: anillo de 2 px en Naranja Señal con separación de 2 px · deshabilitado: opacidad 45%, sin puntero · cargando: tres boxes que se encienden en secuencia; el botón no cambia de ancho.

### 3.8 Formularios

- Etiqueta arriba (13/500, Grafito). Ayuda debajo (12, Humo).
- Campo: alto 40 (48 en celular), fondo Blanco, borde 1 px Línea, radio 8, texto 14 (16 en celular).
- Foco: borde Asfalto + anillo de 3 px `rgba(255,90,31,.25)`.
- Error: borde Cancelado + mensaje con ícono, 12, debajo. El mensaje dice cómo corregir.
- Campos obligatorios: sin asterisco; se marca "(opcional)" en los que no lo son.
- **Patente:** monoespaciada, mayúsculas automáticas, formato según país.
- **Importe:** alineado a la derecha, cifras tabulares, prefijo "$" fijo.
- **Hora:** selector en pasos de 15 min.
- Una columna. Dos solo para pares obvios (fecha / hora).

### 3.9 Tarjetas

- Fondo Blanco, borde 1 px Concreto, radio 12, relleno 20, sin sombra.
- Encabezado: título 15/600 + acción terciaria a la derecha.
- **Tarjeta de turno:** franja izquierda de 3 px con el color de estado · hora (mono) · patente (mono) · cliente · servicio · responsable (avatar 20) · chip de estado.
- **Tarjeta de indicador:** etiqueta 12/500 Humo · cifra 30/650 ancho 112% tabular · comparación 13 Grafito. Un solo indicador por pantalla puede ir en tarjeta Asfalto con la cifra en naranja.
- En oscuro: fondo Asfalto 2, borde `rgba(245,246,246,.10)`.

### 3.10 Tablas

- Contenedor tipo tarjeta, sin líneas verticales.
- Encabezado: 12/500 Humo, alto 40, fondo Tiza, fijo al desplazar.
- Fila: alto 48 (40 compacto), divisor 1 px Concreto, *hover* Tiza.
- Números y importes a la derecha, tabulares. Patentes en mono. Estados como chips.
- Primera columna: el dato que identifica (cliente o patente), 14/500.
- Acciones por fila: aparecen al pasar; en celular, deslizar o menú "⋯".
- En celular la tabla se convierte en lista de tarjetas: no hay desplazamiento horizontal.
- Paginación abajo a la derecha: "1–25 de 312".

### 3.11 Gráficos

- Tipos: barras (ingresos por día), líneas (evolución), barras horizontales (servicios más vendidos). **Sin tortas ni 3D.**
- Serie principal Asfalto (o `--marca-espacio`), comparación Aluminio, barra o punto destacado en Naranja Señal.
- Barras con radio superior 4, separación 40% del ancho.
- Grilla horizontal 1 px Concreto; sin grilla vertical; ejes sin línea.
- Etiquetas 12 Humo. Importes abreviados en ejes ("$ 480 mil"), completos en el detalle.
- Detalle al pasar: tarjeta Asfalto, texto Tiza, radio 8.
- Todo gráfico tiene un título que dice la conclusión ("Los sábados duplican al resto de la semana") y una tabla equivalente accesible.

### 3.12 Estados

Chips: alto 24, radio 6, relleno 4 × 9, 12/500, con un box de 6 px o ícono de 14.

| Estado | Texto | Fondo | Ícono | Se usa para |
|---|---|---|---|---|
| Pendiente | `#8F5B00` | `#FEF3C7` | reloj | Turno sin confirmar, pago pendiente |
| Confirmado | `#3A5263` | `#E3EAEF` | calendario | Turno confirmado |
| En proceso | `#1D4ED8` | `#DBEAFE` | box | Vehículo en trabajo |
| Listo | `#15803D` | `#DCFCE7` | tilde | Trabajo terminado, cobrado |
| Cancelado | `#B91C1C` | `#FEE2E2` | cruz | Cancelado, ausente |
| Borrador | `#5E6871` | `#E4E7E9` | — | Sin estado |

Flujo de un trabajo: Pendiente → Confirmado → En proceso → Listo. Cancelado desde cualquiera.

### 3.13 Modales

- Ancho 480 (720 para formularios largos), radio 16, fondo Blanco, sombra del sistema, velo Asfalto al 55%.
- Encabezado: título 18/600 + cerrar. Cuerpo: relleno 24. Pie: acciones a la derecha, principal al final.
- En celular: hoja inferior a pantalla casi completa, con agarre; acciones fijas abajo.
- Confirmaciones destructivas: nombran el objeto y la consecuencia ("¿Cancelar el turno de AB 123 CD? El horario queda libre.").
- Se cierran con Escape y tocando el velo, salvo que haya cambios sin guardar.
- Un modal no abre otro modal.

### 3.14 Notificaciones

- **Avisos breves (toasts):** abajo a la izquierda en escritorio, arriba en celular. Fondo Asfalto, texto Tiza, radio 8, ícono de estado, 4 segundos, con "Deshacer" cuando corresponde. Máximo tres apilados.
- **Avisos en pantalla:** franja dentro del contenido con fondo de estado, ícono, texto y una acción. Para lo que no debe perderse (caja sin cerrar, plan por vencer).
- **Centro de notificaciones:** campana en el encabezado; no leídos marcados con un box naranja de 6 px.
- El color nunca es la única señal: siempre ícono + texto.

### 3.15 Pantallas vacías

- Centradas en el contenedor, ancho máximo 360.
- Ilustración del sistema (grilla de boxes vacíos), 96 de alto, en Concreto con un box naranja.
- Título 18/600 que dice qué va a haber ahí. Una línea de ayuda 14 Grafito. Un botón principal.
- Tres variantes: **primer uso** (invita a crear), **sin resultados** (ofrece limpiar filtros), **error** (explica y ofrece reintentar).
- Nunca "No hay datos".

### 3.16 Modo oscuro

Se entrega desde el inicio: el personal trabaja con sol de frente y también de noche.
Fondo Asfalto · superficies Asfalto 2 · bordes `rgba(245,246,246,.10)` · texto Tiza / Aluminio · principal Naranja Señal con texto Asfalto · estados con el mismo tono, fondo al 18% de opacidad.

### 3.17 Accesibilidad

- Contraste AA como mínimo en todo texto (ver `color-system.md`).
- Foco visible siempre.
- Áreas táctiles de 44 × 44 o más; 48 en acciones del personal operativo.
- Todo funciona con teclado en escritorio.
- Texto escalable hasta 200% sin pérdida de contenido.
- Íconos con etiqueta o `aria-label`.

### 3.18 PWA

```json
{
  "name": "Boxik",
  "short_name": "Boxik",
  "theme_color": "#101418",
  "background_color": "#101418",
  "display": "standalone",
  "icons": [
    {"src": "/boxik-app-icon-192.png", "sizes": "192x192", "type": "image/png"},
    {"src": "/boxik-app-icon-512.png", "sizes": "512x512", "type": "image/png"},
    {"src": "/boxik-app-icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}
  ]
}
```

Pantalla de arranque: fondo Asfalto, isotipo negativo (letra Tiza, bloque naranja) de 96 centrado, sin texto.
Si el workspace tiene marca propia, el nombre instalado sigue siendo "Boxik": el ícono no cambia por empresa.

---

## 4. Aplicaciones

Maquetas en `/brand/assets/mockups/` (PNG) con sus fuentes HTML en `mockups/src/`: aplicación web, PWA en celular, login, dashboard, ícono, tarjetas, presentación, sitio, redes y material de ventas.

## 5. Gobierno de la marca

- **Responsable:** PRAGMA Studio.
- **Fuente de verdad:** esta carpeta. Los SVG de `assets/logo/svg` son los originales.
- **Cambios:** toda modificación del logotipo, los colores o las tipografías se versiona y se registra en `README.md`.
- **Revisión:** anual, o cuando se sume un rubro nuevo.
