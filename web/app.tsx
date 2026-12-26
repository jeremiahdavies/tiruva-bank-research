import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Institution, SearchResults } from "../src/bankfind.js";
import type { exampleSummary } from "../src/recorded-examples.js";
import type { BriefResponse } from "../src/worker.js";
import { BriefView } from "./brief-view.js";
import { Icon } from "./icons.js";
import { initialWorkspace, readBriefSession, saveBriefSession } from "./brief-session.js";
import type { BriefWorkspace } from "./brief-session.js";

const examples = [
  { name: "PointBank", cert: "3389", location: "Pilot Point, TX" },
  { name: "American Riviera Bank", cert: "58281", location: "Santa Barbara, CA" },
  { name: "Bank of Hawaii", cert: "18053", location: "Honolulu, HI" },
  { name: "Bank of America, N.A.", cert: "3510", location: "Charlotte, NC" },
];
const regions = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS FM GU MH MP PR PW VI".split(" ");
const regionNames = new Intl.DisplayNames("en-US", { type: "region" });
const usNames: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

type SearchState =
  | { kind: "idle" | "loading" }
  | { kind: "results"; data: SearchResults; query: string }
  | { kind: "error"; message: string };

type BriefState =
  | { kind: "idle" }
  | { kind: "loading"; bank: Institution }
  | { kind: "error"; bank: Institution; message: string; recorded?: boolean }
  | { kind: "ready"; data: BriefResponse };

async function requestJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const unavailable = "The research service could not be reached. Try again.";
  const response = await fetch(path, { signal, headers: { Accept: "application/json" } })
    .catch(() => { throw new Error(unavailable); });
  const payload: unknown = await response.json().catch(() => undefined);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error(unavailable);
  if (!response.ok) {
    const failure = payload as { error?: { message?: unknown } };
    throw new Error(typeof failure.error?.message === "string" ? failure.error.message : unavailable);
  }
  return payload as T;
}

function location(bank: Institution) {
  return [bank.city, bank.state].filter(Boolean).join(", ");
}

const financialTables = () => document.querySelectorAll<HTMLElement>(".financial-group[id] .table-scroll");

