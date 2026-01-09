// engine.js (sin módulos). Expone un API en window.TodoEngine para usar desde app.js.
(() => {
  "use strict";

  function createId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function normalizeText(s) {
    return (s ?? "")
      .toString()
      .trim()
      .replace(/\s+/g, " ");
  }

  function createTask({ title, priority = "baja" }) {
    const t = normalizeText(title);
    if (!t) throw new Error("El título no puede estar vacío.");

    const p = (priority === "alta" || priority === "baja") ? priority : "baja";

    return {
      id: createId(),
      title: t,
      priority: p,
      done: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  function updateTask(tasks, id, patch) {
    const p = { ...patch };
    if ("title" in p) p.title = normalizeText(p.title);

    return tasks.map(task => {
      if (task.id !== id) return task;
      const next = { ...task, ...p, updatedAt: Date.now() };
      if (typeof next.title === "string" && !next.title) {
        throw new Error("El título no puede quedar vacío.");
      }
      return next;
    });
  }

  function toggleDone(tasks, id) {
    return tasks.map(t => (t.id === id ? { ...t, done: !t.done, updatedAt: Date.now() } : t));
  }

  function deleteTask(tasks, id) {
    return tasks.filter(t => t.id !== id);
  }

  function clearDone(tasks) {
    return tasks.filter(t => !t.done);
  }

  function computeCounts(tasks) {
    let done = 0;
    for (const t of tasks) if (t.done) done++;
    return { total: tasks.length, done, active: tasks.length - done };
  }

  function applyView(tasks, view) {
    const status = view?.status ?? "all";
    const priority = view?.priority ?? "all";
    const query = normalizeText(view?.query ?? "").toLowerCase();

    const out = [];
    for (const t of tasks) {
      if (status === "active" && t.done) continue;
      if (status === "done" && !t.done) continue;
      if (priority !== "all" && t.priority !== priority) continue;
      if (query && !t.title.toLowerCase().includes(query)) continue;
      out.push(t);
    }

    out.sort((a, b) => {
      const pa = a.priority === "alta" ? 1 : 0;
      const pb = b.priority === "alta" ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b.createdAt - a.createdAt;
    });

    return out;
  }

  window.TodoEngine = {
    normalizeText,
    createTask,
    updateTask,
    toggleDone,
    deleteTask,
    clearDone,
    computeCounts,
    applyView
  };
})();
