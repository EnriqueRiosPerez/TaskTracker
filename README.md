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

## Tareas y eventos

Ambos se crean y editan con el mismo formulario (panel de detalle); arriba se elige **Tarea | Evento**.

- **Tarea**: tiene estado, puede tener subtareas y suma al avance del proyecto.
- **Evento** (junta, cita, evento externo): solo ocupa tiempo en el calendario. El formulario oculta *Estado*, *Avance* y *Subtareas*; no aparece en Kanban ni en «Mis pendientes» y no mueve el porcentaje.
- Ambos pueden tener **hora de inicio y fin** o ser de **todo el día**, y pertenecer a un proyecto o ser **personales** (sin proyecto).
- Se crean desde la tabla («Nuevo evento»), desde el calendario o desde Inicio («Próximos eventos» → «Nuevo evento»).

## Vistas del proyecto

Pestañas **Tabla · Kanban · Calendario** (la vista queda en la URL: `?vista=kanban`, `?vista=calendario`).

- **Kanban**: columnas Pendiente / En progreso / Completada con arrastrar y soltar.
  - *Tareas*: una tarjeta por tarea con sus subtareas como checklist; la tarjeta cambia de columna sola al cerrar subtareas. Soltar una tarea con subtareas en *Completada* las cierra todas; en *Pendiente* las reabre (pide confirmación). No se puede forzar *En progreso*: se calcula.
  - *Subtareas*: una tarjeta por unidad de trabajo (subtareas y tareas sin subtareas).
- **Calendario** (estilo Google Calendar), con vistas **Mes** y **Semana**:
  - *Mes*: lo que abarca varios días es una barra continua (partida por semanas); lo que tiene hora se ve como «● 10:00 Título». Arrastra sobre varios días vacíos para crear; «+» en un día crea uno de un solo día; arrastra una barra para moverla (conserva duración y hora) y estira sus bordes para cambiar inicio o fin.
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
src/lib/domain/progress.ts     Cálculo de avance y estado automático
src/lib/domain/schedule.ts     Fechas y horas: reglas, mover, formato
src/lib/data/repository.ts     Contrato de persistencia (DataRepository)
src/lib/data/indexeddb.ts      Implementación actual con IndexedDB
src/lib/data/seed.ts           Usuario por defecto + proyecto demo
src/lib/stores/app.svelte.ts   Estado reactivo; sincroniza el estado de los padres
src/lib/components/            Tabla, panel de detalle, etiquetas, etc.
src/lib/components/calendar/   Vistas Mes y Semana y el arrastre compartido
src/routes/                    Inicio, /calendario y /proyecto/[id]
```

## Paso a API en C# + SQL

1. Crear `ApiRepository implements DataRepository` (fetch a los endpoints comentados en `repository.ts`).
2. Cambiar `new IndexedDbRepository()` por `new ApiRepository()` en `stores/app.svelte.ts`. La UI no cambia.
3. `bun run build` genera una SPA estática (`build/`, fallback `index.html`) que se puede servir desde `wwwroot` con `MapFallbackToFile("index.html")`.

Tablas sugeridas (los IDs ya son GUID):

```
Users     (Id, Name, Email, CreatedAt)
Projects  (Id, Name, Description, OwnerId → Users, CreatedAt, UpdatedAt)
Tags      (Id, Name, Color, CreatedAt)
Tasks     (Id, ProjectId → Projects NULL, ParentId → Tasks NULL, Kind ('task' | 'event'), Title, Description, Status,
           AssigneeId → Users NULL, StartDate DATE NULL, DueDate DATE NULL, StartTime TIME NULL, EndTime TIME NULL,
           SortOrder, CreatedById, CreatedAt, UpdatedAt, CompletedAt NULL)
TaskTags  (TaskId → Tasks, TagId → Tags)   -- en IndexedDB es el arreglo Task.tagIds
```
