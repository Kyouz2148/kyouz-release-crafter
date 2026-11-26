import { readFile, writeFile } from "node:fs/promises";

const LABELS = {
  pt: {
    headerTitle: "# Changelog",
    headerIntro:
      "Todas as alterações notáveis deste projeto são documentadas neste arquivo.",
    breaking: "### ⚠️ Breaking Changes",
    feat: "### ✨ Novas Funcionalidades",
    fix: "### 🐛 Correções de Bugs",
    security: "### 🔒 Segurança",
    perf: "### ⚡ Performance",
    refactor: "### ♻️ Refatoração",
    docs: "### 📚 Documentação",
    maintenance: "### 🔧 Manutenção & Build",
    branches: "### 🌿 Branches & Escopos",
    mergedBranches: "Branches mescladas incluídas",
    compareLabel: "Comparação completa",
    empty: "_Nenhuma alteração relevante encontrada neste intervalo._",
  },
  en: {
    headerTitle: "# Changelog",
    headerIntro:
      "All notable changes to this project will be documented in this file.",
    breaking: "### ⚠️ Breaking Changes",
    feat: "### ✨ Features",
    fix: "### 🐛 Bug Fixes",
    security: "### 🔒 Security",
    perf: "### ⚡ Performance",
    refactor: "### ♻️ Refactoring",
    docs: "### 📚 Documentation",
    maintenance: "### 🔧 Maintenance & Build",
    branches: "### 🌿 Branches & Scopes",
    mergedBranches: "Merged branches included",
    compareLabel: "Full diff comparison",
    empty: "_No notable changes found in this range._",
  },
};

/**
 * Format a commit URL for GitHub or GitLab.
 * @param {object | null} remote
 * @param {string} hash
 */
export function buildCommitUrl(remote, hash) {
  if (!remote) {
    return null;
  }
  if (remote.provider === "gitlab") {
    return `${remote.baseUrl}/-/commit/${hash}`;
  }
  return `${remote.baseUrl}/commit/${hash}`;
}

/**
 * Format a comparison URL between two git refs.
 * @param {object | null} remote
 * @param {string} fromRef
 * @param {string} toRef
 */
export function buildCompareUrl(remote, fromRef, toRef) {
  if (!remote || !fromRef || !toRef) {
    return null;
  }
  const encodedFrom = encodeURIComponent(fromRef);
  const encodedTo = encodeURIComponent(toRef);
  if (remote.provider === "gitlab") {
    return `${remote.baseUrl}/-/compare/${encodedFrom}...${encodedTo}`;
  }
  return `${remote.baseUrl}/compare/${encodedFrom}...${encodedTo}`;
}

/**
 * Turn `#123` and `!45` references into provider-specific markdown links.
 * @param {string} text
 * @param {object | null} remote
 */
