const $ = (id) => document.getElementById(id);
const DAY_MS = 86400000;

// Set the earliest allowed test date to tomorrow
(function setMinDate() {
  const t = new Date();
  t.setDate(t.getDate() + 1);
  $("date").min = toISO(t);
})();

function toISO(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Light / dark theme toggle (initial theme is set by the inline script in <head>)
function applyTheme(theme, save) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  $("themeToggle").setAttribute("aria-pressed", String(dark));
  $("themeLabel").textContent = dark ? "Light mode" : "Dark mode";
  if (save) { try { localStorage.setItem("theme", theme); } catch (e) {} }
}
applyTheme(document.documentElement.dataset.theme || "light", false);
$("themeToggle").addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
});
// Follow the system setting until the person picks a theme themselves
if (window.matchMedia) {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    let saved = null;
    try { saved = localStorage.getItem("theme"); } catch (err) {}
    if (!saved) applyTheme(e.matches ? "dark" : "light", false);
  });
}

// Live labels for the sliders
$("difficulty").addEventListener("input", (e) => ($("diffOut").textContent = e.target.value));
$("confidence").addEventListener("input", (e) => ($("confOut").textContent = e.target.value));

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = readForm();
  const error = validate(input);
  if (error) return showError(error);
  showError("");

  const totalHours = estimateHours(input);
  const days = buildStudyDays(input);
  if (days.length === 0) return showError("No study days fall before your test. Pick more days or a later test date.");

  render(input, totalHours, days);
  if (window.innerWidth <= 820) $("results").scrollIntoView();
});

function readForm() {
  return {
    subject: $("subject").value.trim() || "your test",
    date: $("date").value,
    weight: Number($("weight").value),
    grade: Number($("grade").value),
    topics: Number($("topics").value),
    difficulty: Number($("difficulty").value),
    confidence: Number($("confidence").value),
    others: Number($("others").value) || 0,
    maxHours: Number($("maxHours").value),
    weekdays: [...document.querySelectorAll(".days input:checked")].map((c) => Number(c.value)),
  };
}

function validate(i) {
  if (!i.date) return "Choose your test date.";
  if (!(i.weight >= 1 && i.weight <= 100)) return "Test weight must be between 1 and 100.";
  if (!(i.grade >= 0 && i.grade <= 100)) return "Current grade must be between 0 and 100.";
  if (!(i.topics >= 1)) return "Enter at least 1 chapter or topic.";
  if (!(i.maxHours >= 0.5)) return "Enter at least 0.5 study hours per day.";
  if (i.weekdays.length === 0) return "Select at least one day you can study.";
  const test = new Date(i.date + "T00:00:00");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (test <= today) return "Your test date must be after today.";
  return "";
}

function showError(msg) {
  $("error").textContent = msg;
  $("error").hidden = !msg;
}

/* How many hours should this test take?
   Start with 1.5 hours per topic, then scale it by how much the test matters
   and how much work you personally need. Tweak these numbers to fit your needs. */
function estimateHours(i) {
  const base = i.topics * 1.5;
  const difficulty = 0.7 + i.difficulty * 0.15;            // 0.85 to 1.45
  const confidence = 1.5 - i.confidence * 0.2;             // 1.3 (lost) to 0.5 (solid)
  const weight = Math.min(1.6, 0.6 + i.weight / 50);       // 0.8 to 1.6
  const grade = Math.min(1.3, Math.max(0.8, 1 + (85 - i.grade) / 100)); // lower grade, more time
  const crowded = 1 + Math.min(i.others, 5) * 0.05;        // other deadlines slow you down
  const hours = base * difficulty * confidence * weight * grade * crowded;
  return Math.max(1, Math.round(hours * 2) / 2);
}

// Every day from today until the day before the test that you marked as available
function buildStudyDays(i) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const test = new Date(i.date + "T00:00:00");
  const out = [];
  for (let d = new Date(today); d < test; d = new Date(d.getTime() + DAY_MS)) {
    if (i.weekdays.includes(d.getDay())) out.push(new Date(d));
  }
  return out;
}

function fmt(h) {
  const n = Math.round(h * 4) / 4;
  return `${n % 1 === 0 ? n : n.toFixed(2).replace(/0$/, "")} hr`;
}

function render(i, needed, days) {
  const capacity = days.length * i.maxHours;
  const planned = Math.min(needed, capacity);
  const perDay = planned / days.length;
  const test = new Date(i.date + "T00:00:00");
  const daysLeft = Math.round((test - new Date().setHours(0, 0, 0, 0)) / DAY_MS);

  $("title").textContent = `${i.subject}: ${test.toLocaleDateString(undefined, { month: "long", day: "numeric" })}`;
  $("sTotal").textContent = fmt(needed);
  $("sPer").textContent = fmt(perDay);
  $("sDays").textContent = days.length;

  // Notice: honest feedback about whether the plan is realistic
  const notice = $("notice");
  notice.hidden = false;
  notice.classList.remove("good");
  if (needed > capacity) {
    notice.textContent = `You need about ${fmt(needed)} but can only fit ${fmt(capacity)}. Study the topics you know least first, or add more study days or hours.`;
  } else if (daysLeft <= 2 && needed > 3) {
    notice.textContent = "That’s a tight timeline. Focus on the topics most likely to be on the test.";
  } else if (perDay >= i.maxHours * 0.9) {
    notice.textContent = "This plan uses almost all of your available time. Little room for a missed day.";
  } else {
    notice.classList.add("good");
    notice.textContent = "This plan fits your schedule with room to spare.";
  }

  // Day-by-day list
  const list = $("plan");
  list.replaceChildren();
  days.forEach((d, idx) => {
    const isLast = idx === days.length - 1 && days.length > 1;
    const phase = isLast ? "final" : idx < days.length * 0.6 ? "learn" : "practice";
    const hours = isLast ? Math.min(perDay, i.maxHours) * 0.75 : perDay;
    list.appendChild(dayRow(d, hours, phase, i.maxHours));
  });

  $("empty").hidden = true;
  $("output").hidden = false;
}

const TASKS = {
  learn: ["Learn it", "Read notes and make flashcards for the material you know least."],
  practice: ["Practice", "Quiz yourself from memory and do practice problems."],
  final: ["Final review", "Light review of weak spots, then rest."],
};

function dayRow(date, hours, phase, max) {
  const li = document.createElement("li");
  if (phase === "final") li.className = "final";

  const when = document.createElement("div");
  when.className = "when";
  when.textContent = date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const small = document.createElement("small");
  small.textContent = fmt(hours);
  when.appendChild(small);

  const body = document.createElement("div");
  const bar = document.createElement("div");
  bar.className = "bar";
  const fill = document.createElement("span");
  fill.style.width = Math.max(4, Math.min(100, (hours / max) * 100)) + "%";
  bar.appendChild(fill);
  const task = document.createElement("div");
  task.className = "task";
  const b = document.createElement("b");
  b.textContent = TASKS[phase][0] + ". ";
  task.append(b, TASKS[phase][1]);
  body.append(bar, task);

  li.append(when, body);
  return li;
}
