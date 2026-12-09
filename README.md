# La Once

Juegos diarios chilenos en **[laonce.cl](https://laonce.cl)**. Sitio 100 % estático (Vite + TypeScript), sin backend ni login; el progreso vive en `localStorage`.

| Juego | Ruta | Estado |
|---|---|---|
| **Microdle**: adivina la micro por su trazado | `/micro/` | Publicado |
| **¿Qué sale más caro?**: higher/lower con precios reales de Chile | `/caro/` | Publicado |
| **Cachai**: la palabra chilena del día, en 6 intentos | `/cachai/` | Publicado |
| **Andén**: adivina la estación de Metro por una foto que se va alejando | `/anden/` | Publicado |
| **Rumbo al Paine**: 7 preguntas abiertas; mientras más rara la respuesta, más al sur llega la micro (de Santiago a Torres del Paine) | `/paine/` | Publicado |

`microdle.cl` redirige a `laonce.cl/micro/` (ver `vercel.json`).

> Proyecto independiente, sin afiliación con DTPM ni Red Movilidad. Datos: GTFS DTPM, mapas © OpenStreetMap / CARTO.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173  (home) · /micro/
npm test           # tests (schedule, migración, seed diario, storage, contraste, Caro)
npm run build      # prebuild: check-schedules · build · postbuild: check-dist
npm run preview
```

### Configuración central

`src/shared/config.ts` es el **único** lugar con el nombre, el dominio y la descripción del hub, más los datos de cada juego (ruta, acento, fecha del #1). Los HTML usan `%SITE_NAME%`, `%SITE_DOMAIN%`, `%SITE_DESCRIPTION%` y `%SITE_URL%`, que reemplaza el plugin de `vite.config.ts`. `postbuild` falla si queda alguno sin reemplazar.

### API key del mapa (CARTO)

CARTO Basemaps exige una key gratuita (<https://carto.com/basemaps/apikey>). Defínela como `VITE_CARTO_KEY` en `.env.local` y en Vercel, con tipo **Config** (las variables `VITE_*` quedan en el JS público). Si activas la restricción de sitios en CARTO, agrega `laonce.cl` y `localhost`.

## Estructura

```
index.html            home del hub
micro/index.html      Microdle
src/shared/           config, time (calendario de Santiago), rng, store (localStorage),
                      stats, activity (racha global), theme, share, schedule, ui/
src/hub/              home
src/micro/            Microdle (game/, ui/, state.ts)
scripts/              build-data (GTFS), schedule, check-schedules, check-dist, build-assets
public/micro/         routes.json, schedule.json, og.png
tests/                node:test vía tsx
AUDIT.md              auditoría de lanzamiento y seguimiento
design/propuesta.html propuesta de sistema de diseño (pendiente de aprobación)
```

## Schedule diario append-only (todos los juegos)

El puzzle de cada día está en un archivo **generado y commiteado** (`public/<juego>/schedule.json`). El cliente solo lo lee.

- Al regenerarlo (`npm run schedule`), los días pasados, hoy y mañana se **copian sin cambios**. Solo se recalculan los días futuros. Agregar o quitar ítems nunca cambia un puzzle ya publicado.
- Cada día se guarda ofuscado: el repo y el bundle no traen las respuestas en texto plano.
- `prebuild` falla si el schedule cubre menos de 14 días desde hoy, o si un día congelado apunta a algo que no existe en los datos.
- **Microdle:** los días 2026-11-09 a 2026-11-12 se publicaron con el algoritmo anterior. Están congelados idénticos (`src/micro/game/legacy.ts`, `tests/legacy-freeze.test.ts`).

## Microdle: datos

1. Descarga el GTFS vigente desde <https://www.dtpm.cl/index.php/gtfs-vigente> y descomprímelo en `data/gtfs/`.
2. `npm run data`: genera `public/micro/routes.json` y extiende el schedule.
3. Commitea `routes.json` y `schedule.json`.

Si un recorrido que es respuesta de un día congelado desaparece del GTFS, se conserva con su shape histórico (`historico: true`, nunca vuelve a salir como respuesta).

Íconos, manifest y OG: `npm run assets`.

## ¿Qué sale más caro?: cómo agregar y verificar precios

**Regla:** ningún precio sale de la memoria de nadie. Cada precio publicado tiene que venir de una página que alguien leyó, con su link y su fecha.

Los ítems viven en `data/caro.json`:

```json
{ "id": "coca-3l-jumbo", "item": "Coca-Cola 3 L en Jumbo", "precio": 3450, "unidad": "CLP",
  "categoria": "Supermercado", "fuente": "Jumbo", "fuenteUrl": "https://www.jumbo.cl/busqueda?ft=coca%20cola%203%20litros",
  "fechaPrecio": "2026-11-11", "imagen": "", "verificado": true }
```

**Agregar un ítem:**
1. Agrega el objeto con `id` (minúsculas y guiones, único), `item` y `categoria`. Deja `"precio": null` y `"verificado": false` si todavía no tiene precio: queda como idea y no se publica.
2. Para verificarlo, abre la página de la tienda o del organismo y anota:
   - `precio`: entero en pesos, sin puntos. Usa el precio **normal**. Si solo hay oferta, anótalo en `fuente` (por ejemplo, "Falabella (precio de oferta)").
   - `fuente`: nombre del sitio, con aclaraciones si hacen falta ("Jumbo (precio por kg)").
   - `fuenteUrl`: el link exacto donde se ve el precio.
   - `fechaPrecio`: el día en que lo viste (`YYYY-MM-DD`).
   - `"verificado": true`.
3. Corre `npm run caro`. Esto valida, publica `public/caro/items.json` (solo los verificados) y extiende el schedule.
4. Commitea `data/caro.json`, `public/caro/items.json` y `public/caro/schedule.json`.

**Qué revisa el validador** (`scripts/validate-caro.ts`, corre solo antes de cada build):
- ❌ **Falla** si un ítem verificado no tiene precio (entero > 0), fuente, fuenteUrl (http/https) o fechaPrecio válida, si la fecha está en el futuro, o si hay ids duplicados.
- ⚠️ **Avisa** si un precio verificado tiene más de 12 meses: conviene volver a mirarlo.
- Los ítems no verificados se excluyen sin error.

**Reglas del juego que dependen de los datos:**
- Nunca se comparan dos precios con menos de 10% de diferencia (sería azar). Por eso Jumbo y Santa Isabel, que tienen precios casi iguales, compiten con todo lo demás, pero no entre sí.
- El diario necesita 11 ítems con precios suficientemente distintos. Con menos, la página muestra "Próximamente".
- Cada día del schedule guarda su precio congelado ("id@precio"): actualizar un precio cambia los días futuros, nunca los publicados.
- No des de baja (`verificado: false`) un ítem que aparece en un día congelado: `prebuild` lo detecta y falla.

**Imágenes:** cada ítem tiene la suya (`"imagen": "<id del ítem>"`); dos ítems nunca comparten imagen. Para las marcas (Netflix, Spotify, Coca-Cola…) se usa su logo, que se muestra entero sobre fondo blanco. Todo viene de Wikimedia Commons, solo con licencias libres o dominio público. Las imágenes están en `public/caro/img/<id>.webp` y su autor y licencia en `data/caro-images.json`.
- Para agregar o cambiar una, edita `IMAGES` en `scripts/fetch-caro-images.ts` (una búsqueda, `logo:` para un logo, `#n` para saltar resultados, o un `File:` exacto de Commons) y corre `npx tsx scripts/fetch-caro-images.ts --only <id>`. Revisa la imagen: la búsqueda a veces trae algo que no corresponde.
- Si un ítem no tiene imagen, el validador avisa y se publica sobre fondo liso. Los créditos se muestran al pie de `/caro/`.

**Dificultad:** las primeras comparaciones del diario son de precios muy distintos (hasta 4×) y las últimas, de precios cercanos (hasta 1,3×). La mitad de las veces se prefiere un ítem de la misma categoría. En el infinito la ventana se cierra a medida que sube la racha.

**Íconos por categoría:** son emoji provisorios, definidos en un solo mapa (`src/caro/icons.ts`) para reemplazarlos después por SVG propios.

## Cachai: cómo agregar palabras

Las palabras viven en `data/palabras.json`, una por línea:

```json
{"palabra":"bacán","categoria":"Adjetivos","significado":"Muy bueno, excelente.","ejemplo":"El concierto estuvo bacán."}
```

- `palabra`: con sus tildes, entre 4 y 8 letras, sin espacios (la ñ cuenta como una letra).
- `ejemplo`: tiene que contener la palabra escrita igual. Es la pista: se muestra con la palabra tapada.
- `"dificil": true` para palabras poco conocidas: esas solo salen los **domingos**. De lunes a sábado salen las demás.
- Corre `npm run cachai`: valida el catálogo, publica `public/cachai/palabras.json` y extiende el schedule. Commitea los dos archivos y `public/cachai/schedule.json`.
- No borres una palabra que ya salió en un día congelado: `prebuild` lo detecta.

Para validar los intentos se usa el diccionario [an-array-of-spanish-words](https://github.com/words/an-array-of-spanish-words) (MIT) más el catálogo. `scripts/build-cachai.ts` lo separa por largo en `public/cachai/dict/` en cada build (no se commitea) y el juego descarga solo el largo que necesita.

## Andén: datos de estaciones y fotos

`npm run anden` consulta Wikidata (estaciones de la red Metro de Santiago: nombre, coordenadas, líneas y foto), baja la foto de cada estación desde Wikimedia Commons (solo licencias libres, con su autor) a `public/anden/img/` y extiende el schedule. Commitea `public/anden/estaciones.json`, las fotos nuevas y `public/anden/schedule.json`.

- La foto parte con zoom 6× en un punto que cambia cada día y se aleja con cada error (`ZOOMS` en `src/anden/game.ts`).
- Cada intento muestra la distancia, la dirección y las líneas que comparte con la respuesta.
- `prebuild` falla si un día congelado apunta a una estación que ya no tiene foto.
- **Letreros tapados:** las fotos no muestran el nombre de la estación. `scripts/censor-anden.ts` lo busca con OCR (`--detect`), genera hojas de revisión con grilla (`--sheets`) y aplica los recuadros guardados en `data/anden-censura.json` (automáticos + manuales, en % de la foto). Después de bajar fotos nuevas con `npm run anden`, corre `npx tsx scripts/censor-anden.ts --detect`, revisa las hojas, agrega recuadros a mano y aplica con `npx tsx scripts/censor-anden.ts`.
- **Primer zoom:** `scripts/focus-anden.ts` elige en cada foto la zona con más detalle (bordes y variedad de color, sin zonas censuradas) para que el recorte a 6× tenga algo reconocible, y lo guarda como `foco` en `estaciones.json` y en `data/anden-focos.json`. `--sheets DIR` arma hojas con los recortes a 6× para revisarlos; `--grid OUT.jpg id…` muestra fotos completas con grilla; `--set id=x,y` fija a mano el centro del recorte (en %). Corre el script de nuevo después de cambiar fotos o censura.

## Rumbo al Paine: preguntas, rareza y recorrido

(El código vive en `src/completo/` y los datos guardados usan el prefijo `completo:` porque el juego antes se llamaba Completo XL; `/completo-xl` redirige a `/paine`.)

`npm run completo` arma `public/paine/preguntas.json` y extiende el schedule:

- **Respuestas válidas:** Wikidata. Cada pregunta (`DEFS` en `scripts/build-completo.ts`) es una consulta: estaciones de cada línea de Metro, comunas de la RM, regiones, capitales regionales, presidentes, volcanes, parques nacionales, comidas, clubes y universidades. Se aceptan los nombres alternativos de Wikidata, el nombre sin prefijo ("Osorno" por "Volcán Osorno") y errores de tipeo chicos.
- **Qué tan común es una respuesta:** el sitio no tiene servidor ni datos de otros jugadores, así que se usan las visitas de su artículo en es.wikipedia en los últimos 60 días. Dentro de cada pregunta, el 10% más visitado es "muy común" (+4 cm), el siguiente 20% "común" (+8), el siguiente 30% "poco común" (+12) y el resto "rarísima" (+16). Las visitas quedan en `data/completo-visitas.json`.
- Cada día tiene 7 preguntas, como máximo una por grupo (nunca dos líneas de Metro el mismo día). 25 segundos por pregunta; el reloj sigue corriendo aunque se recargue la página.

- **Recorrido:** `npx tsx scripts/build-paine.ts` arma `public/paine/paradas.json` con las paradas (Santiago, Rancagua, Talca, … Cochrane, Torres del Paine) y su latitud desde Wikidata. El km de cada parada es la distancia al sur de Santiago medida en latitud (1° ≈ 111 km), no el kilometraje por carretera. Torres del Paine (1.948 km) es la meta.
- Tramos de rareza: muy común +100 km, común +180, poco común +260, rarísima +340, la menos vista de la pregunta +420.

Para agregar una pregunta, suma un objeto a `DEFS` con su consulta SPARQL y corre `npm run completo`.

## Despliegue (Vercel)

Importa el repo. `vercel.json` define el build y los redirects. En **Settings → Domains** agrega `laonce.cl`, `www.laonce.cl`, `microdle.cl` y `www.microdle.cl`. Los redirects por host ya están en `vercel.json`.

## Créditos

GTFS: DTPM · límites comunales: [caracena/chile-geojson](https://github.com/caracena/chile-geojson) · mapas: © OpenStreetMap contributors, © CARTO.
