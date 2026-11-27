import test from "node:test";
import assert from "node:assert/strict";
import { buildSlots, validateBooking } from "../lib/slots.js";

test("creates 30-minute slots within court opening hours", () => {
  assert.deepEqual(buildSlots(360, 450), [360, 390, 420]);
});

test("accepts unique consecutive slots on an actual future date", () => {
  const result = validateBooking({
    date: "2030-06-02",
    starts: [360, 390],
    openMinute: 360,
    closeMinute: 1320,
    now: new Date("2030-06-01T00:00:00Z"),
  });
  assert.deepEqual(result, [360, 390]);
});

test("rejects duplicate, misaligned, out-of-hours and invalid date input", () => {
  const base = {
    date: "2030-06-02",
    openMinute: 360,
    closeMinute: 1320,
    now: new Date("2030-06-01T00:00:00Z"),
  };
  for (const starts of [[360, 360], [365], [330], [1320], []]) {
    assert.throws(() => validateBooking({ ...base, starts }));
  }
  assert.throws(() =>
    validateBooking({ ...base, date: "2030-02-30", starts: [360] }),
  );
});

test("rejects a slot in the past using Vietnam time", () => {
  assert.throws(() =>
    validateBooking({
      date: "2030-06-02",
      starts: [420],
      openMinute: 360,
      closeMinute: 1320,
      now: new Date("2030-06-02T01:00:00Z"),
    }),
  );
});
