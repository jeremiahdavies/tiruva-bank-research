import { fileURLToPath } from "node:url";

export const analysisPersistence = fileURLToPath(new URL("../.analysis-local/", import.meta.url));
export const analysisBinding = { type: "d1", id: "tiruva-analysis-local" };
