import { writeFile } from "node:fs/promises";
import path from "node:path";
import { renderReleaseSection, updateChangelogFile } from "./changelog.js";
import { groupCommits, suggestNextVersion } from "./classifier.js";
import {
  detectRemote,
  getBranchesInfo,
  getCommits,
  getRepoRoot,
  listTags,
} from "./git.js";
import { renderReleaseSummaryDocument } from "./summary.js";

export {
  classifyCommit,
  extractReferences,
  groupCommits,
  inferCommitType,
  suggestNextVersion,
} from "./classifier.js";
export {
  buildCommitUrl,
  buildCompareUrl,
  linkifyReferences,
  mergeChangelogContent,
  renderReleaseSection,
  updateChangelogFile,
} from "./changelog.js";
export {
  detectRemote,
  getBranchesInfo,
  getCommits,
  getCurrentBranch,
  getRepoRoot,
  listTags,
  parseRemoteUrl,
} from "./git.js";
export {
  renderClientSummary,
  renderReleaseSummaryDocument,
  renderTeamSummary,
} from "./summary.js";

/**
 * End-to-end release crafting pipeline.
 * @param {object} [options]
 */
export async function craftRelease(options = {}) {
  const cwd = path.resolve(options.repoPath || process.cwd());
  const repoRoot = await getRepoRoot(cwd);

  const remoteName = options.remoteName || "origin";
  const providerOverride = options.provider || "auto";
  const remote = await detectRemote(repoRoot, remoteName, providerOverride);

  const tags = await listTags(repoRoot);
  const fromRef = options.from !== undefined ? options.from : tags[0] || null;
  const toRef = options.to || "HEAD";
  const lang = options.lang === "en" ? "en" : "pt";
  const audience = options.audience || "both";
  const includeMerges = Boolean(options.includeMerges);
  const includeChores = options.includeChores !== false;
  const dryRun = Boolean(options.dryRun);

  const [commits, branches] = await Promise.all([
    getCommits({ cwd: repoRoot, from: fromRef, to: toRef, includeMerges }),
    getBranchesInfo(repoRoot, toRef),
  ]);

  const grouped = groupCommits(commits);
  const versionSuggestion = suggestNextVersion(fromRef, grouped);
  const version = options.versionTag || versionSuggestion.nextVersion;
  const date = options.date || new Date().toISOString().slice(0, 10);

  const releaseSection = renderReleaseSection({
    version,
    date,
    grouped,
    remote,
    fromRef,
    toRef,
    branches,
    lang,
    includeChores,
  });

  const changelogPath = path.resolve(repoRoot, options.changelogPath || "CHANGELOG.md");
  const changelogContent = await updateChangelogFile({
    filePath: changelogPath,
    releaseSection,
    version,
    lang,
    dryRun,
  });

  const summaryDocument = renderReleaseSummaryDocument({
    version,
    date,
    fromRef,
    toRef,
    remote,
    branches,
    grouped,
    lang,
    audience,
  });

  const summaryPath = options.summaryOut
    ? path.resolve(repoRoot, options.summaryOut)
    : path.resolve(repoRoot, "RELEASE_SUMMARY.md");

  if (!dryRun && options.writeSummary !== false) {
    await writeFile(summaryPath, summaryDocument, "utf8");
  }

  return {
    repoRoot,
    remote,
    fromRef,
    toRef,
    version,
    suggestedBump: versionSuggestion.bump,
    date,
    branches,
    grouped,
    releaseSection,
    changelogPath,
    changelogContent,
    summaryPath,
    summaryDocument,
    dryRun,
  };
}
