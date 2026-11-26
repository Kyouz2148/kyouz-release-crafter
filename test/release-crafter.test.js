import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  classifyCommit,
  craftRelease,
  mergeChangelogContent,
  parseRemoteUrl,
  renderReleaseSection,
  suggestNextVersion,
  groupCommits,
} from "../src/index.js";

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

test("parseRemoteUrl identifies GitHub and GitLab remotes (HTTPS and SSH)", () => {
  const ghSsh = parseRemoteUrl("git@github.com:Kyouz2148/kyouz-release-crafter.git");
  assert.equal(ghSsh?.provider, "github");
  assert.equal(ghSsh?.baseUrl, "https://github.com/Kyouz2148/kyouz-release-crafter");

  const glHttps = parseRemoteUrl("https://gitlab.com/team/sub/platform.git");
  assert.equal(glHttps?.provider, "gitlab");
  assert.equal(glHttps?.baseUrl, "https://gitlab.com/team/sub/platform");

  const selfHostedGl = parseRemoteUrl("git@git.company.internal:core/api.git", "gitlab");
  assert.equal(selfHostedGl?.provider, "gitlab");
  assert.equal(selfHostedGl?.baseUrl, "https://git.company.internal/core/api");
});

test("classifyCommit parses conventional commits, heuristics, and breaking changes", () => {
  const feat = classifyCommit({
    hash: "1111111111111111",
    shortHash: "1111111",
    authorName: "Alan",
    subject: "feat(auth)!: adiciona suporte a OAuth2 (#42)",
    body: "BREAKING CHANGE: token legado v1 foi descontinuado",
  });
  assert.equal(feat.type, "feat");
  assert.equal(feat.scope, "auth");
  assert.equal(feat.breaking, true);
  assert.equal(feat.breakingNote, "token legado v1 foi descontinuado");
  assert.deepEqual(feat.refs.issuesOrPrs, ["42"]);

  const heuristicFix = classifyCommit({
    hash: "2222222222222222",
    shortHash: "2222222",
    authorName: "Alan",
    subject: "Corrige falha no webhook !19",
    body: "",
  });
  assert.equal(heuristicFix.type, "fix");
  assert.deepEqual(heuristicFix.refs.mergeRequests, ["19"]);
});

test("suggestNextVersion follows semver bumps based on breaking/feat/fix", () => {
  const groupedPatch = groupCommits([{ subject: "fix: ajusta timeout", body: "" }]);
  assert.deepEqual(suggestNextVersion("v1.2.3", groupedPatch), {
    nextVersion: "1.2.4",
    bump: "patch",
  });

  const groupedMinor = groupCommits([{ subject: "feat: novo filtro", body: "" }]);
  assert.deepEqual(suggestNextVersion("v1.2.3", groupedMinor), {
    nextVersion: "1.3.0",
    bump: "minor",
  });

  const groupedMajor = groupCommits([{ subject: "feat!: muda API", body: "" }]);
  assert.deepEqual(suggestNextVersion("v1.2.3", groupedMajor), {
    nextVersion: "2.0.0",
    bump: "major",
  });
});

