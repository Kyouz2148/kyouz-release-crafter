<div align="center">

# kyouz-release-crafter

**Plugin Git e ferramenta CLI em Node.js para transformar histórico de commits e branches em `CHANGELOG.md` limpo e release notes prontos para time técnico e clientes.**

</div>

---

## Recursos Principais

- **Suporte nativo a GitHub e GitLab:** detecta automaticamente o `origin` (HTTPS ou SSH) ou aceita `--provider github|gitlab`, gerando links corretos para commits (`/commit/` vs `/-/commit/`), comparações (`/compare/` vs `/-/compare/`), Issues/PRs (`#123`) e Merge Requests (`!45`).
- **Classificação inteligente:** entende Conventional Commits (`feat`, `fix`, `perf`, `refactor`, `docs`, `security`, `BREAKING CHANGE`, escopos) e aplica heurística em PT-BR e EN para commits fora do padrão.
- **Análise de branches mescladas:** identifica a branch atual e todas as branches já integradas ao alvo (`main`, tag, release branch) para rastreabilidade completa.
- **Atualização idempotente do `CHANGELOG.md`:** cria ou insere a nova versão no topo preservando o histórico anterior — e substitui a seção caso você gere novamente a mesma tag.
- **Dois resumos prontos (`RELEASE_SUMMARY.md`):**
  - **Resumo Técnico (Time):** volume de commits, áreas mais impactadas, breaking changes, autores e highlights de engenharia.
  - **Comunicado para Clientes:** texto direto, sem jargão de infraestrutura/refatoração interna, pronto para enviar por e-mail, Slack ou WhatsApp.
- **Sugestão automática de SemVer:** calcula `major`, `minor` ou `patch` a partir da última tag e dos commits analisados.
- **Funciona como comando Git (`git release-crafter`):** sem dependências externas (`npm install` zero bloat, Node.js `>= 20`).

---

## Fluxo de Funcionamento

```mermaid
flowchart LR
    A["Repositório Git (Commits, Tags, Branches)"] --> B["kyouz-release-crafter"]
    B --> C["Detecção GitHub / GitLab"]
    B --> D["Classificação & SemVer"]
    D --> E["CHANGELOG.md"]
    D --> F["Resumo Técnico (Time)"]
    D --> G["Comunicado (Clientes)"]
```

---

## Instalação

### Como plugin Git global (`git release-crafter`)

```bash
git clone https://github.com/Kyouz2148/kyouz-release-crafter.git
cd kyouz-release-crafter
npm link
```

Depois disso, entre em **qualquer** repositório Git no seu computador e execute:

```bash
git release-crafter
```

Ou execute diretamente sem instalar globalmente:

```bash
node /caminho/para/kyouz-release-crafter/bin/cli.js --repo /caminho/do/seu-projeto
```

---

## Exemplos de Uso

```bash
# Analisa desde a última tag até HEAD e grava CHANGELOG.md + RELEASE_SUMMARY.md
git release-crafter

# Definir intervalo e versão manualmente
kyouz-release-crafter --from v1.2.0 --to main --release v1.3.0

# Simular no terminal sem gravar arquivos
kyouz-release-crafter --dry-run

# Gerar resumo em inglês focado apenas em clientes para um repo GitLab
kyouz-release-crafter --provider gitlab --lang en --audience client --dry-run

# Saída em JSON (ideal para pipelines de CI/CD)
kyouz-release-crafter --dry-run --json
```

---

## Opções da CLI

| Opção | Atalho | Padrão | Descrição |
| --- | --- | --- | --- |
| `--repo <caminho>` | `-r` | diretório atual | Caminho do repositório Git alvo |
| `--from <ref>` | `-f` | última tag | Tag ou commit inicial do intervalo |
| `--to <ref>` | `-t` | `HEAD` | Tag, branch ou commit final |
| `--release <versão>` | `-v` | SemVer sugerido | Nome/versão do release (ex.: `v1.4.0`) |
| `--provider <tipo>` | `-p` | `auto` | `auto`, `github` ou `gitlab` |
| `--remote <nome>` | — | `origin` | Nome do remote Git para montar URLs |
| `--lang <idioma>` | `-l` | `pt` | Idioma da saída (`pt` ou `en`) |
| `--audience <público>` | `-a` | `both` | `both`, `team` ou `client` |
| `--changelog <arquivo>` | `-c` | `CHANGELOG.md` | Caminho do arquivo de changelog |
| `--summary-out <arquivo>` | `-s` | `RELEASE_SUMMARY.md` | Caminho do arquivo com os resumos |
| `--no-summary-file` | — | `false` | Não grava `RELEASE_SUMMARY.md` em disco |
| `--include-merges` | — | `false` | Inclui commits de merge na listagem |
| `--no-chores` | — | `false` | Oculta commits de manutenção/CI/build no changelog |
| `--dry-run` | — | `false` | Apenas exibe o resultado sem escrever arquivos |
| `--json` | — | `false` | Imprime saída estruturada em JSON |

---

## Desenvolvimento e Testes

```bash
npm run check
npm test
```

## Licença

MIT — veja [LICENSE](./LICENSE).
