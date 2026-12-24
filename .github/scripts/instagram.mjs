// Copies the newest Instagram posts into a folder: feed.json plus one picture each.
// Usage: INSTAGRAM_TOKEN=… node instagram.mjs <folder>
import { readFile, writeFile, readdir, rm, access } from "node:fs/promises";
import { join } from "node:path";

const folder = process.argv[2], token = process.env.INSTAGRAM_TOKEN, HOW_MANY = 48;
if (!folder || !token) { console.error("Needs a folder and INSTAGRAM_TOKEN."); process.exit(1); }

const FIELDS = ["id", "media_type", "media_url", "thumbnail_url", "permalink", "timestamp"];
async function ask(fields) {
  const query = new URLSearchParams({ fields: fields.join(","), limit: HOW_MANY, access_token: token });
  const reply = await fetch(`https://graph.instagram.com/v27.0/me/media?${query}`);
  const body = await reply.json().catch(() => ({}));
  return { ok: reply.ok, status: reply.status, body };
}
// captions and descriptions are extras: carry on without them if refused
let reply = await ask([...FIELDS, "caption", "alt_text"]);
if (!reply.ok) reply = await ask(FIELDS);
if (!reply.ok) { console.error(`Instagram said ${reply.status}: ${reply.body.error?.message ?? "no reason given"}`); process.exit(1); }

const exists = (path) => access(path).then(() => true, () => false);
const posts = [];
for (const m of (reply.body.data ?? []).slice(0, HOW_MANY)) {
  const source = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url;
  if (!source || !/^\d+$/.test(m.id)) continue;
  const image = `${m.id}.jpg`;
  if (!(await exists(join(folder, image)))) {
    const picture = await fetch(source);
    if (!picture.ok || !picture.headers.get("content-type")?.startsWith("image/")) continue;
    await writeFile(join(folder, image), Buffer.from(await picture.arrayBuffer()));
  }
  posts.push({ id: m.id, image, link: m.permalink, date: m.timestamp, video: m.media_type === "VIDEO", caption: m.caption ?? "", alt: m.alt_text ?? "" });
}
if (!posts.length) { console.error("No posts came back, so the last feed stays as it is."); process.exit(1); }

const keep = new Set(posts.map((p) => p.image));
for (const f of await readdir(folder)) if (f.endsWith(".jpg") && !keep.has(f)) await rm(join(folder, f));
const next = JSON.stringify({ posts }, null, 1);
const before = await readFile(join(folder, "feed.json"), "utf8").catch(() => "");
if (next !== before) await writeFile(join(folder, "feed.json"), next);
console.log(`${posts.length} posts${next === before ? ", nothing new" : ", updated"}`);