test("renderReleaseSection formats GitLab links and mergeChangelogContent replaces matching version idempotently", () => {
  const remote = parseRemoteUrl("https://gitlab.com/acme/web-app.git");
  const grouped = groupCommits([
    {
      hash: "abcdef123456",
      shortHash: "abcdef1",
      authorName: "Ana",
      subject: "fix(checkout): corrige cálculo de frete !88 #12",
      body: "",
    },
  ]);

  const section = renderReleaseSection({
    version: "1.1.0",
    date: "2026-11-26",
    grouped,
    remote,
    fromRef: "1.0.0",
    toRef: "HEAD",
    lang: "pt",
  });

  assert.match(section, /https:\/\/gitlab\.com\/acme\/web-app\/-\/commit\/abcdef123456/);
  assert.match(section, /\[!88\]\(https:\/\/gitlab\.com\/acme\/web-app\/-\/merge_requests\/88\)/);
  assert.match(section, /\[#12\]\(https:\/\/gitlab\.com\/acme\/web-app\/-\/issues\/12\)/);
  assert.match(section, /https:\/\/gitlab\.com\/acme\/web-app\/-\/compare\/1\.0\.0\.\.\.1\.1\.0/);

  const initial = mergeChangelogContent(null, section, "1.1.0", "pt");
  const oldRelease = `## [1.0.0] - 2026-10-01\n\n### ✨ Novas Funcionalidades\n\n- release inicial\n`;
  const combined = mergeChangelogContent(
    `# Changelog\n\nTodas as alterações notáveis.\n\n${oldRelease}`,
    section,
    "1.1.0",
    "pt",
  );
  const replaced = mergeChangelogContent(combined, section.replace("frete", "frete expresso"), "1.1.0", "pt");

  assert.match(initial, /^# Changelog/m);
  assert.match(replaced, /frete expresso/);
  assert.match(replaced, /## \[1\.0\.0\] - 2026-10-01/);
  assert.equal(replaced.match(/## \[1\.1\.0\]/g)?.length, 1);
});

test("craftRelease integrates with a real git repository, branches, tags, and generates CHANGELOG.md + RELEASE_SUMMARY.md", async () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "kyouz-rc-"));
  try {
    git(["init", "-b", "main"], tempDir);
    git(["config", "user.name", "Test User"], tempDir);
    git(["config", "user.email", "test@example.com"], tempDir);
    git(["remote", "add", "origin", "https://github.com/Kyouz2148/sample-app.git"], tempDir);

    writeFileSync(path.join(tempDir, "app.txt"), "v1\n");
    git(["add", "."], tempDir);
    git(["commit", "-m", "feat(core): inicializa aplicacao"], tempDir);
    git(["tag", "v1.0.0"], tempDir);

    git(["checkout", "-b", "feat/relatorio-csv"], tempDir);
    writeFileSync(path.join(tempDir, "csv.txt"), "csv\n");
    git(["add", "."], tempDir);
    git(["commit", "-m", "feat(export): adiciona exportacao em CSV (#10)"], tempDir);
    git(["checkout", "main"], tempDir);
    git(["merge", "--no-ff", "feat/relatorio-csv", "-m", "Merge branch 'feat/relatorio-csv'"], tempDir);

    writeFileSync(path.join(tempDir, "bug.txt"), "fixed\n");
    git(["add", "."], tempDir);
    git(["commit", "-m", "fix(export): corrige acentuacao UTF-8 no CSV (#11)"], tempDir);

    const result = await craftRelease({
      repoPath: tempDir,
      versionTag: "v1.1.0",
    });

    assert.equal(result.fromRef, "v1.0.0");
    assert.equal(result.grouped.groups.feat.length, 1);
    assert.equal(result.grouped.groups.fix.length, 1);
    assert.ok(result.branches.mergedIntoTarget.includes("feat/relatorio-csv"));

    const changelog = readFileSync(path.join(tempDir, "CHANGELOG.md"), "utf8");
    const summary = readFileSync(path.join(tempDir, "RELEASE_SUMMARY.md"), "utf8");

    assert.match(changelog, /## \[v1\.1\.0\]/);
    assert.match(changelog, /adiciona exportacao em CSV/);
    assert.match(changelog, /corrige acentuacao UTF-8 no CSV/);
    assert.match(changelog, /`feat\/relatorio-csv`/);
    assert.match(summary, /Resumo Técnico para o Time — v1\.1\.0/);
    assert.match(summary, /Comunicado de Atualização para Clientes — v1\.1\.0/);

    const cliOut = execFileSync(
      process.execPath,
      [path.resolve("bin/cli.js"), "--repo", tempDir, "--dry-run", "--json"],
      { encoding: "utf8" },
    );
    const parsed = JSON.parse(cliOut);
    assert.equal(parsed.commitsAnalyzed, 2);
    assert.equal(parsed.counts.feat, 1);
    assert.equal(parsed.counts.fix, 1);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
