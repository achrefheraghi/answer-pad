"use strict";
// Answer pad: reads today's questions from the URL #fragment (v1.<base64url JSON>), shows them as text only,
// and builds "digest YYYY-MM-DD:" + one "<n> <verb> [<lane>#<tag>] - <comment>" line per answered item.
// Nothing is sent anywhere: the owner copies the text and pastes it into a Claude session.

const VERBS = ["ok", "hold", "no", "done"];
const COMMENT_CAP = 300;
const MAX_ITEMS = 10;

function decodeFragment(hash) {
  const m = /^#v1\.([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) throw new Error("bad link");
  const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), c => c.charCodeAt(0));
  const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  return validate(data);
}

function isText(v) { return typeof v === "string"; }

function validate(data) {
  if (!data || !isText(data.d) || !/^\d{4}-\d{2}-\d{2}$/.test(data.d)) throw new Error("bad date");
  if (!Array.isArray(data.i) || data.i.length === 0 || data.i.length > MAX_ITEMS) throw new Error("bad items");
  for (const it of data.i) {
    const ok = it && isText(it.id) && /^[\w.-]{1,60}$/.test(it.id) && isText(it.t) && /^[0-9a-f]{4}$/.test(it.t)
      && isText(it.q) && isText(it.r) && isText(it.by);
    if (!ok) throw new Error("bad item");
  }
  return data;
}

// One line, no brackets, trimmed, capped: the pasted line must stay parseable.
function cleanComment(text) {
  return text.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, COMMENT_CAP);
}

function buildText(data, picks) {
  const lines = [];
  data.i.forEach((it, index) => {
    const pick = picks[index];
    if (!pick || !pick.verb) return;
    const comment = cleanComment(pick.comment || "");
    lines.push(`${index + 1} ${pick.verb} [${it.id}#${it.t}]` + (comment ? ` - ${comment}` : ""));
  });
  return lines.length ? `digest ${data.d}:\n` + lines.join("\n") : "";
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderItem(it, index, picks, container) {
  picks[index] = { verb: "", comment: "" };
  const card = el("div", undefined, "item");
  card.append(el("p", `${index + 1}. ${it.q}`, "q"), el("p", `I recommend: ${it.r}. Default on ${it.by}.`, "rec"));
  const row = el("div", undefined, "verbs");
  for (const verb of VERBS) {
    const button = el("button", verb === "ok" ? "OK" : verb[0].toUpperCase() + verb.slice(1));
    button.type = "button";
    button.addEventListener("click", () => {
      picks[index].verb = picks[index].verb === verb ? "" : verb;
      for (const b of row.children) b.classList.toggle("on", b === button && picks[index].verb === verb);
    });
    row.append(button);
  }
  const note = el("textarea");
  note.placeholder = "Comment (optional)";
  note.addEventListener("input", () => { picks[index].comment = note.value; });
  card.append(row, note);
  container.append(card);
}

async function copyText(text, out, status) {
  out.value = text;
  out.hidden = false;
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Copied. Paste it into a Claude session.";
  } catch {
    out.select();
    status.textContent = "Select the text above and copy it by hand.";
  }
}

function main() {
  const error = document.getElementById("error");
  let data;
  try {
    data = decodeFragment(location.hash);
  } catch {
    error.textContent = "Link broken, open the digest email again.";
    error.hidden = false;
    return;
  }
  document.getElementById("title").textContent = `Your move - ${data.d}`;
  const picks = [];
  const container = document.getElementById("items");
  data.i.forEach((it, index) => renderItem(it, index, picks, container));
  const copy = document.getElementById("copy");
  const status = document.getElementById("status");
  copy.hidden = false;
  copy.addEventListener("click", () => {
    const text = buildText(data, picks);
    if (!text) { status.textContent = "Tap OK, Hold, No or Done on at least one item first."; return; }
    copyText(text, document.getElementById("out"), status);
  });
}

if (typeof document !== "undefined") main();
if (typeof module !== "undefined") module.exports = { decodeFragment, buildText, cleanComment };
