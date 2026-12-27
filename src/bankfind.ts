import { financialFields } from "./metrics.js";

export type BankFindRow = Readonly<Record<string, unknown>>;

export interface Source {
  readonly url: string;
  readonly retrievedAt: string;
  readonly index?: string;
}

export interface DataSet {
  readonly source: Source;
  readonly rows: readonly BankFindRow[];
  readonly total: number;
}

export interface Snapshot {
  readonly institutions: DataSet;
  readonly financials: DataSet;
  readonly synthetic?: boolean;
}

export class BankFindError extends Error {
  constructor(readonly code: "input" | "transport" | "http" | "response" | "institution", message: string) {
    super(message);
    this.name = "BankFindError";
  }
}

const base = "https://api.fdic.gov/banks/";
const institutionFields = [
  "NAME", "CERT", "CITY", "STALP", "ACTIVE", "FED_RSSD", "REGAGNT",
  "NAMEHCR", "RSSDHCR", "DATEUPDT",
];
const searchLimit = 20;
const nameSeparator = "[^a-z0-9]*";

function namePatterns(phrase: string) {
  // Only letters and numbers from the user enter the FDIC/Lucene expression.
  const words = phrase.match(/[\p{L}\p{N}]+/gu) ?? [];
  let separators = words.length - 1;
  const name = words.map(word => {
    if (!/^[a-z]{2,3}$/i.test(word)) return word;
    separators += word.length - 1;
    return [...word].join("[-.'’]*");
  }).join(nameSeparator);
  // Leading gaps combined with many flexible separators can exceed Lucene's
  // automaton limits. Long phrases still get a normalized starts-with search.
  const leading = separators <= 8 ? "(.*[^a-z0-9])?" : nameSeparator;
  return { broad: `${leading}${name}.*`, exact: `${nameSeparator}${name}${nameSeparator}` };
}

