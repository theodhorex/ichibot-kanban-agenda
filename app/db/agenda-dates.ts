import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fromDb, fromDbWithDate } from "./validate";

const WIDTH = 10;
const CAPACITY = 4096;
const PLACEHOLDER = " ".repeat(WIDTH);
const MIN_RUST_ROWS = 512;

type DateRow = { tanggal: string | null };
type FormatDates = (rows: readonly DateRow[]) => string | null;
type DateExports = {
  memory: WebAssembly.Memory;
  dates_buffer: () => number;
  format_dates: (count: number) => void;
};

let formatter: Promise<FormatDates | null> | undefined;

async function loadFormatter(): Promise<FormatDates | null> {
  try {
    const bytes = await readFile(join(process.cwd(), "native/agenda-dates/agenda-dates.wasm"));
    const { instance } = await WebAssembly.instantiate(bytes);
    const { memory, dates_buffer, format_dates } = instance.exports as DateExports;
    const buffer = Buffer.from(memory.buffer, dates_buffer(), WIDTH * CAPACITY);
    const encoder = new TextEncoder();
    return (rows) => {
      let result = "";
      try {
        // Every row occupies ten bytes. Malformed dates fall back to the original formatter.
        for (let start = 0; start < rows.length; start += CAPACITY) {
          const count = Math.min(CAPACITY, rows.length - start);
          const dates = new Array<string>(count);
          for (let i = 0; i < count; i++) {
            const date = rows[start + i].tanggal;
            dates[i] = date?.length === WIDTH ? date : PLACEHOLDER;
          }
          const batch = dates.join("");
          const { read, written } = encoder.encodeInto(batch, buffer);
          if (read !== batch.length || written !== batch.length) return null;
          format_dates(count);
          result += buffer.toString("ascii", 0, count * WIDTH);
        }
        return result;
      } catch {
        formatter = Promise.resolve(null);
        return null;
      }
    };
  } catch {
    return null;
  }
}

export function getDateFormatter() {
  return formatter ??= loadFormatter();
}

type DbRow = Parameters<typeof fromDb>[0];

export async function readAgendaRows(rows: DbRow[]) {
  const useRust = rows.length >= MIN_RUST_ROWS && process.env.AGENDA_RUST_DISABLED !== "1";
  const format = useRust ? await getDateFormatter() : null;
  const dates = format?.(rows);
  if (dates == null) return rows.map(fromDb);

  return rows.map((row, index) => {
    const offset = index * WIDTH;
    if (dates.charCodeAt(offset) === 0) return fromDb(row);
    return fromDbWithDate(row, dates.slice(offset, offset + WIDTH));
  });
}
