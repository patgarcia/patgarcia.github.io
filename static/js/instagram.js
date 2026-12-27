/*
  The newest Instagram posts, for the pieces of the shattered stone.

  A scheduled job (.github/workflows/instagram.yml) keeps feed.json and its
  pictures on the "instagram-feed" branch. This reads them when the stone
  shatters and looks again every few minutes while the page is open.
*/
window.createFeed = (tools) => {
  "use strict";
  const { calm, onNews } = tools;
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const HOME = local ? "./source_media/instagram/" : "https://raw.githubusercontent.com/patgarcia/patgarcia.github.io/instagram-feed/";
  const card = document.querySelector("#post"), img = card.querySelector("img"), hint = document.querySelector("#workshop [data-hint]");
  const caption = card.querySelector(".caption"), when = card.querySelector(".when"), link = card.querySelector("a");
  const day = new Intl.DateTimeFormat("en", { dateStyle: "long" });
  const api = { ready: false };
  let posts = [], at = 0, asked = -1e9, origin = null;

  api.refresh = async () => {
    if (performance.now() - asked < 60000) return;
    asked = performance.now();
    try {
      const reply = await fetch(HOME + "feed.json", { cache: "no-cache" });
      if (!reply.ok) return;
      const next = (await reply.json()).posts.filter((p) => /^[\w-]+\.(jpg|webp)$/.test(p.image) && String(p.link).startsWith("https://www.instagram.com/"));
      if (!next.length) return;
      const news = posts.length && next[0].id !== posts[0].id;
      posts = next;
      api.ready = true;
      hint.textContent = "Tap a piece to see a photo from my Instagram.";
      if (news) onNews();
    } catch (e) { /* offline, or no feed yet: pieces can still be marked */ }
  };
  setInterval(() => { if (api.ready && !document.hidden) api.refresh(); }, 5 * 60000);

  function show(i) {
    at = ((i % posts.length) + posts.length) % posts.length;
    const p = posts[at];
    img.src = HOME + p.image;
    img.alt = p.alt || "Photo from Instagram";
    caption.textContent = p.caption;
    when.textContent = day.format(new Date(p.date.replace(/\+0000$/, "Z")));
    link.href = p.link;
    link.textContent = p.video ? "Watch on Instagram" : "Open on Instagram";
    new Image().src = HOME + posts[(at + 1) % posts.length].image;
  }

  // The card grows out of the tapped triangle, and folds back into it.
  function fold(backwards) {
    const box = card.getBoundingClientRect(), xs = [origin[0], origin[2], origin[4]], ys = [origin[1], origin[3], origin[5]];
    const l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l || 1, h = Math.max(...ys) - t || 1;
    const c = xs.map((x, k) => [((x - l) / w) * 100, ((ys[k] - t) / h) * 100]);
    // start from the triangle's own order, so corners open without crossing
    const mid = [(c[0][0] + c[1][0] + c[2][0]) / 3, (c[0][1] + c[1][1] + c[2][1]) / 3];
    c.sort((a, b) => Math.atan2(a[1] - mid[1], a[0] - mid[0]) - Math.atan2(b[1] - mid[1], b[0] - mid[0]));
    const poly = (pts) => `polygon(${pts.map((p) => `${p[0]}% ${p[1]}%`).join(",")})`;
    const small = { transform: `translate(${l + w / 2 - box.left - box.width / 2}px, ${t + h / 2 - box.top - box.height / 2}px) scale(${w / box.width}, ${h / box.height})`, clipPath: poly([c[0], c[1], c[2], c[2]]) };
    const full = { transform: "none", clipPath: poly([[0, 0], [100, 0], [100, 100], [0, 100]]) };
    return card.animate(backwards ? [full, small] : [small, full], { duration: backwards ? 260 : 520, easing: backwards ? "ease-in" : "cubic-bezier(0.2, 0.9, 0.2, 1)" });
  }
  api.open = (piece, triangle) => {
    origin = triangle;
    show(piece);
    card.showModal();
    if (!calm.matches) fold(false);
  };
  let closing = false;
  async function close() {
    if (closing || !card.open) return;
    closing = true;
    if (!calm.matches) await fold(true).finished.catch(() => {});
    card.close();
    closing = false;
  }
  // True if there was a photo to close.
  api.close = () => { const was = card.open; close(); return was; };
  card.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  card.addEventListener("click", (e) => {
    const go = e.target.dataset.go;
    if (e.target === card || go === "close") close();
    else if (go) show(at + Number(go));
  });
  card.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) { e.preventDefault(); show(at + step); }
  });
  return api;
};
