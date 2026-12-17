# TaskTracker

Prototipo tipo Notion para llevar el control de actividades asignadas, donde **cerrar subtareas sí mueve el avance** de la tarea y del proyecto.

SvelteKit 3 · Svelte 5 (runes) · IndexedDB · Bun

## Ejecutar

```sh
bun install
bun run dev        # http://localhost:5173
bun run test       # pruebas de la lógica de avance
bun run check      # tipos (svelte-check)
bun run build      # SPA estática en /build
```

La primera vez se crea un usuario por defecto («Usuario», sin login) y un *Proyecto demo* con el ejemplo:
«Generar página de activación de usuario» → subtareas «Generar backend» (`backend`) y «Generar front» (`front`).

## Regla de avance

Solo cuentan las **unidades de trabajo**:

| Caso | Cuenta como |
| --- | --- |
| Subtarea | 1 unidad |
| Tarea **con** subtareas | 0 (aportan sus subtareas) |
| Tarea **sin** subtareas | 1 unidad |

- 1 tarea con 2 subtareas, cierras 1 → tarea 50 %, proyecto 50 %.
- Si además hay una tarea suelta sin subtareas → el proyecto pasa a 3 unidades.

Los **eventos** (juntas, eventos externos) no cuentan: no tienen estado ni subtareas.

El **estado de la tarea padre es automático**: todas las subtareas cerradas → *Completada*; alguna iniciada → *En progreso*; ninguna → *Pendiente*. Marcar el checkbox de una tarea padre completa (o reabre) todas sus subtareas.

## Fecha de cierre

- Al pasar a **Completada** se guarda sola la fecha y hora (`completedAt`); reabrir la borra.
- En una tarea **sin subtareas** se puede **corregir** en el panel (campo *Cerrada*), p. ej. si la terminaste antes de marcarla. Queda marcada como **editada**. No puede ser en el futuro ni antes de la fecha de inicio (sí antes de crearla: registrar algo ya hecho).
- En una tarea **con subtareas** no se edita (AUTO): es la de su **última subtarea cerrada**, y se recalcula si corriges una.
- La tabla (columna *Cerrada*) y el Kanban muestran cuándo se cerró, **si fue a tiempo o cuánto tarde** contra la fecha límite (con hora de fin, a esa hora; sin hora, al final del día) y **cuánto tardó** desde la fecha de inicio o, si no tiene, desde que se creó.
- Reglas en `src/lib/domain/completion.ts` (pruebas en `tests/completion.test.ts`).

### Lo real en el calendario

Una tarea completada se dibuja con **lo que realmente duró**, sin tocar sus fechas planeadas (la fecha de fin no se modifica; reabrirla vuelve a lo planeado):

| Planeado | Cerrada | En el calendario |
|---|---|---|
| Solo inicio (7 dic) | 16 dic | barra del 7 al 16 |
| Inicio y fin (7–10) | 16 dic | del 7 al 16; del 11 al 16 rayado en rojo (retraso) |
| Inicio y fin (7–10) | 9 dic | del 7 al 9 |
| Solo fecha límite (10) | 13 dic | del 10 al 13, rayado en rojo |
| Solo fecha límite (10) | a tiempo | en su día, como siempre |
| Con hora (9:00–10:00) | ese día a las 13:30 | bloque 9:00–13:30 en la vista Semana |
| Inicio en el futuro | antes de empezar | el día en que se cerró |

