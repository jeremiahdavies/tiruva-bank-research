import { readFile } from "node:fs/promises";
import { decodeBankFind, readRecord } from "./bankfind.js";
import type { DataSet, Snapshot } from "./bankfind.js";

function frozenData(value: unknown): DataSet {
  if (!readRecord(value) || !Array.isArray(value.rows) || !readRecord(value.source)
      || typeof value.source.url !== "string" || typeof value.source.retrievedAt !== "string") {
    throw new Error("Invalid frozen fixture.");
  }
  const { url, retrievedAt, index } = value.source;
  return decodeBankFind({ meta: { total: value.total, index: { name: index } },
    data: (value.rows as unknown[]).map(data => ({ data })) }, { url, retrievedAt });
}

export async function loadFixture(name: string): Promise<{ snapshot: Snapshot; certificate: string }> {
  if (!["3389", "58281", "18053", "3510", "sparse"].includes(name)) {
    throw new Error("Available fixtures: 3389, 58281, 18053, 3510, sparse.");
  }
  const raw: unknown = JSON.parse(await readFile(new URL(`../../fixtures/${name}.json`, import.meta.url), "utf8"));
  if (!readRecord(raw)) throw new Error("Invalid fixture envelope.");
  return {
    certificate: name === "sparse" ? "999999999" : name,
    snapshot: { institutions: frozenData(raw.institutions), financials: frozenData(raw.financials), synthetic: raw.synthetic === true },
  };
}
