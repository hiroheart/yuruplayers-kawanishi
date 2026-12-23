const { articles, magazine } = window.DATA;
const $ = (s) => document.querySelector(s);
const hashtagUrl = (t) => `https://note.com/hashtag/${encodeURIComponent(t)}`;
const userUrl = (u) => people.get(u)?.articles[0].authorUrl ?? `https://note.com/${encodeURIComponent(u)}`;

// 文字列は必ずテキストとして入れる（HTMLとして解釈させない）
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const link = (href, text, className = "") =>
  el("a", { href, textContent: text, className, target: "_blank", rel: "noopener" });

const people = new Map();
for (const a of articles) {
  if (!people.has(a.author)) people.set(a.author, { name: a.authorName, articles: [] });
  people.get(a.author).articles.push(a);
}

// ---- 記事一覧 ----
function options(select, label, entries) {
  select.append(new Option(label, ""), ...entries.map(([value, text]) => new Option(text, value)));
}
function ranked(key) {
  const count = new Map();
  for (const a of articles) for (const v of a[key]) count.set(v, (count.get(v) || 0) + 1);
  return [...count].sort((x, y) => y[1] - x[1]).map(([v, n]) => [v, `${v}（${n}）`]);
}
options($("#author"), "執筆者すべて", [...people].map(([id, p]) => [id, `${p.name}（${p.articles.length}）`]));
options($("#area"), "地域すべて", ranked("areas"));
options($("#tag"), "タグすべて", ranked("tags"));

function renderList() {
  const words = $("#q").value.normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean);
  const author = $("#author").value, area = $("#area").value, tag = $("#tag").value;
  const hits = articles.filter((a) => {
    const text = [a.title, a.authorName, ...a.tags, ...a.areas].join(" ").normalize("NFKC").toLowerCase();
    return words.every((w) => text.includes(w)) && (!author || a.author === author) &&
      (!area || a.areas.includes(area)) && (!tag || a.tags.includes(tag));
  });
  $("#count").textContent = `${hits.length}件`;
  $("#cards").replaceChildren(...hits.map((a) => el("article", { className: "card" },
    ...(a.image ? [el("img", { className: "thumb", src: a.image, alt: "", loading: "lazy" })] : []),
    el("div", {},
      el("h2", {}, link(a.url, a.title)),
      el("div", { className: "meta" }, `${a.authorName}・${new Date(a.date).toLocaleDateString("ja-JP")}`),
      ...a.tags.map((t) => link(hashtagUrl(t), `#${t}`, "chip"))))));
}
for (const id of ["q", "author", "area", "tag"]) $(`#${id}`).addEventListener("input", renderList);
$("#reset").addEventListener("click", () => {
  for (const id of ["q", "author", "area", "tag"]) $(`#${id}`).value = "";
  renderList();
});