- Las completadas **no se arrastran** (son lo que ya pasó); un clic abre el detalle, donde se corrige *Cerrada* y la barra se mueve sola.
- Sin fecha de fin, la tabla y el panel muestran hasta el cierre («7–16 dic ✓») y el Kanban «✓ 7 dic → 16 dic, 10:32». Con fecha de fin se ven las planeadas, y el retraso va en *Cerrada*.
- Los eventos y lo que no tiene fechas no cambian.
- **En curso:** una tarea *En progreso* con solo fecha de inicio va del inicio a hoy y crece un día cada día; su final queda abierto (se desvanece y termina punteado). Arrastrarla cambia cuándo empezó (el final sigue en hoy); estirar su borde final le pone fecha de fin. Al completarla pasa a lo real (del inicio al cierre).
- **Completadas** (botón en el encabezado del calendario): muestra u oculta las tareas completadas; el número dice cuántas hay en el mes o la semana, aunque estén ocultas. Se recuerda en este navegador.
- **Pendientes** (lo que no se ha iniciado): siempre a la vista en la lista *Pendientes*, junto a *Sin fecha*, de cualquier mes y de lo que más urge a lo que menos («Venció el 10 dic» y «Debía iniciar el 7 dic» en rojo, «Inicia hoy», «Inicia el 22 dic»). También se dibujan en el calendario en su fecha: una pendiente de diciembre se ve en diciembre y, ya en enero, sigue en la lista. Arrastrarlas a un día cambia su fecha; soltarlas en *Sin fecha* se las quita. El botón *Pendientes* (encendido al inicio) las quita del calendario si quieres despejarlo; siguen en la lista.
- Reglas en `actualPlacement` y `ongoingPlacement` (`src/lib/domain/schedule.ts`, pruebas en `tests/actual.test.ts`).

## Áreas de trabajo

Como los *Spaces* de ClickUp: **Área → Proyecto → Tarea → Subtarea**.

- El **avance del área suma las unidades de trabajo** de todos sus proyectos; no promedia porcentajes.
  Proyecto A 1/2 (50 %) + Proyecto B 10/10 (100 %) → área 11/12 = **92 %** (el promedio daría 75 %).
  Cerrar una subtarea mueve la tarea, el proyecto y el área.
- El área es opcional: los proyectos sin área se agrupan en **«Sin área»** (ahí quedan los proyectos que ya existían).
- **Borrar un área no borra nada más**: sus proyectos pasan a «Sin área» con todas sus tareas.
- Menú lateral: proyectos agrupados por área (se pliegan y se recuerda), con el % del área y de cada proyecto; «+» al pasar por un área crea un proyecto en ella.
- Página del área (`/area/[id]`): avance total, proyectos y las vistas **Tabla · Kanban · Calendario** con el trabajo de todos sus proyectos. En Kanban y Calendario, «Crear en» elige el proyecto donde se crea lo nuevo.
- En el proyecto, arriba del título: el área (enlace) y «Mover» para cambiarlo de área.
- Inicio agrupa los proyectos por área; «Mis pendientes» y el Calendario general se pueden filtrar por área.
- Lo personal (sin proyecto) no pertenece a ninguna área.

## Notas (estilo Notion)

Áreas, proyectos, tareas, subtareas y eventos tienen **Notas**: un documento de bloques como en Notion. En el panel de detalle va después de las subtareas (reemplaza a *Descripción* e *Imágenes*); en proyectos y áreas es la pestaña **Notas**.

