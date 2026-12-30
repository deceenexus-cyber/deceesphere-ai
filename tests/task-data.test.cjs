const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("script.js", "utf8");
const start = source.indexOf("function normalizeTasks(items) {");
const end = source.indexOf("\n}\n", start) + 2;
assert.ok(start >= 0 && end > start, "normalizeTasks must exist in script.js");
const normalizeTasks = vm.runInNewContext("(function () { const MAX_LOCAL_TASKS = 100; return " + source.slice(start, end) + "; })()");

test("rejects malformed task records", () => {
  assert.equal(JSON.stringify(normalizeTasks([null, {}, { id: "x", title: " " }, { id: "y", title: "Valid", completed: "no" }])), "[]");
});

test("keeps valid task fields and normalizes invalid dates", () => {
  const tasks = normalizeTasks([{ id: "a", title: "  Revise Physics  ", completed: false, dueAt: "not-a-date", notified: 0, createdAt: "2026-12-30T08:00:00.000Z" }]);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, "Revise Physics");
  assert.equal(tasks[0].dueAt, null);
  assert.equal(tasks[0].notified, false);
  assert.equal(tasks[0].createdAt, "2026-12-30T08:00:00.000Z");
});

test("bounds task count and title length", () => {
  const input = Array.from({ length: 105 }, (_, i) => ({ id: String(i), title: "T".repeat(250), completed: false }));
  const tasks = normalizeTasks(input);
  assert.equal(tasks.length, 100);
  assert.equal(tasks[0].title.length, 180);
});
