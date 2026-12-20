const taskEndpoint = "/api/tasks";
const authEndpoint = "/api/auth";
const authPanel = document.querySelector("#auth-panel");
const workspace = document.querySelector("#workspace");
const authForm = document.querySelector("#auth-form");
const authEmail = document.querySelector("#auth-email");
const authPassword = document.querySelector("#auth-password");
const authSubmit = document.querySelector("#auth-submit");
const authNotice = document.querySelector("#auth-notice");
const passwordHelp = document.querySelector("#password-help");
const accountEmail = document.querySelector("#account-email");
const accountBadge = document.querySelector("#account-badge");
const logoutButton = document.querySelector("#logout-button");
const showLoginButton = document.querySelector("#show-login");
const showRegisterButton = document.querySelector("#show-register");
const taskList = document.querySelector("#task-list");
const taskCount = document.querySelector("#task-count");
const emptyState = document.querySelector("#empty-state");
const notice = document.querySelector("#notice");
const createForm = document.querySelector("#create-form");
const editDialog = document.querySelector("#edit-dialog");
const editForm = document.querySelector("#edit-form");
const refreshButton = document.querySelector("#refresh-button");
const filterButtons = [...document.querySelectorAll(".filter-button")];
const emptyTitle = document.querySelector("#empty-title");
const emptyCopy = document.querySelector("#empty-copy");
let currentTasks = [];
let editingTask = null;
let activeFilter = "all";
let authMode = "register";

async function request(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body.error) message = body.error;
    } catch {
      // Keep the status-based message for non-JSON responses.
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  return response.json();
}

function setAuthNotice(message = "", isError = false) {
  authNotice.textContent = message;
  authNotice.classList.toggle("is-error", isError);
}

function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  document.querySelector("#auth-title").textContent = registering ? "Your tasks, yours alone." : "Welcome back.";
  authSubmit.textContent = registering ? "Create account" : "Sign in";
  authPassword.autocomplete = registering ? "new-password" : "current-password";
  authPassword.minLength = registering ? 12 : 1;
  passwordHelp.hidden = !registering;
  showRegisterButton.classList.toggle("is-selected", registering);
  showRegisterButton.setAttribute("aria-pressed", String(registering));
  showLoginButton.classList.toggle("is-selected", !registering);
  showLoginButton.setAttribute("aria-pressed", String(!registering));
  setAuthNotice();
}

function showAuth(message = "", isError = false) {
  workspace.hidden = true;
  authPanel.hidden = false;
  accountEmail.hidden = true;
  logoutButton.hidden = true;
  accountBadge.hidden = false;
  setAuthNotice(message, isError);
  authEmail.focus();
}

function showWorkspace(user) {
  authPanel.hidden = true;
  workspace.hidden = false;
  accountEmail.textContent = user.email;
  accountEmail.hidden = false;
  logoutButton.hidden = false;
  accountBadge.hidden = true;
}

function setNotice(message = "", isError = false) {
  notice.textContent = message;
  notice.classList.toggle("is-error", isError);
}

function makeButton(label, className, onClick, ariaLabel = label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  button.addEventListener("click", onClick);
  return button;
}