export function App() {
  const [recordedExamples, setRecordedExamples] = useState<ReturnType<typeof exampleSummary>[]>([]);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [search, setSearch] = useState<SearchState>({ kind: "idle" });
  const [saved] = useState(readBriefSession);
  const restore = useRef(saved);
  const [workspace, setWorkspace] = useState<BriefWorkspace>(saved ? { engagement: saved.engagement, evidence: saved.evidence } : initialWorkspace);
  const [brief, setBrief] = useState<BriefState>(saved ? { kind: "loading", bank: saved.bank } : { kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [focusSearch, setFocusSearch] = useState(false);

  useEffect(() => {
    if (saved) void confirm(saved.bank, saved.recorded, true);
    else saveBriefSession();
    return () => pending.current?.abort();
  }, [saved]);
  useEffect(() => {
    const controller = new AbortController();
    void requestJson<{ examples: ReturnType<typeof exampleSummary>[] }>("/api/examples", controller.signal).then(data => {
      if (!controller.signal.aborted && Array.isArray(data.examples)) setRecordedExamples(data.examples);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useLayoutEffect(() => {
    if (brief.kind !== "ready" && !focusSearch) return;
    const position = restore.current;
    if (position && brief.kind === "ready") {
      for (const table of financialTables()) {
        const id = table.closest("section")?.id;
        const offset = id ? position.tables[id] : undefined;
        if (typeof offset === "number" && Number.isFinite(offset)) table.scrollLeft = offset;
      }
      window.scrollTo({ top: position.scroll, behavior: "instant" });
      restore.current = undefined;
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    heading.current?.focus({ preventScroll: true });
    setFocusSearch(false);
  }, [brief.kind, focusSearch]);

  useEffect(() => {
    if (brief.kind !== "ready") return;
    const { certificate, name } = brief.data.institution;
    const savePosition = () => {
      const tables = Object.fromEntries([...financialTables()].flatMap(table => {
        const id = table.closest("section")?.id;
        return id && table.scrollLeft ? [[id, table.scrollLeft]] : [];
      }));
      saveBriefSession({
        ...workspace, bank: { certificate, name }, recorded: brief.data.meetingPrepMode === "recorded",
        scroll: window.scrollY, tables,
      });
    };
    window.addEventListener("pagehide", savePosition);
    return () => window.removeEventListener("pagehide", savePosition);
  }, [brief, workspace]);

  function clearSession() {
    restore.current = undefined;
    setWorkspace(initialWorkspace);
    saveBriefSession();
  }

  function startRequest() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    return controller.signal;
  }

  async function find(value: string, state: string) {
    const signal = startRequest();
    clearSession();
    const term = value.trim();
    setBrief({ kind: "idle" });
    if (!term) {
      setSearch({ kind: "error", message: "Enter a bank name or FDIC certificate number." });
      return;
    }
    setSearch({ kind: "loading" });
    try {
      const params = new URLSearchParams({ q: term });
      if (state) params.set("state", state);
      const data = await requestJson<SearchResults>(`/api/banks?${params}`, signal);
      if (!signal.aborted) setSearch({ kind: "results", data, query: term });
    } catch (error) {
      if (!signal.aborted) setSearch({ kind: "error", message: error instanceof Error ? error.message : "Search failed." });
    }
  }

  async function confirm(bank: Institution, recorded = false, resume = false) {
    if (!resume) clearSession();
    const signal = startRequest();
    setBrief({ kind: "loading", bank });
    try {
      const route = recorded ? "examples" : "brief";
      const data = await requestJson<BriefResponse>(`/api/${route}?cert=${encodeURIComponent(bank.certificate)}`, signal);
      if (data.institution.certificate !== bank.certificate || recorded !== (data.meetingPrepMode === "recorded")) {
        throw new Error("The returned brief does not match the requested institution or source.");
      }
      if (!signal.aborted) setBrief({ kind: "ready", data });
    } catch (error) {
      if (!signal.aborted) setBrief({ kind: "error", bank, recorded, message: error instanceof Error ? error.message : "Brief failed to load." });
    }
  }

  async function refreshBrief(previous: BriefResponse, signal: AbortSignal) {
    const certificate = previous.institution.certificate;
    const refreshed = await requestJson<BriefResponse>(`/api/brief?cert=${encodeURIComponent(certificate)}`, signal);
    if (refreshed.institution.certificate !== certificate) throw new Error("Refresh returned a different institution");
    if (!signal.aborted) {
      setBrief(current => current.kind === "ready" && current.data === previous ? { kind: "ready", data: refreshed } : current);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void find(query, region);
  }

  function changeFilters() {
    pending.current?.abort();
    clearSession();
    setSearch({ kind: "idle" });
    setBrief({ kind: "idle" });
  }

  function back() {
    pending.current?.abort();
    clearSession();
    setBrief({ kind: "idle" });
    setFocusSearch(true);
  }

  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="topbar">
      <div className="page-width topbar-inner">
        <div className="brand"><span className="brand-mark"><Icon name="bank" size={21} /></span>Tiruva Bank Research</div>
        <a className="header-link" href="https://banks.data.fdic.gov/bankfind-suite/bankfind" target="_blank" rel="noreferrer">
          FDIC BankFind <Icon name="external" size={15} />
        </a>
      </div>
    </header>
    <main id="main" className="page-width">
      {brief.kind === "ready" ? <BriefView brief={brief.data} onBack={back} onRefresh={signal => refreshBrief(brief.data, signal)} headingRef={heading} workspace={workspace} onWorkspaceChange={setWorkspace} /> :
        <div className="search-page">
          <div className="page-intro">
            <h1 ref={heading} tabIndex={-1}>Find an institution</h1>
            <p>Search active FDIC-insured banks and review five quarters of regulatory financials.</p>
          </div>
          <div className="search-layout">
            <section className="search-panel" aria-labelledby="search-title">
              <div className="panel-heading"><h2 id="search-title">Bank search</h2></div>
              <form onSubmit={onSubmit}>
                <div className="form-fields">
                  <div className="field query-field">
                    <label htmlFor="query">Bank name or FDIC certificate</label>
                    <div className="input-wrap"><Icon name="search" />
                      <input id="query" placeholder="e.g. PointBank or 3389" value={query} maxLength={100}
                        onChange={event => { setQuery(event.target.value); changeFilters(); }} />
                    </div>
                  </div>
                  <div className="field state-field">
                    <label htmlFor="region">State or territory</label>
                    <div className="select-wrap">
                      <select id="region" value={region}
                        onChange={event => { setRegion(event.target.value); changeFilters(); }}>
                        <option value="">All locations</option>
                        {regions.map(code => <option key={code} value={code}>{usNames[code] ?? regionNames.of(code)}</option>)}
                      </select>
                      <Icon name="chevron" size={15} />
                    </div>
                  </div>
                  <button className="button primary" type="submit" disabled={search.kind === "loading"}>
                    {search.kind === "loading" ? "Searching…" : "Search"} <Icon name="right" size={16} />
                  </button>
                </div>
              </form>
              <div className="search-results" aria-busy={search.kind === "loading"}>
                {search.kind === "idle" && <p className="search-hint">A certificate number identifies a specific bank. Use the state filter to narrow name matches.</p>}
                {search.kind === "loading" && <p className="notice" role="status">Searching BankFind…</p>}
                {search.kind === "error" && <p className="notice error" role="alert">{search.message}</p>}
                {search.kind === "results" && <>
                  {search.data.total === 0 ? <div className="notice" role="status">
                    <strong>No active banks found.</strong> Try a different name, certificate, or location.
                  </div> : <>
                    <div className="results-heading" role="status">
                      <h3>{search.data.total} {search.data.total === 1 ? "match" : "matches"} for “{search.query}”</h3>
                      <p>{search.data.truncated ? `Showing ${search.data.candidates.length}. Refine by state or certificate.` :
                        search.data.total > 1 ? "Select the bank you want to research." : "Confirm the institution to open its brief."}</p>
                    </div>
                    <ul className="candidate-list">
                      {search.data.candidates.map(bank => <li key={bank.certificate}>
                        <div><strong>{bank.name}</strong>
                          <span className="muted candidate-meta">{location(bank)}{location(bank) ? " · " : ""}FDIC CERT {bank.certificate}</span>
                        </div>
                        <button className="button secondary" onClick={() => void confirm(bank)}
                          disabled={brief.kind === "loading"} aria-label={`Confirm ${bank.name}, certificate ${bank.certificate}`}>
                          Confirm <Icon name="right" size={15} />
                        </button>
                      </li>)}
                    </ul>
                  </>}
                </>}
              </div>
              {brief.kind === "loading" && <p className="notice" role="status">Loading the factual brief for {brief.bank.name}…</p>}
              {brief.kind === "error" && <div className="notice error" role="alert">
                <span>{brief.message}</span>
                <button className="button secondary" onClick={() => void confirm(brief.bank, brief.recorded, restore.current?.bank.certificate === brief.bank.certificate)}>Retry brief</button>
              </div>}
            </section>
            <aside className="example-panel" aria-labelledby="examples-title">
              <h2 id="examples-title">Example institutions</h2>
              <ul>
                {examples.map(bank => <li key={bank.cert}>
                  <button onClick={() => { setQuery(bank.cert); setRegion(""); void find(bank.cert, ""); }}
                    aria-label={`Look up ${bank.name}`}>
                    <span><strong>{bank.name}</strong><small>{bank.location} · {bank.cert}</small></span>
                    <Icon name="right" size={16} />
                  </button>
                </li>)}
              </ul>
              {recordedExamples.length > 0 && <>
                <h2 className="recorded-search-heading">Reviewed AI examples</h2>
                <ul>{recordedExamples.map(example => <li key={example.certificate}>
                  <button onClick={() => void confirm({ certificate: example.certificate, name: example.name }, true)}
                    aria-label={`Open recorded ${example.name} example`}>
                    <span><strong>{example.name}</strong><small>Frozen public data · {example.reportingDate}</small></span>
                    <Icon name="right" size={16} />
                  </button>
                </li>)}</ul>
              </>}
            </aside>
          </div>
        </div>}
      <footer className="page-footer">
        <span>Tiruva Bank Research</span>
        <span>Public regulatory data from the FDIC</span>
      </footer>
    </main>
  </>;
}