export function linkifyReferences(text, remote) {
  if (!remote) {
    return text;
  }
  let result = text.replace(/(^|[\s(])#(\d+)\b/g, (_, prefix, id) => {
    const url =
      remote.provider === "gitlab"
        ? `${remote.baseUrl}/-/issues/${id}`
        : `${remote.baseUrl}/issues/${id}`;
    return `${prefix}[#${id}](${url})`;
  });

  if (remote.provider === "gitlab") {
    result = result.replace(/(^|[\s(])!(\d+)\b/g, (_, prefix, id) => {
      return `${prefix}[!${id}](${remote.baseUrl}/-/merge_requests/${id})`;
    });
  }

  return result;
}

/**
 * Format a single commit entry as a clean markdown bullet.
 * @param {object} item
 * @param {object | null} remote
 * @param {boolean} [isBreakingSection=false]
 */
function formatEntry(item, remote, isBreakingSection = false) {
  const scopePrefix = item.scope ? `**${item.scope}:** ` : "";
  const rawDescription =
    isBreakingSection && item.breakingNote
      ? `${item.description} — _${item.breakingNote}_`
      : item.description;
  const description = linkifyReferences(rawDescription, remote);
  const commitUrl = buildCommitUrl(remote, item.hash);
  const hashLabel = commitUrl
    ? `([\`${item.shortHash}\`](${commitUrl}))`
    : `(\`${item.shortHash}\`)`;

  return `- ${scopePrefix}${description} ${hashLabel}`;
}

/**
 * Build the markdown section for a single release.
 * @param {object} options
 */
export function renderReleaseSection({
  version,
  date,
  grouped,
  remote = null,
  fromRef = null,
  toRef = "HEAD",
  branches = null,
  lang = "pt",
  includeChores = true,
}) {
  const t = LABELS[lang === "en" ? "en" : "pt"];
  const lines = [`## [${version}] - ${date}`, ""];

  const sectionOrder = [
    ["breaking", t.breaking, true],
    ["feat", t.feat, false],
    ["fix", t.fix, false],
    ["security", t.security, false],
    ["perf", t.perf, false],
    ["refactor", t.refactor, false],
    ["docs", t.docs, false],
  ];

  if (includeChores) {
    sectionOrder.push(["maintenance", t.maintenance, false]);
  }

  let hasEntries = false;
  for (const [key, heading, isBreaking] of sectionOrder) {
    const items = grouped.groups[key] || [];
    if (items.length === 0) {
      continue;
    }
    hasEntries = true;
    lines.push(heading, "");
    for (const item of items) {
      lines.push(formatEntry(item, remote, isBreaking));
    }
    lines.push("");
  }

  if (!hasEntries) {
    lines.push(t.empty, "");
  }

  const relevantBranches = (branches?.mergedIntoTarget || []).filter(
    (name) => name && name !== "main" && name !== "master" && name !== "HEAD" && !name.startsWith("("),
  );
  if (relevantBranches.length > 0) {
    lines.push(t.branches, "");
    lines.push(`- ${t.mergedBranches}: ${relevantBranches.map((b) => `\`${b}\``).join(", ")}`, "");
  }

  const compareUrl = buildCompareUrl(remote, fromRef, toRef === "HEAD" ? version : toRef);
  if (compareUrl) {
    lines.push(`**${t.compareLabel}:** [${fromRef}...${toRef === "HEAD" ? version : toRef}](${compareUrl})`, "");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * Escape a string for safe inclusion inside a RegExp.
 * @param {string} value
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Insert or replace a release section in an existing CHANGELOG.md string.
 * @param {string | null} existingContent
 * @param {string} releaseSection
 * @param {string} version
 * @param {"pt" | "en"} [lang="pt"]
 */
export function mergeChangelogContent(existingContent, releaseSection, version, lang = "pt") {
  const t = LABELS[lang === "en" ? "en" : "pt"];
  const normalizedSection = releaseSection.trimEnd();

  if (!existingContent || !existingContent.trim()) {
    return `${t.headerTitle}\n\n${t.headerIntro}\n\n${normalizedSection}\n`;
  }

  const normalizedExisting = existingContent.replace(/\r\n/g, "\n");
  const versionHeadingRe = new RegExp(
    `^## \\[${escapeRegExp(version)}\\][^\\n]*\\n[\\s\\S]*?(?=^## \\[|(?![\\s\\S]))`,
    "m",
  );

  if (versionHeadingRe.test(normalizedExisting)) {
    return `${normalizedExisting.replace(versionHeadingRe, `${normalizedSection}\n\n`).trimEnd()}\n`;
  }

  const firstReleaseIdx = normalizedExisting.search(/^## \[/m);
  if (firstReleaseIdx !== -1) {
    const before = normalizedExisting.slice(0, firstReleaseIdx).trimEnd();
    const after = normalizedExisting.slice(firstReleaseIdx).trimStart();
    return `${before}\n\n${normalizedSection}\n\n${after.trimEnd()}\n`;
  }

  return `${normalizedExisting.trimEnd()}\n\n${normalizedSection}\n`;
}

/**
 * Read existing CHANGELOG.md (if present), merge the new release section, and write it unless dry-run.
 * @param {object} options
 */
export async function updateChangelogFile({
  filePath,
  releaseSection,
  version,
  lang = "pt",
  dryRun = false,
}) {
  let existing = null;
  try {
    existing = await readFile(filePath, "utf8");
  } catch (err) {
    if (err && typeof err === "object" && err.code !== "ENOENT") {
      throw err;
    }
  }

  const nextContent = mergeChangelogContent(existing, releaseSection, version, lang);
  if (!dryRun) {
    await writeFile(filePath, nextContent, "utf8");
  }
  return nextContent;
}