- Escribe **`/`** para insertar bloques: texto, títulos 1–3, viñetas, lista numerada, **lista de verificación** (pendientes sueltos: *no* cuentan para el avance; para eso están las subtareas), **destacado** 💡 (p. ej. «Cómo se resolvió»), cita, código, separador e **imagen**. Se filtra escribiendo: `/h2`, `/lista`, `/img`…
- Atajos de Markdown: `# `, `## `, `### `, `- `, `1. `, `[] `, `> `, ` ``` ` (seguido de espacio) y `---`.
- Al seleccionar texto aparece el menú de formato: negrita, cursiva, subrayado, tachado, código y enlace.
- **Imágenes como bloques**: pégalas con <kbd>Ctrl</kbd>+<kbd>V</kbd> donde está el cursor, arrástralas al lugar exacto (o a cualquier parte del panel: van al final) o usa `/imagen`. Se pueden mover arrastrando, ver en grande (doble clic) o quitar; <kbd>Ctrl</kbd>+<kbd>Z</kbd> las devuelve.
- Se guarda solo mientras escribes. <kbd>Esc</kbd> sale de las notas; otro <kbd>Esc</kbd> cierra el panel.
- El documento es el **JSON del editor** (TipTap/ProseMirror) y se lee al abrir (no al iniciar). En las tareas su texto plano se copia a `Task.description`. Reglas en `src/lib/domain/notes.ts`.
- Lo que había antes (descripción y galería de imágenes) se pasa solo a las notas la primera vez que se abren.

### Imágenes

- Se guardan en **base64 sin el prefijo `data:`** (`NoteImage.data`) con su tipo, peso y medidas aparte, en su propia tabla: el documento solo guarda el id. Listo para JSON y para la API.
- PNG/JPG/WebP chicos (≤ 1.5 MB y ≤ 2560 px) se guardan tal cual; los más grandes se reducen a 2560 px por lado y pasan a **WebP**. Los GIF se guardan sin cambios (animación). Máximo **5 MB** por imagen ya procesada. Reglas en `src/lib/domain/images.ts`.
- Al cerrar las notas se borran las imágenes que se quitaron del documento (antes no, para que *deshacer* funcione).
- La tabla y el Kanban muestran cuántas imágenes tiene cada tarea; al iniciar solo se **cuentan**. Borrar una tarea, proyecto o área borra sus notas e imágenes.

## Tareas y eventos

Ambos se crean y editan con el mismo formulario (panel de detalle); arriba se elige **Tarea | Evento**.

- **Tarea**: tiene estado, puede tener subtareas y suma al avance del proyecto.
- **Evento** (junta, cita, evento externo): solo ocupa tiempo en el calendario. El formulario oculta *Estado*, *Avance* y *Subtareas*; no aparece en Kanban ni en «Mis pendientes» y no mueve el porcentaje.
- Ambos pueden tener **hora de inicio y fin** o ser de **todo el día**, y pertenecer a un proyecto o ser **personales** (sin proyecto).
- Se crean desde la tabla («Nuevo evento»), desde el calendario o desde Inicio («Próximos eventos» → «Nuevo evento»).

## Vistas del proyecto

Pestañas **Tabla · Kanban · Calendario · Notas** (la vista queda en la URL: `?vista=kanban`, `?vista=calendario`, `?vista=notas`).

- **Kanban**: columnas Pendiente / En progreso / Completada con arrastrar y soltar.
  - *Tareas*: una tarjeta por tarea con sus subtareas como checklist; la tarjeta cambia de columna sola al cerrar subtareas. Soltar una tarea con subtareas en *Completada* las cierra todas; en *Pendiente* las reabre (pide confirmación). No se puede forzar *En progreso*: se calcula.
  - *Subtareas*: una tarjeta por unidad de trabajo (subtareas y tareas sin subtareas).
- **Calendario** (estilo Google Calendar), con vistas **Mes** y **Semana**:
  - *Mes*: lo que abarca varios días es una barra continua (partida por semanas); lo que tiene hora se ve como «● 10:00 Título». Arrastra sobre varios días vacíos para crear; «+» en un día crea uno de un solo día; arrastra una barra para moverla (conserva duración y hora) y estira sus bordes para cambiar inicio o fin. Las completadas se ven del inicio al cierre (ver *Lo real en el calendario*).
  - *Semana*: rejilla de horas. Arrastra en un horario vacío para crear un evento (un clic crea 1 hora); arrastra un bloque para moverlo de día u hora (en cuartos de hora) y estira su borde inferior para cambiar la hora de fin. Los que se enciman se reparten el ancho. Soltar un bloque en la fila «Todo el día» le quita la hora, y al revés le pone 1 hora.
  - «Sin fecha»: arrastra a un día (o a una hora) para darle fecha; suelta ahí una barra para quitársela.
  - Lo creado desde el calendario se descarta si se cierra sin escribir nada.
  - En pantallas angostas se muestra como agenda.
- **Calendario general** (menú lateral → *Calendario*): todas las tareas de todos los proyectos y todos tus eventos, incluidos los personales.
- **Fechas** en la tabla y en el panel: *Inicio* y *Fin* con hora, o *Todo el día*. Si uno se cruza con el otro, el otro lo acompaña; cambiar la hora de inicio conserva la duración.

## Tema

En la parte de abajo del menú lateral: **Sistema · Claro · Oscuro**. Se recuerda en este navegador.

La lógica está aislada en funciones puras para portarla tal cual a C#: avance en `src/lib/domain/progress.ts` y fechas/horas en `src/lib/domain/schedule.ts` (pruebas en `tests/`).

## Estructura

```
src/lib/domain/types.ts        Entidades (= tablas SQL / DTOs de C#)
src/lib/domain/progress.ts     Cálculo de avance (tarea, proyecto, área) y estado automático
src/lib/domain/schedule.ts     Fechas y horas: reglas, mover, formato
src/lib/domain/completion.ts   Fecha de cierre: la del padre, corregirla, tardó, a tiempo/tarde
src/lib/domain/notes.ts        Notas: documento de bloques, imágenes que contiene, texto plano
src/lib/domain/images.ts       Imágenes: cuándo reducir/convertir, base64, límites
src/lib/editor/                Bloques propios del editor (imagen, destacado) y el menú «/»
src/lib/utils/imageFile.ts     Archivo → base64 (canvas) y base64 → Blob para mostrar
src/lib/utils/noteImages.ts    Caché de imágenes ya convertidas a URL para mostrarlas
src/lib/data/repository.ts     Contrato de persistencia (DataRepository)
src/lib/data/indexeddb.ts      Implementación actual con IndexedDB
src/lib/data/seed.ts           Usuario por defecto + proyecto demo
src/lib/stores/app.svelte.ts   Estado reactivo; sincroniza el estado de los padres
src/lib/components/            Tabla, panel de detalle, editor de notas (NoteEditor), etiquetas, etc.
src/lib/components/calendar/   Vistas Mes y Semana y el arrastre compartido
src/routes/                    Inicio, /calendario, /area/[id] y /proyecto/[id]
```

## Paso a API en C# + SQL

1. Crear `ApiRepository implements DataRepository` (fetch a los endpoints comentados en `repository.ts`).
2. Cambiar `new IndexedDbRepository()` por `new ApiRepository()` en `stores/app.svelte.ts`. La UI no cambia.
3. `bun run build` genera una SPA estática (`build/`, fallback `index.html`) que se puede servir desde `wwwroot` con `MapFallbackToFile("index.html")`.

Tablas sugeridas (los IDs ya son GUID):

```
Users     (Id, Name, Email, CreatedAt)
Areas     (Id, Name, Description, Color, SortOrder, CreatedAt, UpdatedAt)
Projects  (Id, AreaId → Areas NULL, Name, Description, OwnerId → Users, CreatedAt, UpdatedAt)
          -- al borrar un área: UPDATE Projects SET AreaId = NULL (ON DELETE SET NULL)
Tags      (Id, Name, Color, CreatedAt)
Tasks     (Id, ProjectId → Projects NULL, ParentId → Tasks NULL, Kind ('task' | 'event'), Title, Description, Status,
           AssigneeId → Users NULL, StartDate DATE NULL, DueDate DATE NULL, StartTime TIME NULL, EndTime TIME NULL,
           SortOrder, CreatedById, CreatedAt, UpdatedAt, CompletedAt NULL, CompletedAtEdited BIT)
TaskTags  (TaskId → Tasks, TagId → Tags)   -- en IndexedDB es el arreglo Task.tagIds
Notes     (OwnerId PK, OwnerType ('area' | 'project' | 'task'), ContentJson NVARCHAR(MAX), PlainText NVARCHAR(MAX),
           UpdatedById → Users, UpdatedAt)
NoteImages(Id, OwnerType, OwnerId, FileName, ContentType, SizeBytes, Width, Height,
           DataBase64 NVARCHAR(MAX), CreatedById → Users, CreatedAt)
          -- se borran con su dueño (área, proyecto o tarea); GET /api/workspace devuelve solo el
          -- conteo por dueño; GET /api/images/{id} trae el base64
```
