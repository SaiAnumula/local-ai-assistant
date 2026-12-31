const SHELVES = [
  ["reading", "Reading"],
  ["want", "Want to read"],
  ["waiting", "Waiting"],
  ["finished", "Finished"],
];
const SHELF_LABEL = Object.fromEntries(SHELVES);
let series = [];
let current = null;

const $ = (id) => document.getElementById(id);
const shelvesEl = $("shelves");
const resultsEl = $("search-results");
const statusEl = $("search-status");
const backdrop = $("modal-backdrop");

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

function stars(rating) {
  return "★".repeat(Math.round(rating || 0)) + "☆".repeat(5 - Math.round(rating || 0));
}

function progressLabel(s) {
  if (s.volumes_total) return `Vol ${s.current_volume} / ${s.volumes_total}`;
  return `Vol ${s.current_volume}`;
}

async function load() {
  try {
    series = await api("/api/series");
    render();
  } catch (e) {
    shelvesEl.innerHTML = `<p class="empty">Could not load your list: ${esc(e.message)}</p>`;
  }
}

function render() {
  shelvesEl.innerHTML = "";
  for (const [key, label] of SHELVES) {
    const items = series.filter((s) => s.shelf === key);
    const section = document.createElement("section");
    section.className = "shelf";
    section.innerHTML = `<div class="shelf-head"><h2>${esc(label)}</h2><span class="count">${items.length}</span></div>`;
    if (!items.length) {
      section.innerHTML += `<p class="empty">Nothing on this shelf yet.</p>`;
    } else {
      const grid = document.createElement("div");
      grid.className = "grid";
      for (const s of items) grid.appendChild(cardEl(s));
      section.appendChild(grid);
    }
    shelvesEl.appendChild(section);
  }
}

function cardEl(s) {
  const card = document.createElement("article");
  card.className = "card";
  card.tabIndex = 0;
  card.dataset.seriesId = s.id;
  card.innerHTML = `
    <div class="cover-wrap">
      <img src="${esc(s.cover || "")}" alt="" loading="lazy">
      <span class="progress-badge">${esc(progressLabel(s))}</span>
    </div>
    <h3>${esc(s.title)}</h3>
    <p>${esc(s.author || "Unknown author")}</p>
    ${s.rating ? `<p class="stars">${stars(s.rating)}</p>` : ""}
    <button class="plus" type="button">+1 volume</button>`;
  card.addEventListener("click", () => openModal(s));
  card.addEventListener("keydown", (e) => { if (e.key === "Enter") openModal(s); });
  card.querySelector(".plus").addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      const updated = await api(`/api/series/${s.id}/progress`, {
        method: "POST", body: JSON.stringify({ delta: 1 }),
      });
      const idx = series.findIndex((x) => x.id === s.id);
      if (idx >= 0) series[idx] = updated;
      render();
      toast(`${updated.title} — now on volume ${updated.current_volume}`);
    } catch (err) { toast(err.message); }
  });
  return card;
}

$("search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = $("search-input").value.trim();
  if (!q) return;
  statusEl.textContent = "Searching AniList…";
  resultsEl.hidden = true;
  resultsEl.innerHTML = "";
  try {
    const results = await api(`/api/search?q=${encodeURIComponent(q)}`);
    statusEl.textContent = results.length ? `${results.length} result(s)` : "No manga or novels found.";
    if (!results.length) return;
    resultsEl.hidden = false;
    for (const r of results) {
      const div = document.createElement("div");
      div.className = "result";
      div.innerHTML = `
        <img src="${esc(r.cover || "")}" alt="" loading="lazy">
        <div>
          <h3>${esc(r.title)}</h3>
          <p>${esc(r.author || "Unknown author")}${r.volumes_total ? ` · ${r.volumes_total} vols` : ""}${r.format ? ` · ${esc(r.format)}` : ""}</p>
          <button type="button">Add to ${esc(SHELF_LABEL[$("search-shelf").value])}</button>
        </div>`;
      div.querySelector("button").addEventListener("click", async (btn) => {
        btn.disabled = true;
        btn.textContent = "Adding…";
        try {
          const added = await api("/api/add", {
            method: "POST",
            body: JSON.stringify({ anilist_id: r.anilist_id, shelf: $("search-shelf").value }),
          });
          series.push(added);
          render();
          toast(`Added “${added.title}” to ${SHELF_LABEL[added.shelf]}`);
          resultsEl.hidden = true;
        } catch (err) {
          toast(err.message);
          btn.disabled = false;
          btn.textContent = "Add";
        }
      });
      resultsEl.appendChild(div);
    }
  } catch (err) {
    statusEl.textContent = `Search failed: ${err.message}`;
  }
});

