import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

const [compiled, flag] = process.argv.slice(2);
const { getDateFormatter, readAgendaRows } = await import(pathToFileURL(join(compiled, "db", "agenda-dates.js")));
const { fromDb } = await import(pathToFileURL(join(compiled, "db", "validate.js")));
const wasmPath = "native/agenda-dates/agenda-dates.wasm";
const reference = (rows) => rows.map(fromDb);

function fixtures(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `synthetic-${i}`,
    kegiatan: `Kegiatan contoh ${i}`,
    topic: `Topik ${i % 8}`,
    tanggal: i % 17 === 0 ? null : new Date(Date.UTC(2024, 0, (i * 37) % 1096 + 1)).toISOString().slice(0, 10),
    jam: i % 3 === 0 ? "" : "09:00 s.d 10:00",
    lampiran: i % 3 === 0 ? "[]" : '[{"type":"Undangan","url":"https://example.test"}]',
  }));
}

function testFallback() {
  const fixtureRoot = join(compiled, "module-fixture");
  const check = `
    const assert = require("node:assert/strict");
    const { getDateFormatter, readAgendaRows } = require(process.argv[1]);
    const row = { tanggal: "2024-02-29", lampiran: "[]" };
    (async () => {
      assert.equal(await getDateFormatter(), null);
      const rows = await readAgendaRows(Array(512).fill(row));
      assert.ok(rows.every((row) => row.date === "29/02/2024"));
    })().catch((error) => { console.error(error); process.exitCode = 1; });
  `;
  const run = () => execFileSync(process.execPath, ["-e", check, join(compiled, "db", "agenda-dates.js")], {
    cwd: fixtureRoot,
    env: { ...process.env, AGENDA_RUST_DISABLED: "0" },
  });
  mkdirSync(fixtureRoot);
  run();
  mkdirSync(join(fixtureRoot, "native", "agenda-dates"), { recursive: true });
  writeFileSync(join(fixtureRoot, wasmPath), "invalid Wasm");
  run();
}

async function benchmark(operations, samples) {
  for (let i = 0; i < 30; i++) {
    for (const [, operation] of operations) await operation();
  }

  const times = operations.map(() => []);
  for (let sample = 0; sample < samples; sample++) {
    for (let i = 0; i < operations.length; i++) {
      const index = (i + sample) % operations.length;
      const start = performance.now();
      await operations[index][1]();
      times[index].push(performance.now() - start);
    }
  }
  for (let i = 0; i < operations.length; i++) {
    const sorted = times[i].sort((a, b) => a - b);
    const percentile = (p) => sorted[Math.ceil(sorted.length * p) - 1].toFixed(3);
    console.log(`${operations[i][0]}: p50 ${percentile(0.5)} ms, p95 ${percentile(0.95)} ms`);
  }
}

async function main() {
  delete process.env.AGENDA_RUST_DISABLED;
  const start = performance.now();
  const format = await getDateFormatter();
  const loadMs = performance.now() - start;
  assert.ok(format);
  assert.equal(format([{ tanggal: "2024-02-29" }]), "29/02/2024");

  const legacy = fixtures(4100);
  for (const [i, date] of ["", "0000-00-00", "2026-2-9", "a123-bb-cc", "2026-11--1", "2026-13-39", "0"].entries()) {
    legacy[4093 + i].tanggal = date;
  }
  legacy[4096].lampiran = "broken";
  legacy[4097].lampiran = "{}";
  for (const rows of [[], fixtures(511), fixtures(512), legacy]) {
    assert.deepEqual(await readAgendaRows(rows), reference(rows));
  }
  assert.equal(format([{ tanggal: "2026-11-é1" }]), null);
  legacy[4098].tanggal = "2026-11-é1";
  assert.deepEqual(await readAgendaRows(legacy), reference(legacy));
  process.env.AGENDA_RUST_DISABLED = "1";
  assert.deepEqual(await readAgendaRows(legacy), reference(legacy));
  delete process.env.AGENDA_RUST_DISABLED;
  testFallback();
  console.log("Parity passed: empty, below threshold, batch, chunk boundary, legacy, Unicode, disabled, missing and corrupt Wasm.");

  if (flag !== "--bench") return;
  console.log(`Node ${process.version}, ${statSync(wasmPath).size} bytes, first module load ${loadMs.toFixed(3)} ms`);
  for (const count of [64, 512, 2048, 8192]) {
    const rows = fixtures(count);
    const colors = { "Topik 0": "#112233" };
    console.log(`\n${count} synthetic rows`);
    await benchmark([
      ["Before, row mapping", () => reference(rows)],
      ["After, row mapping", () => readAgendaRows(rows)],
      ["Wasm conversion, including encoding and decoding", () => format(rows)],
      ["Before, mapping + Response.json", () => Response.json({ rows: reference(rows), colors })],
      ["After, mapping + Response.json", async () => Response.json({ rows: await readAgendaRows(rows), colors })],
    ], 100);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
