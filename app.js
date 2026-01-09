// app.js (sin módulos). Requiere que engine.js se haya cargado antes.
(() => {
  "use strict";

  if (!window.TodoEngine) {
    console.error("TodoEngine no está disponible. Asegúrate de cargar engine.js antes que app.js");
    return;
  }

  const {
    createTask,
    updateTask,
    toggleDone,
    deleteTask,
    clearDone,
    computeCounts,
    applyView,
    normalizeText
  } = window.TodoEngine;

  const STORAGE_KEY = "todo-pro.v1";

  // Elementos UI
  const form = document.querySelector("#createForm");
  const titleInput = document.querySelector("#titleInput");
  const priorityInput = document.querySelector("#priorityInput");

  const searchInput = document.querySelector("#searchInput");
  const statusFilter = document.querySelector("#statusFilter");
  const priorityFilter = document.querySelector("#priorityFilter");

  const listEl = document.querySelector("#todoList");
  const emptyEl = document.querySelector("#emptyState");
  const statusMsg = document.querySelector("#statusMsg");

  const countTotal = document.querySelector("#countTotal");
  const countActive = document.querySelector("#countActive");
  const countDone = document.querySelector("#countDone");

  const clearDoneBtn = document.querySelector("#clearDoneBtn");
  const resetBtn = document.querySelector("#resetBtn");

  // Validación mínima de DOM
  const required = [
    form, titleInput, priorityInput, searchInput, statusFilter, priorityFilter,
    listEl, emptyEl, statusMsg, countTotal, countActive, countDone, clearDoneBtn, resetBtn
  ];
  if (required.some(x => !x)) {
    console.error("Faltan elementos en el DOM. Revisa IDs en index.html.");
    return;
  }

  // Estado de app
  let tasks = load();
  let view = { status: "all", priority: "all", query: "" };

  // Cache de IDs visibles
  let currentIds = new Set();

  init();

  function init() {
    renderAll();

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      tryAddTask();
    });

    statusFilter.addEventListener("change", () => {
      view.status = statusFilter.value;
      renderAll();
    });

    priorityFilter.addEventListener("change", () => {
      view.priority = priorityFilter.value;
      renderAll();
    });

    searchInput.addEventListener("input", () => {
      view.query = searchInput.value;
      renderAll();
    });

    clearDoneBtn.addEventListener("click", () => {
      const doneCount = computeCounts(tasks).done;
      if (!doneCount) {
        announce("No hay tareas completadas para borrar.");
        return;
      }
      const ok = confirm(`Se eliminarán ${doneCount} tareas completadas. ¿Continuar?`);
      if (!ok) return;
      tasks = clearDone(tasks);
      persist();
      renderAll();
      announce("Tareas completadas eliminadas.");
    });

    resetBtn.addEventListener("click", () => {
      const ok = confirm("Se borrarán todas las tareas. ¿Continuar?");
      if (!ok) return;
      tasks = [];
      view = { status: "all", priority: "all", query: "" };
      searchInput.value = "";
      statusFilter.value = "all";
      priorityFilter.value = "all";
      persist(true);
      renderAll();
      announce("Aplicación restablecida.");
      titleInput.focus();
    });

    // Delegación
    listEl.addEventListener("click", onListClick);
    listEl.addEventListener("change", onListChange);
    listEl.addEventListener("keydown", onListKeydown);
  }

  function tryAddTask() {
    const clean = normalizeText(titleInput.value);
    const priority = priorityInput.value;

    if (!clean) {
      announce("Escribe un título para crear la tarea.");
      titleInput.focus();
      return;
    }

    try {
      const task = createTask({ title: clean, priority });
      tasks = [task, ...tasks];
      persist();

      // Render incremental (si entra por filtro)
      const visible = applyView(tasks, view);
      const shouldBeVisible = visible.some(t => t.id === task.id);
      if (shouldBeVisible) {
        prependItem(task);
      }
      syncEmptyAndCounts(visible);

      titleInput.value = "";
      titleInput.focus();
      announce("Tarea creada.");
    } catch (err) {
      announce(err && err.message ? err.message : "No se pudo crear la tarea.");
    }
  }

  function onListClick(e) {
    const item = e.target.closest(".item");
    if (!item) return;

    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    const action = actionBtn.dataset.action;

    if (action === "edit") {
      enterEditMode(item);
      return;
    }
    if (action === "save") {
      commitEdit(item);
      return;
    }
    if (action === "cancel") {
      exitEditMode(item, true);
      return;
    }
    if (action === "delete") {
      const title = item.querySelector(".item__title")?.textContent?.trim() || "esta tarea";
      const ok = confirm(`Se eliminará "${title}". ¿Continuar?`);
      if (!ok) return;

      const id = item.dataset.id;
      tasks = deleteTask(tasks, id);
      persist();

      item.remove();
      currentIds.delete(id);

      syncEmptyAndCounts();
      announce("Tarea eliminada.");
    }
  }

  function onListChange(e) {
    const item = e.target.closest(".item");
    if (!item) return;

    if (!e.target.matches(".item__toggle")) return;

    const id = item.dataset.id;
    tasks = toggleDone(tasks, id);
    persist();

    const t = tasks.find(x => x.id === id);
    if (t) item.dataset.done = String(t.done);

    // Si hay filtro por estado, puede entrar/salir => render completo
    if (view.status !== "all") {
      renderAll();
      announce("Estado actualizado.");
      return;
    }

    syncEmptyAndCounts();
    announce(t?.done ? "Marcada como completada." : "Marcada como activa.");
  }

  function onListKeydown(e) {
    const item = e.target.closest(".item");
    if (!item) return;

    const editing = item.dataset.editing === "true";
    if (editing) {
      if (e.key === "Enter") {
        e.preventDefault();
        commitEdit(item);
      } else if (e.key === "Escape") {
        e.preventDefault();
        exitEditMode(item, true);
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const checkbox = item.querySelector(".item__toggle");
      if (checkbox) {
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return;
    }

    if (e.key.toLowerCase() === "e") {
      e.preventDefault();
      enterEditMode(item);
      return;
    }

    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const del = item.querySelector('[data-action="delete"]');
      if (del) del.click();
    }
  }

  function renderAll() {
    const visible = applyView(tasks, view);

    const frag = document.createDocumentFragment();
    currentIds = new Set();

    for (const t of visible) {
      frag.appendChild(renderItem(t));
      currentIds.add(t.id);
    }

    listEl.innerHTML = "";
    listEl.appendChild(frag);

    syncEmptyAndCounts(visible);
  }

  function prependItem(task) {
    if (currentIds.has(task.id)) return;
    listEl.prepend(renderItem(task));
    currentIds.add(task.id);
  }

  function renderItem(task) {
    const li = document.createElement("li");
    li.className = "item";
    li.dataset.id = task.id;
    li.dataset.done = String(task.done);
    li.dataset.editing = "false";
    li.tabIndex = 0;

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.className = "item__toggle";
    toggle.checked = Boolean(task.done);
    toggle.setAttribute("aria-label", "Marcar como completada");

    const main = document.createElement("div");
    main.className = "item__main";

    const title = document.createElement("p");
    title.className = "item__title";
    title.textContent = task.title;

    const meta = document.createElement("div");
    meta.className = "meta";

    const badge = document.createElement("span");
    badge.className = `badge badge--${task.priority}`;
    badge.textContent = `Prioridad: ${task.priority}`;

    const date = document.createElement("span");
    date.className = "badge";
    date.textContent = `Creada: ${formatDate(task.createdAt)}`;

    meta.append(badge, date);
    main.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "item__actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "icon-btn";
    editBtn.dataset.action = "edit";
    editBtn.textContent = "Editar";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.dataset.action = "delete";
    delBtn.textContent = "Borrar";

    actions.append(editBtn, delBtn);

    li.append(toggle, main, actions);

    li.addEventListener("dblclick", () => enterEditMode(li), { passive: true });

    return li;
  }

  function enterEditMode(item) {
    if (item.dataset.editing === "true") return;

    const id = item.dataset.id;
    const t = tasks.find(x => x.id === id);
    if (!t) return;

    item.dataset.editing = "true";

    const main = item.querySelector(".item__main");
    const titleEl = item.querySelector(".item__title");

    const editor = document.createElement("div");
    editor.className = "inline-edit";
    editor.dataset.role = "editor";

    const input = document.createElement("input");
    input.type = "text";
    input.value = t.title;
    input.maxLength = 120;
    input.setAttribute("aria-label", "Editar título");

    const save = document.createElement("button");
    save.type = "button";
    save.className = "icon-btn";
    save.dataset.action = "save";
    save.textContent = "Guardar";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "icon-btn";
    cancel.dataset.action = "cancel";
    cancel.textContent = "Cancelar";

    editor.append(input, save, cancel);

    titleEl.style.display = "none";
    main.appendChild(editor);

    input.focus();
    input.select();

    announce("Modo edición. Enter guarda, Escape cancela.");
  }

  function commitEdit(item) {
    const editor = item.querySelector('[data-role="editor"]');
    if (!editor) return;

    const input = editor.querySelector("input");
    const nextTitle = normalizeText(input.value);

    if (!nextTitle) {
      announce("El título no puede quedar vacío.");
      input.focus();
      return;
    }

    const id = item.dataset.id;

    try {
      tasks = updateTask(tasks, id, { title: nextTitle });
      persist();

      const titleEl = item.querySelector(".item__title");
      titleEl.textContent = nextTitle;

      exitEditMode(item, false);

      if (normalizeText(view.query)) {
        renderAll();
      } else {
        syncEmptyAndCounts();
      }

      announce("Tarea actualizada.");
    } catch (err) {
      announce(err && err.message ? err.message : "No se pudo actualizar.");
    }
  }

  function exitEditMode(item, restore) {
    const editor = item.querySelector('[data-role="editor"]');
    const titleEl = item.querySelector(".item__title");
    if (editor) editor.remove();

    item.dataset.editing = "false";
    titleEl.style.display = "";

    if (restore) announce("Edición cancelada.");
    item.focus();
  }

  function syncEmptyAndCounts(visibleOverride) {
    const visible = visibleOverride ?? applyView(tasks, view);
    emptyEl.hidden = visible.length !== 0;

    const c = computeCounts(tasks);
    countTotal.textContent = `${c.total} total`;
    countActive.textContent = `${c.active} activas`;
    countDone.textContent = `${c.done} completadas`;
  }

  function announce(msg) {
    statusMsg.textContent = msg;
  }

  function formatDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString("es-ES", { year: "numeric", month: "2-digit", day: "2-digit" });
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  function persist(clearAll = false) {
    try {
      if (clearAll) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      announce("Aviso: no se pudo guardar en el almacenamiento local.");
    }
  }
})();
