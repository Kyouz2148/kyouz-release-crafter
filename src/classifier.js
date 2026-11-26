const TYPE_ALIAS = {
  feat: "feat",
  feature: "feat",
  add: "feat",
  novo: "feat",
  nova: "feat",
  fix: "fix",
  bugfix: "fix",
  hotfix: "fix",
  correcao: "fix",
  perf: "perf",
  performance: "perf",
  refactor: "refactor",
  refact: "refactor",
  docs: "docs",
  doc: "docs",
  test: "test",
  tests: "test",
  ci: "ci",
  build: "build",
  chore: "chore",
  style: "style",
  revert: "revert",
  security: "security",
  sec: "security",
};

const CONVENTIONAL_RE = /^([a-zA-Z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;
const MERGE_BRANCH_RE = /Merge (?:pull request #\d+ from |branch ['"]?)([^'"\s]+)/i;

/**
 * Normalize accented strings for keyword heuristic fallback.
 * @param {string} value
 */
function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Extract PR/MR/Issue references (`#123` or `!45`) from commit subject & body.
 * @param {string} text
 */
export function extractReferences(text) {
  const issuesOrPrs = new Set();
  const mergeRequests = new Set();

  for (const match of text.matchAll(/(?:^|[\s(])#(\d+)\b/g)) {
    issuesOrPrs.add(match[1]);
  }
  for (const match of text.matchAll(/(?:^|[\s(])!(\d+)\b/g)) {
    mergeRequests.add(match[1]);
  }

  return {
    issuesOrPrs: [...issuesOrPrs],
    mergeRequests: [...mergeRequests],
  };
}

/**
 * Infer a commit category when Conventional Commits syntax is absent.
 * @param {string} subject
 * @returns {string}
 */
export function inferCommitType(subject) {
  const norm = normalizeText(subject);

  if (/\b(fix|fixes|fixed|bug|hotfix|patch|corrig|erro|falha|crash|resolve)\b/.test(norm)) {
    return "fix";
  }
  if (/\b(feat|feature|add|added|implement|implementa|novo|nova|cria|support|suporte|integra)\b/.test(norm)) {
    return "feat";
  }
  if (/\b(perf|otimiz|optimiz|cache|speed|rapido|latency)\b/.test(norm)) {
    return "perf";
  }
  if (/\b(refactor|refator|clean|limpeza|reorganiz|simplif)\b/.test(norm)) {
    return "refactor";
  }
  if (/\b(sec|security|seguranca|cve|vuln|token|auth)\b/.test(norm)) {
    return "security";
  }
  if (/\b(doc|docs|readme|changelog|comentario)\b/.test(norm)) {
    return "docs";
  }
  if (/\b(test|teste|spec|vitest|jest)\b/.test(norm)) {
    return "test";
  }
  if (/\b(ci|workflow|pipeline|docker|build|release|bump|chore|lint)\b/.test(norm)) {
    return "chore";
  }

  return "other";
}

/**
 * Parse and classify a single git commit.
 * @param {object} commit
 */
export function classifyCommit(commit) {
  const subject = commit.subject || "";
  const body = commit.body || "";
  const match = subject.match(CONVENTIONAL_RE);

  let rawType = "other";
  let scope = null;
  let breaking = false;
  let description = subject;

  if (match) {
    rawType = TYPE_ALIAS[normalizeText(match[1])] || "other";
    scope = match[2] ? match[2].trim() : null;
    breaking = Boolean(match[3]);
    description = match[4].trim();
  } else {
    rawType = inferCommitType(subject);
  }

  const breakingMatch = body.match(/BREAKING[ -]CHANGE:\s*(.+)/is);
  if (breakingMatch) {
    breaking = true;
  }

  const branchMatch = `${subject}\n${body}`.match(MERGE_BRANCH_RE);
  const branchHint = branchMatch ? branchMatch[1] : null;
  const refs = extractReferences(`${subject}\n${body}`);

  return {
    ...commit,
    type: rawType,
    scope,
    breaking,
    breakingNote: breakingMatch ? breakingMatch[1].trim().split(/\r?\n/)[0] : null,
    description,
    branchHint,
    refs,
  };
}

/**
 * Group classified commits into canonical release buckets.
 * @param {Array<object>} rawCommits
 */
export function groupCommits(rawCommits) {
  const classified = rawCommits.map(classifyCommit);

  const groups = {
    breaking: [],
    feat: [],
    fix: [],
    security: [],
    perf: [],
    refactor: [],
    docs: [],
    maintenance: [],
  };

  const scopes = new Map();
  const contributors = new Map();

  for (const item of classified) {
    if (item.authorName) {
      contributors.set(item.authorName, (contributors.get(item.authorName) || 0) + 1);
    }
    if (item.scope) {
      scopes.set(item.scope, (scopes.get(item.scope) || 0) + 1);
    }

    if (item.breaking) {
      groups.breaking.push(item);
    }

    switch (item.type) {
      case "feat":
        groups.feat.push(item);
        break;
      case "fix":
        groups.fix.push(item);
        break;
      case "security":
        groups.security.push(item);
        break;
      case "perf":
        groups.perf.push(item);
        break;
      case "refactor":
        groups.refactor.push(item);
        break;
      case "docs":
        groups.docs.push(item);
        break;
      default:
        groups.maintenance.push(item);
        break;
    }
  }

  const topScopes = [...scopes.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));

  const authors = [...contributors.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, commits]) => ({ name, commits }));

  return {
    total: classified.length,
    classified,
    groups,
    topScopes,
    authors,
  };
}

/**
 * Suggest next semantic version based on the previous tag and classified commit groups.
 * @param {string | null} latestTag
 * @param {ReturnType<typeof groupCommits>} grouped
 * @returns {{ nextVersion: string, bump: "major" | "minor" | "patch" }}
 */
export function suggestNextVersion(latestTag, grouped) {
  let bump = "patch";
  if (grouped.groups.breaking.length > 0) {
    bump = "major";
  } else if (grouped.groups.feat.length > 0) {
    bump = "minor";
  }

  const clean = (latestTag || "").replace(/^v/i, "");
  const semverMatch = clean.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!semverMatch) {
    return {
      nextVersion: bump === "major" ? "1.0.0" : bump === "minor" ? "0.1.0" : "0.0.1",
      bump,
    };
  }

  let major = Number(semverMatch[1]);
  let minor = Number(semverMatch[2]);
  let patch = Number(semverMatch[3]);

  if (bump === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (bump === "minor") {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }

  return {
    nextVersion: `${major}.${minor}.${patch}`,
    bump,
  };
}