function renderTasks() {
  taskList.replaceChildren();
  taskCount.textContent = String(currentTasks.length);
  const activeCount = currentTasks.filter((task) => !task.completed).length;
  const completedCount = currentTasks.length - activeCount;
  const counts = { all: currentTasks.length, active: activeCount, completed: completedCount };

  for (const button of filterButtons) {
    const selected = button.dataset.filter === activeFilter;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.querySelector("[data-count]").textContent = String(counts[button.dataset.filter]);
  }

  const visibleTasks = currentTasks.filter((task) => {
    if (activeFilter === "active") return !task.completed;
    if (activeFilter === "completed") return task.completed;
    return true;
  });
  emptyState.hidden = visibleTasks.length !== 0;
  if (currentTasks.length === 0) {
    emptyTitle.textContent = "Your list is clear.";
    emptyCopy.textContent = "Add a task whenever something comes to mind.";
  } else if (visibleTasks.length === 0) {
    emptyTitle.textContent = `No ${activeFilter} tasks.`;
    emptyCopy.textContent = "Try another filter to see more of your list.";
  }

  for (const task of visibleTasks) {
    const item = document.createElement("li");
    item.className = `task-card${task.completed ? " is-complete" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "task-check";
    checkbox.checked = task.completed;
    checkbox.setAttribute("aria-label", `Mark ${task.title} as ${task.completed ? "not complete" : "complete"}`);
    checkbox.addEventListener("change", () => updateTask(task, { completed: checkbox.checked }));

    const copy = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "task-title";
    title.textContent = task.title;
    copy.append(title);

    if (task.description) {
      const description = document.createElement("p");
      description.className = "task-description";
      description.textContent = task.description;
      copy.append(description);
    }

    const actions = document.createElement("div");
    actions.className = "task-actions";
    actions.append(
      makeButton("Edit", "action-button", () => openEditor(task), `Edit ${task.title}`),
      makeButton("Delete", "action-button delete", () => deleteTask(task), `Delete ${task.title}`)
    );

    item.append(checkbox, copy, actions);
    taskList.append(item);
  }
}

async function loadTasks() {
  setNotice("Loading tasks…");
  try {
    currentTasks = await request(taskEndpoint);
    renderTasks();
    setNotice();
    return true;
  } catch (error) {
    if (error.status === 401) {
      currentTasks = [];
      showAuth("Your session ended. Sign in again to open your private tasks.", true);
      return false;
    }
    setNotice(error.message, true);
    return false;
  }
}

async function saveTask(task, successMessage) {
  try {
    await request(`${taskEndpoint}/${task.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: task.title,
        description: task.description,
        completed: task.completed,
      }),
    });
    const loaded = await loadTasks();
    if (!loaded) return false;
    setNotice(successMessage);
    return true;
  } catch (error) {
    setNotice(error.message, true);
    await loadTasks();
    setNotice(error.message, true);
    return false;
  }
}

async function updateTask(task, changes) {
  await saveTask({ ...task, ...changes }, "Task updated.");
}

function openEditor(task) {
  editingTask = task;
  editForm.elements.title.value = task.title;
  editForm.elements.description.value = task.description || "";
  editDialog.showModal();
  editForm.elements.title.focus();
}

async function deleteTask(task) {
  if (!window.confirm(`Delete “${task.title}”?`)) return;
  try {
    await request(`${taskEndpoint}/${task.id}`, { method: "DELETE" });
    await loadTasks();
    setNotice("Task deleted.");
  } catch (error) {
    setNotice(error.message, true);
  }
}

createForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(createForm);
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  if (!title) {
    setNotice("Enter a task name first.", true);
    return;
  }

  const submitButton = createForm.querySelector("[type=submit]");
  submitButton.disabled = true;
  try {
    await request(taskEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, description: description || null, completed: false }),
    });
    createForm.reset();
    const loaded = await loadTasks();
    setNotice(loaded ? "Task added." : "Task added, but the list could not be refreshed.", !loaded);
  } catch (error) {
    setNotice(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!editingTask) return;
  const formData = new FormData(editForm);
  const title = String(formData.get("title") || "").trim();
  if (!title) {
    editForm.elements.title.focus();
    return;
  }

  const saved = await saveTask(
    { ...editingTask, title, description: String(formData.get("description") || "").trim() || null },
    "Changes saved."
  );
  if (saved) {
    editDialog.close();
    editingTask = null;
  }
});

document.querySelector("#cancel-edit").addEventListener("click", () => {
  editDialog.close();
  editingTask = null;
});
refreshButton.addEventListener("click", loadTasks);
for (const button of filterButtons) {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    renderTasks();
    setNotice(`Showing ${activeFilter} tasks.`);
  });
}

showLoginButton.addEventListener("click", () => setAuthMode("login"));
showRegisterButton.addEventListener("click", () => setAuthMode("register"));

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setAuthNotice();
  authSubmit.disabled = true;
  try {
    const result = await request(`${authEndpoint}/${authMode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: authEmail.value, password: authPassword.value }),
    });
    authPassword.value = "";
    showWorkspace(result.user);
    await loadTasks();
  } catch (error) {
    setAuthNotice(error.message, true);
  } finally {
    authSubmit.disabled = false;
  }
});

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    await request(`${authEndpoint}/logout`, { method: "POST" });
    currentTasks = [];
    renderTasks();
    authForm.reset();
    setAuthMode("login");
    showAuth("You’re signed out.");
  } catch (error) {
    setAuthNotice(error.message, true);
  } finally {
    logoutButton.disabled = false;
  }
});

async function initialize() {
  try {
    const result = await request(`${authEndpoint}/me`);
    if (!result.user) {
      showAuth();
      return;
    }
    showWorkspace(result.user);
    await loadTasks();
  } catch (error) {
    showAuth(error.message, true);
  }
}

setAuthMode("register");
initialize();
