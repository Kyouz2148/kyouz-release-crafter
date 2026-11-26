import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const RECORD_SEP = "\x1e";
const FIELD_SEP = "\x1f";

/**
 * Run a git command safely without spawning a shell.
 * @param {string[]} args
 * @param {string} cwd
 * @returns {Promise<string>}
 */
export async function runGit(args, cwd) {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout.trimEnd();
}

/**
 * Resolve repository root path for a given directory.
 * @param {string} cwd
 * @returns {Promise<string>}
 */
export async function getRepoRoot(cwd) {
  try {
    return (await runGit(["rev-parse", "--show-toplevel"], cwd)).trim();
  } catch {
    throw new Error(`Diretório não é um repositório Git válido: ${cwd}`);
  }
}

/**
 * Parse a GitHub or GitLab remote URL (SSH or HTTPS) into normalized metadata.
 * @param {string} remoteUrl
 * @param {"auto" | "github" | "gitlab"} [providerOverride="auto"]
 */
export function parseRemoteUrl(remoteUrl, providerOverride = "auto") {
  if (!remoteUrl) {
    return null;
  }

  const trimmed = remoteUrl.trim().replace(/\.git$/i, "");
  let host = "";
  let repoPath = "";

  // git@github.com:owner/repo or ssh://git@gitlab.example.com/group/sub/repo
  const sshMatch = trimmed.match(/^(?:ssh:\/\/)?[^@]+@([^:/]+)[:/](.+)$/i);
  if (sshMatch) {
    host = sshMatch[1];
    repoPath = sshMatch[2].replace(/^\/+/, "");
  } else {
    try {
      const parsed = new URL(trimmed);
      host = parsed.host;
      repoPath = parsed.pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  }

  if (!host || !repoPath) {
    return null;
  }

  let provider = providerOverride;
  if (!provider || provider === "auto") {
    const lowerHost = host.toLowerCase();
    if (lowerHost.includes("gitlab")) {
      provider = "gitlab";
    } else if (lowerHost.includes("github")) {
      provider = "github";
    } else {
      provider = "github";
    }
  }

  const baseUrl = `https://${host}/${repoPath}`;
  return {
    provider,
    host,
    repoPath,
    baseUrl,
  };
}

/**
 * Detect remote metadata from git config (`origin` by default).
 * @param {string} cwd
 * @param {string} [remoteName="origin"]
 * @param {"auto" | "github" | "gitlab"} [providerOverride="auto"]
 */
export async function detectRemote(cwd, remoteName = "origin", providerOverride = "auto") {
  try {
    const url = await runGit(["remote", "get-url", remoteName], cwd);
    return parseRemoteUrl(url, providerOverride);
  } catch {
    return null;
  }
}

/**
 * List tags sorted by creator/committer date descending.
 * @param {string} cwd
 * @returns {Promise<string[]>}
 */
export async function listTags(cwd) {
  try {
    const out = await runGit(["tag", "--sort=-creatordate"], cwd);
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Get current checked-out branch name (or HEAD if detached).
 * @param {string} cwd
 * @returns {Promise<string>}
 */
export async function getCurrentBranch(cwd) {
  try {
    const branch = (await runGit(["rev-parse", "--abbrev-ref", "HEAD"], cwd)).trim();
    return branch || "HEAD";
  } catch {
    return "HEAD";
  }
}

/**
 * Read local and remote branches plus merged branch info relative to `toRef`.
 * @param {string} cwd
 * @param {string} [toRef="HEAD"]
 */
export async function getBranchesInfo(cwd, toRef = "HEAD") {
  const current = await getCurrentBranch(cwd);

  let allBranches = [];
  try {
    const raw = await runGit(
      ["for-each-ref", "--format=%(refname:short)|%(objectname:short)|%(committerdate:short)", "refs/heads", "refs/remotes"],
      cwd,
    );
    allBranches = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line) => !line.includes("/HEAD|"))
      .map((line) => {
        const [name, shortHash, date] = line.split("|");
        return { name, shortHash, date };
      });
  } catch {
    allBranches = [];
  }

  let mergedIntoTarget = [];
  try {
    const rawMerged = await runGit(["branch", "--merged", toRef, "--format=%(refname:short)"], cwd);
    mergedIntoTarget = rawMerged
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    mergedIntoTarget = [];
  }

  return {
    current,
    all: allBranches,
    mergedIntoTarget,
  };
}

/**
 * Read structured commits in the specified range.
 * @param {object} options
 * @param {string} options.cwd
 * @param {string | null} [options.from]
 * @param {string} [options.to="HEAD"]
 * @param {boolean} [options.includeMerges=false]
 * @returns {Promise<Array<{hash: string, shortHash: string, authorName: string, authorEmail: string, date: string, refs: string, subject: string, body: string}>>}
 */
export async function getCommits({ cwd, from = null, to = "HEAD", includeMerges = false }) {
  const range = from ? `${from}..${to}` : to;
  const format = `${RECORD_SEP}%H${FIELD_SEP}%h${FIELD_SEP}%an${FIELD_SEP}%ae${FIELD_SEP}%ad${FIELD_SEP}%D${FIELD_SEP}%s${FIELD_SEP}%b`;
  const args = [
    "log",
    range,
    "--date=short",
    `--pretty=format:${format}`,
  ];
  if (!includeMerges) {
    args.push("--no-merges");
  }

  let raw = "";
  try {
    raw = await runGit(args, cwd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("does not have any commits yet")) {
      return [];
    }
    throw new Error(`Falha ao ler commits no intervalo "${range}": ${message}`);
  }

  if (!raw.trim()) {
    return [];
  }

  return raw
    .split(RECORD_SEP)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [hash = "", shortHash = "", authorName = "", authorEmail = "", date = "", refs = "", subject = "", ...bodyParts] =
        chunk.split(FIELD_SEP);
      return {
        hash: hash.trim(),
        shortHash: shortHash.trim(),
        authorName: authorName.trim(),
        authorEmail: authorEmail.trim(),
        date: date.trim(),
        refs: refs.trim(),
        subject: subject.trim(),
        body: bodyParts.join(FIELD_SEP).trim(),
      };
    })
    .filter((commit) => Boolean(commit.hash));
}
