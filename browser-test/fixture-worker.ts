import { BankFindError, confirmInstitution, registryId } from "../src/bankfind.js";
import type { Institution, Snapshot } from "../src/bankfind.js";
import { mockMeeting } from "./mock-meeting.js";
import { createApi } from "../src/worker.js";
import point from "../fixtures/3389.json";
import hawaii from "../fixtures/18053.json";
import america from "../fixtures/3510.json";
import riviera from "../fixtures/58281.json";
import sparse from "../fixtures/sparse.json";

const snapshots = new Map<string, Snapshot>([
  ["3389", point], ["18053", hawaii], ["3510", america], ["58281", riviera], ["999999999", sparse],
]);
const institutions = [...snapshots].map(([certificate, snapshot]) => confirmInstitution(snapshot.institutions, certificate));
const ambiguous: Institution[] = [
  { certificate: "12149", name: "First State Bank", city: "Irvington", state: "KY" },
  { certificate: "1218", name: "First State Bank", city: "Spearman", state: "TX" },
];

export default createApi({
  async searchActiveBanks(query, state) {
    const term = query.trim().toLowerCase();
    const candidates = term ? [...institutions, ...ambiguous].filter(bank =>
      (!state || state === bank.state) && (/^\d+$/.test(term) ? bank.certificate === registryId(term) : bank.name.toLowerCase().includes(term)),
    ) : [];
    return { candidates, total: candidates.length, truncated: false, source: point.institutions.source };
  },
  async loadBank(certificate) {
    const snapshot = snapshots.get(registryId(certificate) ?? "");
    if (!snapshot) throw new BankFindError("institution", "This institution has no frozen brief.");
    return snapshot;
  },
}, mockMeeting);
