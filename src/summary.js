function capitalize(text) {
  if (!text) {
    return "";
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Clean scope prefix or redundant verbs so client release notes read naturally.
 * @param {object} item
 */
function formatClientLine(item) {
  const clean = capitalize(item.description.replace(/\s+/g, " ").trim());
  return item.scope ? `- **${capitalize(item.scope)}:** ${clean}` : `- ${clean}`;
}

/**
 * Build a technical summary tailored to engineering/product teams.
 * @param {object} params
 */
export function renderTeamSummary({
  version,
  date,
  fromRef,
  toRef,
  remote,
  branches,
  grouped,
  lang = "pt",
}) {
  const isEn = lang === "en";
  const rangeLabel = fromRef ? `${fromRef}..${toRef}` : toRef;
  const providerLabel = remote ? `${remote.provider.toUpperCase()} (${remote.repoPath})` : isEn ? "Local repository" : "Repositório local";
  const scopeList =
    grouped.topScopes.length > 0
      ? grouped.topScopes
          .slice(0, 5)
          .map((s) => `\`${s.name}\` (${s.count})`)
          .join(", ")
      : isEn
        ? "No scoped commits"
        : "Sem escopos explícitos";

  const mergedBranches = (branches?.mergedIntoTarget || []).filter(
    (name) => name && name !== "main" && name !== "master" && name !== "HEAD" && !name.startsWith("("),
  );

  const lines = isEn
    ? [
        `## Technical Release Summary — ${version} (${date})`,
        "",
        `- **Repository:** ${providerLabel}`,
        `- **Range analyzed:** \`${rangeLabel}\` (${grouped.total} commits)`,
        `- **Current branch:** \`${branches?.current || "HEAD"}\``,
        `- **Merged branches:** ${mergedBranches.length > 0 ? mergedBranches.map((b) => `\`${b}\``).join(", ") : "None detected"}`,
        `- **Most impacted areas:** ${scopeList}`,
        `- **Breakdown:** ${grouped.groups.feat.length} features · ${grouped.groups.fix.length} bug fixes · ${grouped.groups.security.length} security · ${grouped.groups.perf.length + grouped.groups.refactor.length} perf/refactor · ${grouped.groups.breaking.length} breaking changes`,
      ]
    : [
        `## Resumo Técnico para o Time — ${version} (${date})`,
        "",
        `- **Repositório:** ${providerLabel}`,
        `- **Intervalo analisado:** \`${rangeLabel}\` (${grouped.total} commits)`,
        `- **Branch atual:** \`${branches?.current || "HEAD"}\``,
        `- **Branches mescladas:** ${mergedBranches.length > 0 ? mergedBranches.map((b) => `\`${b}\``).join(", ") : "Nenhuma adicional detectada"}`,
        `- **Áreas mais impactadas:** ${scopeList}`,
        `- **Distribuição:** ${grouped.groups.feat.length} funcionalidades · ${grouped.groups.fix.length} correções · ${grouped.groups.security.length} segurança · ${grouped.groups.perf.length + grouped.groups.refactor.length} perf/refatoração · ${grouped.groups.breaking.length} breaking changes`,
      ];

  if (grouped.groups.breaking.length > 0) {
    lines.push("", isEn ? "### Action Required (Breaking Changes)" : "### Atenção no Deploy (Breaking Changes)");
    for (const item of grouped.groups.breaking) {
      const note = item.breakingNote ? ` — ${item.breakingNote}` : "";
      lines.push(`- \`${item.shortHash}\` ${item.description}${note}`);
    }
  }

  const techHighlights = [
    ...grouped.groups.feat,
    ...grouped.groups.fix,
    ...grouped.groups.security,
    ...grouped.groups.perf,
  ].slice(0, 12);

  if (techHighlights.length > 0) {
    lines.push("", isEn ? "### Engineering Highlights" : "### Principais Entregas Técnicas");
    for (const item of techHighlights) {
      const tag = item.scope ? `[${item.type}/${item.scope}]` : `[${item.type}]`;
      lines.push(`- ${tag} ${item.description} (\`${item.shortHash}\` — ${item.authorName})`);
    }
  }

  if (grouped.authors.length > 0) {
    lines.push(
      "",
      isEn
        ? `**Contributors:** ${grouped.authors.map((a) => `${a.name} (${a.commits})`).join(", ")}`
        : `**Contribuidores:** ${grouped.authors.map((a) => `${a.name} (${a.commits})`).join(", ")}`,
    );
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * Build a client-friendly summary focused on product value and stability.
 * @param {object} params
 */
export function renderClientSummary({
  version,
  date,
  grouped,
  lang = "pt",
}) {
  const isEn = lang === "en";
  const features = grouped.groups.feat;
  const fixes = [...grouped.groups.fix, ...grouped.groups.security, ...grouped.groups.perf];

  const lines = isEn
    ? [
        `## Release Notes for Customers — ${version} (${date})`,
        "",
        `We published update **${version}** with **${features.length} new capability(ies)** and **${fixes.length} stability and performance improvement(s)**.`,
      ]
    : [
        `## Comunicado de Atualização para Clientes — ${version} (${date})`,
        "",
        `Publicamos a versão **${version}** com **${features.length} novidade(s)** e **${fixes.length} melhoria(s) de estabilidade, segurança e desempenho**.`,
      ];

  if (features.length > 0) {
    lines.push("", isEn ? "### What's New" : "### Novidades");
    for (const item of features.slice(0, 10)) {
      lines.push(formatClientLine(item));
    }
  }

  if (fixes.length > 0) {
    lines.push("", isEn ? "### Fixes & Improvements" : "### Correções e Melhorias");
    for (const item of fixes.slice(0, 10)) {
      lines.push(formatClientLine(item));
    }
  }

  if (features.length === 0 && fixes.length === 0) {
    lines.push(
      "",
      isEn
        ? "- Internal maintenance, documentation, and infrastructure updates to keep the service reliable."
        : "- Atualizações internas de manutenção, documentação e estabilidade da plataforma.",
    );
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * Build full release summary document based on desired audience (`both`, `team`, `client`).
 * @param {object} options
 */
export function renderReleaseSummaryDocument(options) {
  const audience = options.audience || "both";
  const parts = [];

  if (audience === "both" || audience === "team") {
    parts.push(renderTeamSummary(options).trimEnd());
  }
  if (audience === "both" || audience === "client") {
    parts.push(renderClientSummary(options).trimEnd());
  }

  return `${parts.join("\n\n---\n\n")}\n`;
}
