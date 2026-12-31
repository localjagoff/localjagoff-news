import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("a fresh briefing replaces the cached default and respects listener choices", () => {
  const context = vm.createContext({});
  const run = (code) => vm.runInContext(code, context);
  run(readFileSync("public/player.js", "utf8"));
  assert.equal(run('editionFor({edition:"Evening"})'), "Evening");
  assert.equal(run('editionFor({edition:"Morning"})'), "Morning");
  run('requestedEdition = "Afternoon"');
  assert.equal(run('editionFor({edition:"Morning"})'), "Afternoon");
  run('selectedRecording = {edition:"Evening"}');
  assert.equal(run('editionFor({edition:"Morning"})'), "Evening");
});
