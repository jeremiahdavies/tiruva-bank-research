import { BankFindClient } from "./bankfind.js";
import { buildBrief } from "./brief.js";
import { loadFixture } from "./fixtures.js";
import { renderBrief } from "./render.js";

async function main(args: string[]): Promise<void> {
  const [mode, identifier] = args;
  if (args.length !== 2 || !identifier || (mode !== "--fixture" && mode !== "--live")) {
    throw new Error("Usage: npm run --silent brief -- --fixture 3389 | --live 3389");
  }
  const { snapshot, certificate } = mode === "--fixture"
    ? await loadFixture(identifier)
    : { snapshot: await new BankFindClient().loadBank(identifier), certificate: identifier };
  process.stdout.write(renderBrief(buildBrief(snapshot, certificate)));
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unable to generate brief.");
  process.exitCode = 1;
});