// ---- つながり図 ----
function peopleGraph() {
  const nodes = new Map([...people].map(([id, p]) => [id, { id, label: p.name, type: "person", size: p.articles.length }]));
  const edges = new Map();
  for (const a of articles) for (const to of a.links) {
    if (!nodes.has(to)) nodes.set(to, { id: to, label: `@${to}`, type: "outside", size: 0 });
    edges.set(`${a.author}>${to}`, { a: a.author, b: to, arrow: true });
  }
  if ($("#shared").checked) {
    const tags = [...people].map(([id, p]) => [id, new Set(p.articles.flatMap((a) => a.tags))]);
    tags.forEach(([a, ta], i) => tags.slice(i + 1).forEach(([b, tb]) => {
      const common = [...ta].filter((t) => tb.has(t));
      if (common.length >= 2) edges.set(`${a}~${b}`, { a, b, common });
    }));
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

function topicGraph() {
  const nodes = new Map(), edges = new Map(), users = new Map();
  for (const a of articles) for (const [type, key] of [["area", "areas"], ["theme", "tags"]]) for (const v of a[key]) {
    // 地域名そのもののタグは地域の丸にまとめる
    if (type === "theme" && a.areas.some((x) => v === x || v === `${x}市` || v === `${x}町`)) continue;
    const id = `${type}:${v}`;
    if (!users.has(id)) users.set(id, { id, label: v, type, set: new Set() });
    users.get(id).set.add(a.author);
  }
  for (const t of users.values()) {
    if (t.type === "theme" && t.set.size < 2 && !$("#all-tags").checked) continue;
    nodes.set(t.id, { ...t, size: t.set.size });
    for (const author of t.set) {
      const p = people.get(author);
      nodes.set(author, { id: author, label: p.name, type: "person", size: p.articles.length });
      edges.set(`${author}>${t.id}`, { a: author, b: t.id });
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

function details(node, edges) {
  if (node.type === "area" || node.type === "theme") {
    const key = node.type === "area" ? "areas" : "tags";
    return [el("h3", { textContent: node.label }),
      el("p", {}, link(hashtagUrl(node.label), `note の #${node.label} を開く →`)),
      articleList(articles.filter((a) => a[key].includes(node.label)))];
  }
  const person = people.get(node.id);
  const shared = edges.filter((e) => e.common && (e.a === node.id || e.b === node.id))
    .map((e) => el("li", {}, `${people.get(e.a === node.id ? e.b : e.a).name}：${e.common.join("、")}`));
  return [el("h3", { textContent: node.label }),
    el("p", {}, link(userUrl(node.id), "note のページを開く →")),
    ...(shared.length ? [el("h4", { textContent: "共通テーマがある人" }), el("ul", {}, ...shared)] : []),
    el("h4", { textContent: person ? "記事" : "この人へのリンクがある記事" }),
    articleList(person ? person.articles : articles.filter((a) => a.links.includes(node.id)))];
}
const articleList = (list) =>
  el("ul", {}, ...list.map((a) => el("li", {}, link(a.url, a.title), `（${a.authorName}）`)));

// 簡単な力学レイアウト（反発＋ばね＋中心への引力）
function layout(nodes, edges, w, h) {
  const byId = new Map(nodes.map((n, i) => {
    const angle = i * 2.4, r = 14 * Math.sqrt(i);
    Object.assign(n, { x: r * Math.cos(angle), y: r * Math.sin(angle) });
    return [n.id, n];
  }));
  for (let step = 0; step < 400; step++) {
    const heat = 12 * (1 - step / 400);
    for (const n of nodes) { n.dx = -n.x * 0.08; n.dy = -n.y * 0.08 * (w / h); }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j], x = a.x - b.x, y = a.y - b.y, f = 2000 / (x * x + y * y + 1);
      a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
    }
    for (const e of edges) {
      const a = byId.get(e.a), b = byId.get(e.b), x = b.x - a.x, y = b.y - a.y;
      const f = (1 - 70 / (Math.hypot(x, y) || 1)) * 0.03;
      a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
    }
    for (const n of nodes) {
      const len = Math.hypot(n.dx, n.dy) || 1, move = Math.min(len, heat);
      n.x += (n.dx / len) * move; n.y += (n.dy / len) * move;
    }
  }
  return byId;
}

function svg(tag, attrs, parent) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.append(node);
  return node;
}

function draw(tab) {
  const root = $(`#${tab} svg`), aside = $(`#${tab} aside`);
  const { nodes, edges } = tab === "people" ? peopleGraph() : topicGraph();
  const w = root.clientWidth, h = root.clientHeight;
  const byId = layout(nodes, edges, w, h);
  root.replaceChildren();
  aside.replaceChildren(el("p", { textContent: "丸を押すと詳しく表示します。" }));
  const marker = svg("marker", { id: `arrow-${tab}`, viewBox: "0 0 10 10", refX: 22, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" }, root);
  svg("path", { d: "M0 0L10 5L0 10z", fill: "#777" }, marker);

  const lines = edges.map((e) => [e, svg("line", { class: e.common ? "edge shared" : "edge", ...(e.arrow && { "marker-end": `url(#arrow-${tab})` }) }, root)]);
  const groups = nodes.map((n) => {
    const g = svg("g", { class: `node ${n.type}`, tabindex: 0 }, root);
    svg("circle", { r: 6 + Math.sqrt(n.size) * 3 }, g);
    svg("text", { "text-anchor": "middle", y: 20 + Math.sqrt(n.size) * 3 }, g).textContent =
      n.label.length > 14 ? `${n.label.slice(0, 13)}…` : n.label;
    return [n, g];
  });
  const place = () => {
    for (const [n, g] of groups) g.setAttribute("transform", `translate(${n.x},${n.y})`);
    for (const [e, line] of lines) {
      const a = byId.get(e.a), b = byId.get(e.b);
      Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }).forEach(([k, v]) => line.setAttribute(k, v));
    }
  };
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
  const box = { x: Math.min(...xs) - 110, y: Math.min(...ys) - 30 };
  box.w = Math.max(...xs) - box.x + 110; box.h = Math.max(...ys) - box.y + 40;
  root.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
  place();
  // 図が縮小表示されても文字が読める大きさを保つ
  root.style.fontSize = `${12 * Math.max(1, box.w / w, box.h / h)}px`;

  const select = (node) => {
    const near = new Set([node.id]);
    for (const e of edges) { if (e.a === node.id) near.add(e.b); if (e.b === node.id) near.add(e.a); }
    for (const [n, g] of groups) g.classList.toggle("dim", !near.has(n.id));
    for (const [e, line] of lines) line.classList.toggle("dim", e.a !== node.id && e.b !== node.id);
    aside.replaceChildren(...details(node, edges));
  };
  for (const [n, g] of groups) {
    g.addEventListener("click", () => select(n));
    g.addEventListener("keydown", (ev) => ev.key === "Enter" && select(n));
    g.addEventListener("pointerdown", (ev) => g.setPointerCapture(ev.pointerId));
    g.addEventListener("pointermove", (ev) => {
      if (!g.hasPointerCapture(ev.pointerId)) return;
      const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(root.getScreenCTM().inverse());
      n.x = p.x; n.y = p.y; place();
    });
  }
}

// ---- タブ ----
let current = "list";
$("#tabs").addEventListener("click", (ev) => {
  const tab = ev.target.dataset.tab;
  if (!tab) return;
  current = tab;
  for (const b of $("#tabs").children) b.classList.toggle("on", b === ev.target);
  for (const main of document.querySelectorAll("main")) main.hidden = main.id !== tab;
  if (tab !== "list") draw(tab);
});
$("#shared").addEventListener("change", () => draw(current));
$("#all-tags").addEventListener("change", () => draw(current));

$("#magazine").href = magazine;
const day = (a) => new Date(a.date).toLocaleDateString("ja-JP");
$("#scope").textContent = `掲載中：${articles.length}記事・${people.size}人（${day(articles.at(-1))}〜${day(articles[0])}）。マガジンのメンバーの記事のうち、取り込んだ分です。`;
renderList();
