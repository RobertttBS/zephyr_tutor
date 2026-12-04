# AGENTS.md

## zephyr_tutor

這個 repo 用 code-story 和 code-walkthrough 兩個 skill，製作 Zephyr RTOS 核心導讀教材。
- 章節內容寫在 `OUTLINE.md`。
- 規則寫在 `SPEC.md`。
- 目前進度與決策寫在 `.ai/RECORD.md`。
- 正在追查的問題寫在 `.ai/DEBUG.md`。

### 每次開始與結束
- 開始工作前：讀 `.ai/RECORD.md` 的 `Current state` 和 `Handoff summary`。
- 結束一個回合前：更新 `.ai/RECORD.md` 的 `Current state`、`Open TODOs`、`Handoff summary`，以及這次新增的決策。

### 使用者說「開始製作」或「繼續」時
1. 讀 `.ai/RECORD.md` 的 `Handoff summary` 和 `Open TODOs`，找出優先順序最高的待辦。
2. 該待辦屬於 code-story 時：用 Skill 工具載入 `code-story`，依照 `SPEC.md` §3 和 `OUTLINE.md` 的對應章節執行。屬於 code-walkthrough 時：載入 `code-walkthrough`。
3. 一章還沒有 `series.json` 時：先寫回目表，給使用者確認，然後停下來等回覆。
4. 回目表已經確認後：一次寫一回。每寫完一回，依序做 3 件事：
   - 執行 `build.js` 和 `check.js`，兩者都必須沒有錯誤。
   - 更新 `.ai/RECORD.md`。
   - 在本機 `git commit`。
5. 一章的 code-story 符合 `SPEC.md` §5 的完成條件時：載入 `code-walkthrough`，依照 `SPEC.md` §3 的規則，做該章「CW 候選」的 intro 頁、overview 頁和 detail 頁。每做完一頁，執行 `build.js`，更新 `.ai/RECORD.md`，然後在本機 commit。
6. 一章的 code-walkthrough 也都做完時：在 `.ai/RECORD.md` 把這一章標成已完成，在 `README.md` 的表格加上這一章的連結，並把下一章加進 `Open TODOs`。

### 原始碼
- source root 是 `~/zephyrproject`，commit 固定為 `f6d6c71e94a`（`SPEC.md` §1）。
- 教材只引用 source root 裡的檔案，路徑寫成相對路徑，例如 `zephyr/kernel/sched.c`。
- `~/Desktop/ZephyrStudy/zephyr` 是閱讀用的副本，教材不引用它。
- 原始碼樹只讀不寫。generator 和 HTML 都放在這個 repo 裡。
- 每一章只能用 `OUTLINE.md` 指定的 build ID，對應的 `.config` 在 `SPEC.md` §2。
- 需要新的 build 時，先把它加進 `SPEC.md` §2 的表格，再執行 build。

### 指令
- 建置一章：`node ~/.claude/skills/code-story/scripts/build.js codestory/<NN>-<slug>`
- 建置 walkthrough：`node ~/.claude/skills/code-walkthrough/scripts/build.js codeviz/<NN>-<slug>`
- 執行 QEMU：在 `~/zephyrproject` 執行 `west build -d <目錄> -t run`。`west` 已經在 PATH 上，不需要先 activate venv。
- 這台機器沒有 `timeout`。QEMU 要在背景執行，然後用 `pkill -f 'qemu-system-arm.*<目錄>'` 結束。
- `rm` 是 `trash` 的 alias，不能使用 `rm -rf`。

### 不確定時
- 一般資料說的跟原始碼不同時：以原始碼為準，在文中寫出差異，並在 `OUTLINE.md` 標上 ⚠。
- 某個說法無法用原始碼或 GDB 證實時：改用「未確認」，並寫出確認方法。
- 寫正文之前：先把一章的回目表（`series.json`）給使用者確認。

<!-- BEGIN PROJECT CONTINUITY LEDGER -->
## Project Continuity Ledger

Keep the ledger at the selected workspace root, even when source is in a
nested or separate repository. `.ai/RECORD.md` holds durable project state and
concise resolved summaries; `.ai/DEBUG.md` holds active investigation state and
evidence history. Maintain these files without creating other memory files in
the project unless explicitly asked.

### Read order

Before non-trivial work, read `.ai/RECORD.md`. For debugging, read only as far
as needed in this order:

1. `.ai/RECORD.md`: `Current state` and `Handoff summary`.
2. `.ai/DEBUG.md`: `Current snapshot` for the relevant investigation.
3. Its `Corrections and superseded claims`.
4. Only the experiments relevant to the current next test.

Inherited text is context, not fresh proof. Treat unconfirmed, inferred,
provisional, or stale statements as hypotheses until revalidated.

### Debug convergence