function compactName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function readRecord(value: unknown): value is BankFindRow {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

export function registryId(value: unknown): string | undefined {
  const raw = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : stringValue(value);
  if (!raw || !/^\d{1,10}$/.test(raw)) return undefined;
  return raw.replace(/^0+/, "") || undefined;
}

export interface Institution {
  readonly certificate: string;
  readonly name: string;
  readonly city?: string | undefined;
  readonly state?: string | undefined;
  readonly bankRssd?: string | undefined;
  readonly regulator?: string | undefined;
  readonly updated?: string | undefined;
  readonly topHolder?: { readonly name: string; readonly rssd?: string | undefined };
}

function readInstitution(row: BankFindRow): Institution | undefined {
  const certificate = registryId(row.CERT);
  const name = stringValue(row.NAME);
  if (!certificate || !name || (row.ACTIVE !== 1 && row.ACTIVE !== "1")) return undefined;
  const holderName = stringValue(row.NAMEHCR);
  return {
    certificate, name, city: stringValue(row.CITY), state: stringValue(row.STALP),
    bankRssd: registryId(row.FED_RSSD), regulator: stringValue(row.REGAGNT),
    updated: stringValue(row.DATEUPDT),
    ...(holderName ? { topHolder: { name: holderName, rssd: registryId(row.RSSDHCR) } } : {}),
  };
}

function readCandidates(data: DataSet): Institution[] {
  return data.rows.map(row => {
    const candidate = readInstitution(row);
    if (!candidate) throw new BankFindError("response", "BankFind returned an invalid active-bank candidate.");
    return candidate;
  });
}

function requireCertificate(value: unknown): string {
  const certificate = registryId(value);
  if (!certificate) throw new BankFindError("input", "Supply a positive numeric FDIC certificate.");
  return certificate;
}

export function confirmInstitution(data: DataSet, certificate: string): Institution {
  const id = requireCertificate(certificate);
  const row = data.rows.length === 1 && data.total === 1 ? data.rows[0] : undefined;
  const institution = row ? readInstitution(row) : undefined;
  if (!institution || institution.certificate !== id) {
    throw new BankFindError("institution", `Unable to confirm exactly one active bank for CERT ${id}.`);
  }
  return institution;
}

export interface SearchResults {
  readonly candidates: readonly Institution[];
  readonly total: number;
  readonly truncated: boolean;
  readonly source: Source;
}

export class BankFindClient {
  constructor(
    private readonly request: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async searchActiveBanks(query: string, state?: string): Promise<SearchResults> {
    const phrase = query.trim();
    const region = state?.trim().toUpperCase();
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\s.,&'’()/-]{0,99}$/u.test(phrase)
        || (region !== undefined && !/^[A-Z]{2}$/.test(region))) {
      throw new BankFindError("input", "Supply a bank name or FDIC certificate and an optional two-letter state.");
    }
    if (/^\d+$/.test(phrase)) {
      const certificate = requireCertificate(phrase);
      const data = await this.read("institutions", {
        filters: `CERT:${certificate} AND ACTIVE:1${region ? ` AND STALP:${region}` : ""}`,
        fields: institutionFields.join(","), limit: "2",
      });
      const candidates = data.total === 0 ? [] : [confirmInstitution(data, certificate)];
      return { candidates, total: data.total, truncated: false, source: data.source };
    }
    const search = (pattern: string) => this.read("institutions", {
      filters: `ACTIVE:1 AND NAME:/${pattern}/${region ? ` AND STALP:${region}` : ""}`,
      fields: institutionFields.join(","), limit: String(searchLimit),
    });
    const { broad, exact } = namePatterns(phrase);
    const data = await search(broad);
    const candidates = new Map(readCandidates(data).map(bank => [bank.certificate, bank]));
    const name = compactName(phrase);
    const rank = (bank: Institution) => {
      const candidate = compactName(bank.name);
      if (candidate === name) return 0;
      return candidate.startsWith(name) ? 1 : 2;
    };
    if (data.total > data.rows.length && [...candidates.values()].some(bank => rank(bank) > 0)) {
      // FDIC's first page can omit identical legal names on broad searches.
      const matches = await search(exact);
      if (matches.source.index === data.source.index) {
        for (const bank of readCandidates(matches)) candidates.set(bank.certificate, bank);
      }
    }
    const ranked = [...candidates.values()].sort((a, b) => rank(a) - rank(b)).slice(0, searchLimit);
    return { candidates: ranked, total: data.total, truncated: data.total > ranked.length, source: data.source };
  }

  async loadBank(certificate: string): Promise<Snapshot> {
    const id = requireCertificate(certificate);
    const institutions = await this.read("institutions", {
      filters: `CERT:${id} AND ACTIVE:1`, fields: institutionFields.join(","), limit: "2",
    });
    confirmInstitution(institutions, id);
    const financials = await this.read("financials", {
      filters: `CERT:${id}`, fields: financialFields.join(","), limit: "10",
      sort_by: "REPDTE", sort_order: "DESC",
    });
    return { institutions, financials };
  }

  private async read(endpoint: "institutions" | "financials", query: Record<string, string>): Promise<DataSet> {
    const url = new URL(endpoint, base);
    url.search = new URLSearchParams(query).toString();
    const signal = AbortSignal.timeout(this.timeoutMs);
    let response: Response;
    try {
      response = await this.request(url, { signal, redirect: "manual", headers: { Accept: "application/json" } });
    } catch {
      throw new BankFindError("transport", `BankFind ${endpoint} ${signal.aborted ? "timed out" : "request failed"}.`);
    }
    if (!response.ok) throw new BankFindError("http", `BankFind ${endpoint} returned HTTP ${response.status}.`);
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      if (signal.aborted) throw new BankFindError("transport", `BankFind ${endpoint} timed out.`);
      throw new BankFindError("response", `BankFind ${endpoint} returned invalid JSON.`);
    }
    return decodeBankFind(payload, { url: url.href, retrievedAt: this.clock().toISOString() });
  }
}

export function decodeBankFind(payload: unknown, source: Source): DataSet {
  if (!readRecord(payload) || !readRecord(payload.meta) || !Array.isArray(payload.data)) {
    throw new BankFindError("response", "BankFind response is missing its data envelope.");
  }
  const rows = (payload.data as unknown[]).map(wrapper => {
    if (!readRecord(wrapper) || !readRecord(wrapper.data)) {
      throw new BankFindError("response", "BankFind returned an invalid row wrapper.");
    }
    return wrapper.data;
  });
  const total = numberValue(payload.meta.total);
  if (total === undefined || !Number.isSafeInteger(total) || total < rows.length) {
    throw new BankFindError("response", "BankFind returned an invalid result count.");
  }
  const index = readRecord(payload.meta.index) ? stringValue(payload.meta.index.name) : undefined;
  return { rows, total, source: { ...source, ...(index ? { index } : {}) } };
}
