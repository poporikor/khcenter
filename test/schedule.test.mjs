import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/schedule.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-schedule-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const {
  buildOccurrences,
  isDateOnly,
  isTimeOnly,
  monthGridDates,
  startOfWeek,
  nextMonthStart,
  weeklyOccurrenceDates,
  validateScheduleInput,
  WEEKDAYS,
  WEEKDAY_ORDER_MONDAY_FIRST,
  weekdayLabel,
} = await import(pathToFileURL(compiled).href);

const valid = {
  clientId: "11111111-1111-4111-8111-111111111111",
  staffId: "22222222-2222-4222-8222-222222222222",
  room: "1층 언어실",
  date: "2026-12-05",
  startTime: "10:00",
  durationMinutes: 40,
  repeat: "weekly",
  weekdays: [6],
  until: "2026-12-19",
};

test("weekly occurrences include matching weekdays from start through until", () => {
  assert.deepEqual(weeklyOccurrenceDates("2026-12-01", [1, 3], "2026-12-10"), [
    "2026-12-02",
    "2026-12-07",
    "2026-12-09",
  ]);
  assert.deepEqual(weeklyOccurrenceDates("2026-12-01", [], "2026-12-10"), []);
  assert.deepEqual(weeklyOccurrenceDates("2026-12-10", [1], "2026-12-01"), []);
});

test("occurrences are built in Asia/Seoul time", () => {
  const occurrences = buildOccurrences(valid);
  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.date),
    ["2026-12-05", "2026-12-12", "2026-12-19"],
  );
  assert.equal(occurrences[0].startAt.toISOString(), "2026-12-05T01:00:00.000Z");
  assert.equal(occurrences[0].endAt.toISOString(), "2026-12-05T01:40:00.000Z");
  assert.equal(occurrences[1].startAt.toISOString(), "2026-12-12T01:00:00.000Z");
});

test("single session repeats only once", () => {
  const occurrences = buildOccurrences({ ...valid, repeat: "single", weekdays: [] });
  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0].date, "2026-12-05");
});

test("date, time and week boundaries are ISO date keys", () => {
  assert.equal(isDateOnly("2026-12-05"), true);
  assert.equal(isDateOnly("2026-02-30"), false);
  assert.equal(isTimeOnly("09:30"), true);
  assert.equal(isTimeOnly("24:00"), false);
  assert.equal(startOfWeek("2026-12-05"), "2026-11-30");
  assert.equal(nextMonthStart("2026-12-05"), "2027-01-01");
});

test("month grid is Monday-first and every cell matches its weekday header", () => {
  const headers = WEEKDAY_ORDER_MONDAY_FIRST.map((weekday) => WEEKDAYS[weekday].label);
  assert.equal(headers.join(""), "월화수목금토일");

  const grid = monthGridDates("2026-12-05");
  assert.equal(grid[0], "2026-11-30");
  assert.equal(grid[0] && weekdayLabel(grid[0]), "월");
  assert.equal(grid.at(-1), "2027-01-03");
  assert.equal(grid.at(-1) && weekdayLabel(grid.at(-1)), "일");

  assert.equal(grid[5], "2026-12-05");
  assert.equal(weekdayLabel("2026-12-05"), "토");
  assert.equal(WEEKDAY_ORDER_MONDAY_FIRST[5], 6);

  grid.forEach((date, index) => {
    assert.equal(weekdayLabel(date), headers[index % 7], `${date} sits under ${headers[index % 7]}`);
  });
});

test("validation rejects missing fields and bad recurrence", () => {
  assert.deepEqual(validateScheduleInput(valid), {});

  const errors = validateScheduleInput({
    ...valid,
    clientId: "",
    staffId: "nope",
    date: "2026-02-30",
    startTime: "25:00",
    durationMinutes: 5,
    weekdays: [],
    until: "2026-12-01",
  });
  assert.ok(errors.clientId);
  assert.ok(errors.staffId);
  assert.ok(errors.date);
  assert.ok(errors.startTime);
  assert.ok(errors.durationMinutes);
  assert.ok(errors.weekdays);

  assert.ok(
    validateScheduleInput({ ...valid, weekdays: [0], date: "2026-12-01", until: "2026-12-03" })
      .weekdays,
  );
  assert.ok(
    validateScheduleInput({ ...valid, makeupForId: "not-a-uuid" }).form,
  );
});