- Separate `Reported` wording from what evidence has `Verified`. If they
  differ, update the current snapshot and use the verified problem as the
  acceptance target.
- Cross-check relevant actual-state artifacts against logs and expected
  program behavior. Inspect content, distribution, boundaries, and relationships
  to find the earliest demonstrated inconsistency, including evidence against
  the current hypothesis. Cite source locators and capture/version; distinguish
  inherited conclusions from evidence checked in this investigation.
- Establish capture/version scope and artifact lifetime or reuse where relevant.
  Limit uncertain evidence to supported claims; do not treat an uncertain
  region as proof or as grounds to discard all available state.
- Treat an open question about runtime state as a read to attempt, not a
  terminal label. Before writing "unknown", "not proven", or "correlation
  only", try to answer it from existing artifacts (dump, log, build outputs)
  and record the result, including negative results.
- Missing artifact identity (no ELF/map beside a dump, unlabeled build) is a
  task: compare the artifact with candidate local builds and record the match.
  If no build matches, raw-address reads remain usable; narrow the claims
  instead of skipping the artifact.
- Follow the victim: for a lost, stale, or wrong value, locate the affected
  item (LBA, unit, address, record) in every state store that should hold it
  along its write, staging, persistence, rebuild/load, and lookup path, and
  find the earliest store where it diverges.
- When one instance of a structure is anomalous, census its peers (all banks,
  slots, entries) for size, boundary, and which instances are affected; the
  pattern usually points to the code path.
- Use an available state-query tool for dumps (for firmware DumpMem, the
  `dumpfa-interpreter` skill and its `references/DEBUG_WORKFLOW.md`) instead
  of ad hoc parsing.
- Complete these existing-artifact checks before relying on source audit
  alone, cross-project comparison, new instrumentation, or reruns.
  State what observation is still missing, why it cannot be recovered, and how
  the next test distinguishes explanations. Bound inspection by the failure: a
  peer census of the anomalous structure is expected; blind scans of unrelated
  state are not. Lack of an obvious source bug alone does not justify
  switching projects.
- A known-good version, branch, or configuration of the same project is not
  subject to that ordering: diff it against the failing one alongside the
  artifact checks, list every difference on the failing path, and eliminate
  each one with a stated reason. Test each hypothesis against a passing case
  before reporting it.
- Give important observations stable IDs. Each active hypothesis must state
  which observations it explains, its gaps or required assumptions, a kill
  check, and the cheapest decisive next test.
- Widen before narrowing: list at least six candidates across layers (data
  layout, lifecycle/reset, persistence/flush, concurrency/ordering, build or
  configuration identity, capture artifact), and pattern-hunt the raw artifact
  without a hypothesis (strides, repeated values, fill patterns, boundaries,
  entries that differ from peers). Repeat when all active hypotheses die.
- After that pass, treat three active primary hypotheses as a strong default
  limit. Mark other candidates weakened, rejected, or superseded unless
  complexity justifies keeping more.
- Do not treat different builds, versions, products, datasets, or environments
  as controlled A/B evidence until the single-capture flow and configuration
  or source identity are established.

### Root-cause and fix gates

- Keep root cause `Open` when no model explains all key observations.
- Use `Provisional hypothesis` when one model covers the observations but
  still depends on unobserved runtime assumptions.
- Use `Confirmed` only when the decisive transition was directly observed or
  reproduced and plausible alternatives were killed.
- Call a change a root-cause fix only when it repairs the demonstrated
  violated invariant. Otherwise label it diagnostic instrumentation,
  reproduction aid, defensive mitigation, or speculative candidate.
- Record the violated invariant, restoration mechanism, expected observation
  changes, acceptance test, and validation actually run before promoting a
  fix to verified.

### Ledger ownership and closeout

Update the current snapshot in place; preserve experiments and corrections as
chronological evidence history. Supersede stale claims explicitly. Keep detailed
active reasoning in DEBUG rather than duplicating it in RECORD.

Before handoff, perform a contradiction review: check snapshot currency, clearly
superseded leading claims, root-cause/fix evidence, ledger agreement, and one
prioritized next decisive test. Report new evidence or eliminated hypotheses,
or the precise missing observation blocking progress; ledger or diagram updates
alone do not establish investigation progress. Root cause may remain open.
In the chat reply, lead with the plain-language judgment (what the problem is,
whether it is a product bug, what to do next) and a confidence word. Keep
observation IDs, evidence levels, and kill checks in DEBUG and link to them.
When resolved, retain the trace in DEBUG and put only a concise
root-cause/fix/verification summary in RECORD. If the global instructions
configure central agent memory and the resolution holds a Confirmed conclusion
reusable outside this project, propose one candidate line (what, scope, when
relevant) to the user. Write central memory only after the user approves.
<!-- END PROJECT CONTINUITY LEDGER -->