function openModal(s) {
  current = s;
  $("modal-body").innerHTML = `
    <div class="modal-grid">
      <img src="${esc(s.cover || "")}" alt="Cover of ${esc(s.title)}">
      <div>
        <h2 id="modal-title">${esc(s.title)}</h2>
        <p class="meta">${esc(s.author || "Unknown author")}${s.format ? ` · ${esc(s.format)}` : ""}${s.publication_status ? ` · ${esc(s.publication_status)}` : ""}</p>
        <form id="edit-form">
          <div class="row">
            <div class="field"><label for="f-shelf">Shelf</label>
              <select id="f-shelf">${SHELVES.map(([k, l]) => `<option value="${k}" ${k === s.shelf ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div class="field"><label for="f-vol">Current volume</label>
              <input id="f-vol" type="number" min="0" value="${s.current_volume}"></div>
            <div class="field"><label for="f-total">Total volumes</label>
              <input id="f-total" type="number" min="0" value="${s.volumes_total ?? ""}" placeholder="Unknown"></div>
          </div>
          <div class="field"><label>Rating</label>
            <div class="star-row" id="star-row">${[1,2,3,4,5].map(n => `<button type="button" data-rating="${n}" class="${n <= Math.round(s.rating || 0) ? "on" : ""}" aria-label="${n} stars">★</button>`).join("")}</div></div>
          <div class="field"><label for="f-notes">Notes</label>
            <textarea id="f-notes">${esc(s.notes || "")}</textarea></div>
          <div class="actions">
            <button type="button" id="plus-one">+1 volume</button>
            <button type="submit" class="primary">Save changes</button>
            <button type="button" class="danger" id="delete-btn">Delete</button>
          </div>
        </form>
      </div>
    </div>`;
  backdrop.hidden = false;
  requestAnimationFrame(() => backdrop.classList.add("open"));
  let rating = Math.round(s.rating || 0);
  const starRow = $("star-row");
  starRow.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-rating]");
    if (!btn) return;
    rating = Number(btn.dataset.rating);
    starRow.querySelectorAll("button").forEach((b) => b.classList.toggle("on", Number(b.dataset.rating) <= rating));
  });
  $("plus-one").addEventListener("click", async () => {
    try {
      const updated = await api(`/api/series/${s.id}/progress`, {
        method: "POST", body: JSON.stringify({ delta: 1 }),
      });
      const idx = series.findIndex((x) => x.id === s.id);
      if (idx >= 0) series[idx] = updated;
      render();
      $("f-vol").value = updated.current_volume;
      toast(`Now on volume ${updated.current_volume}`);
    } catch (err) { toast(err.message); }
  });
  $("edit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const totalRaw = $("f-total").value.trim();
    try {
      const updated = await api(`/api/series/${s.id}`, {
        method: "PUT",
        body: JSON.stringify({
          shelf: $("f-shelf").value,
          current_volume: Number($("f-vol").value || 0),
          volumes_total: totalRaw === "" ? null : Number(totalRaw),
          rating,
          notes: $("f-notes").value,
        }),
      });
      const idx = series.findIndex((x) => x.id === s.id);
      if (idx >= 0) series[idx] = updated;
      render();
      closeModal();
      toast("Saved");
    } catch (err) { toast(err.message); }
  });
  $("delete-btn").addEventListener("click", async () => {
    if (!confirm(`Delete “${s.title}” from your list? This cannot be undone.`)) return;
    try {
      await api(`/api/series/${s.id}`, { method: "DELETE" });
      series = series.filter((x) => x.id !== s.id);
      render();
      closeModal();
      toast(`Deleted “${s.title}”`);
    } catch (err) { toast(err.message); }
  });
}

function closeModal() {
  backdrop.classList.remove("open");
  backdrop.hidden = true;
  current = null;
}
$("modal-close").addEventListener("click", closeModal);
backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !backdrop.hidden) closeModal(); });

load();

// Bridge for the 3D shelf module (shelf.js).
window.Glimmer = {
  get series() { return series; },
  api,
  load,
  render,
  toast,
  stars,
};