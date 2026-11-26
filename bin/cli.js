#!/usr/bin/env node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { craftRelease } from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(__dirname, "../package.json"), "utf8"));

function printHelp() {
  console.log(`
kyouz-release-crafter v${pkg.version}
Plugin Git e CLI para gerar CHANGELOG.md e resumos de release (time e clientes).

USO:
  kyouz-release-crafter [opções]
  git release-crafter [opções]

OPÇÕES:
  -r, --repo <caminho>          Caminho do repositório Git (padrão: diretório atual)
  -f, --from <ref>              Tag ou commit inicial (padrão: última tag)
  -t, --to <ref>                Tag, branch ou commit final (padrão: HEAD)
  -v, --release <versão>        Versão do release, ex: v1.4.0 (padrão: SemVer sugerido)
  -p, --provider <tipo>         auto | github | gitlab (padrão: auto pelo origin)
      --remote <nome>           Nome do remote Git (padrão: origin)
  -l, --lang <idioma>           pt | en (padrão: pt)
  -a, --audience <público>      both | team | client (padrão: both)
  -c, --changelog <arquivo>     Caminho do CHANGELOG.md (padrão: CHANGELOG.md)
  -s, --summary-out <arquivo>   Arquivo de resumo técnico/cliente (padrão: RELEASE_SUMMARY.md)
      --no-summary-file         Não salva RELEASE_SUMMARY.md em disco
      --include-merges          Inclui commits de merge na listagem
      --no-chores               Omite commits de manutenção/CI/build no CHANGELOG
      --dry-run                 Simula e imprime saída sem gravar arquivos
      --json                    Imprime resultado estruturado em JSON
  -V, --version                 Mostra a versão da CLI
  -h, --help                    Mostra esta ajuda

EXEMPLOS:
  git release-crafter
  kyouz-release-crafter --from v1.2.0 --to main --release v1.3.0
  kyouz-release-crafter --provider gitlab --audience client --dry-run
`.trim());
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        repo: { type: "string", short: "r" },
        from: { type: "string", short: "f" },
        to: { type: "string", short: "t" },
        release: { type: "string", short: "v" },
        provider: { type: "string", short: "p", default: "auto" },
        remote: { type: "string", default: "origin" },
        lang: { type: "string", short: "l", default: "pt" },
        audience: { type: "string", short: "a", default: "both" },
        changelog: { type: "string", short: "c", default: "CHANGELOG.md" },
        "summary-out": { type: "string", short: "s", default: "RELEASE_SUMMARY.md" },
        "no-summary-file": { type: "boolean", default: false },
        "include-merges": { type: "boolean", default: false },
        "no-chores": { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        version: { type: "boolean", short: "V", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (err) {
    console.error(`Erro nos argumentos: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const { values } = parsed;

  if (values.help) {
    printHelp();
    return;
  }

  if (values.version) {
    console.log(pkg.version);
    return;
  }

  const validProviders = new Set(["auto", "github", "gitlab"]);
  if (!validProviders.has(values.provider)) {
    console.error(`Provider inválido "${values.provider}". Use: auto, github ou gitlab.`);
    process.exitCode = 1;
    return;
  }

  const validLangs = new Set(["pt", "en"]);
  if (!validLangs.has(values.lang)) {
    console.error(`Idioma inválido "${values.lang}". Use: pt ou en.`);
    process.exitCode = 1;
    return;
  }

  const validAudiences = new Set(["both", "team", "client"]);
  if (!validAudiences.has(values.audience)) {
    console.error(`Audience inválida "${values.audience}". Use: both, team ou client.`);
    process.exitCode = 1;
    return;
  }

  try {
    const result = await craftRelease({
      repoPath: values.repo,
      from: values.from,
      to: values.to,
      versionTag: values.release,
      provider: values.provider,
      remoteName: values.remote,
      lang: values.lang,
      audience: values.audience,
      changelogPath: values.changelog,
      summaryOut: values["summary-out"],
      writeSummary: !values["no-summary-file"],
      includeMerges: values["include-merges"],
      includeChores: !values["no-chores"],
      dryRun: values["dry-run"],
    });

    if (values.json) {
      console.log(
        JSON.stringify(
          {
            version: result.version,
            suggestedBump: result.suggestedBump,
            range: result.fromRef ? `${result.fromRef}..${result.toRef}` : result.toRef,
            remote: result.remote,
            commitsAnalyzed: result.grouped.total,
            counts: {
              breaking: result.grouped.groups.breaking.length,
              feat: result.grouped.groups.feat.length,
              fix: result.grouped.groups.fix.length,
              security: result.grouped.groups.security.length,
              perf: result.grouped.groups.perf.length,
              refactor: result.grouped.groups.refactor.length,
              docs: result.grouped.groups.docs.length,
              maintenance: result.grouped.groups.maintenance.length,
            },
            changelogPath: result.changelogPath,
            summaryPath: values["no-summary-file"] ? null : result.summaryPath,
            dryRun: result.dryRun,
            releaseSection: result.releaseSection,
            summaryDocument: result.summaryDocument,
          },
          null,
          2,
        ),
      );
      return;
    }

    if (result.dryRun) {
      console.log("=== DRY RUN: PREVIEW CHANGELOG SECTION ===\n");
      console.log(result.releaseSection);
      console.log("=== DRY RUN: PREVIEW RELEASE SUMMARY ===\n");
      console.log(result.summaryDocument);
      return;
    }

    console.log(
      [
        `✔ Release ${result.version} processado (${result.grouped.total} commits analisados)`,
        `  • Provider: ${result.remote ? `${result.remote.provider} (${result.remote.baseUrl})` : "local"}`,
        `  • CHANGELOG atualizado: ${result.changelogPath}`,
        values["no-summary-file"]
          ? null
          : `  • Resumo (Time & Clientes): ${result.summaryPath}`,
        "",
        result.summaryDocument.trimEnd(),
      ]
        .filter((line) => line !== null)
        .join("\n"),
    );
  } catch (err) {
    console.error(`Falha ao gerar release notes: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

await main();
