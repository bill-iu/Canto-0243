from __future__ import annotations

from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[2]
WORKBENCH = ROOT / "client" / "src" / "workbench"


class WorkbenchClientSeamTests(unittest.TestCase):
    def test_workbench_view_joins_query_tabs(self) -> None:
        router = (ROOT / "client" / "src" / "ProductRouter.tsx").read_text(encoding="utf-8")
        page = (WORKBENCH / "WorkbenchPage.tsx").read_text(encoding="utf-8")
        self.assertIn("return <App />", router)
        self.assertIn("onOpenSearchLiteral", page)
        self.assertIn("workbenchPage", (ROOT / "client" / "src" / "app-page.ts").read_text(encoding="utf-8"))

    def test_fresh_workbench_route_reveals_editable_shell_before_lexicon_ready(self) -> None:
        page = (WORKBENCH / "WorkbenchPage.tsx").read_text(encoding="utf-8")
        self.assertIn("revealPwaShell", page)
        self.assertRegex(page, r"useEffect\(\(\) => \{[\s\S]{0,160}revealPwaShell\(\)")

    def test_apply_is_explicit_and_candidate_text_is_horizontal(self) -> None:
        page = (WORKBENCH / "WorkbenchPage.tsx").read_text(encoding="utf-8")
        compare = (WORKBENCH / "ComparePanel.tsx").read_text(encoding="utf-8")
        css = (WORKBENCH / "workbench-page.css").read_text(encoding="utf-8")
        self.assertIn("copy.applyCandidate", compare)
        self.assertIn("套用這個選擇", (WORKBENCH.parents[2] / "shared/workbench-i18n.mjs").read_text(encoding="utf-8"))
        self.assertIn("coordinator.actions.applyCandidate", page)
        self.assertIn("writing-mode: horizontal-tb", css)
        self.assertIn("word-break: keep-all", css)

    def test_product_boundary_rejects_auto_lyrics(self) -> None:
        page = (WORKBENCH / "WorkbenchPage.tsx").read_text(encoding="utf-8")
        cards = (WORKBENCH / "CandidateGrid.tsx").read_text(encoding="utf-8")
        boundary = page + cards
        self.assertTrue(
            "不會自動填入字面" in boundary or "由你揀，不代你寫" in boundary,
            msg="product boundary copy must stay on workbench",
        )
        self.assertNotIn("autoApply", page)
        self.assertNotIn("generateLyrics", page)

    def test_phase1_closeout_guards(self) -> None:
        page = (WORKBENCH / "WorkbenchPage.tsx").read_text(encoding="utf-8")
        cards = (WORKBENCH / "CandidateGrid.tsx").read_text(encoding="utf-8")
        canvas = (WORKBENCH / "SentenceCanvas.tsx").read_text(encoding="utf-8")
        compare = (WORKBENCH / "ComparePanel.tsx").read_text(encoding="utf-8")
        contracts = (WORKBENCH / "contracts.ts").read_text(encoding="utf-8")
        # Page size SSOT lives in contracts / candidate-session (not necessarily WorkbenchPage)
        self.assertIn("WORKBENCH_CANDIDATE_PAGE_SIZE", contracts)
        self.assertNotIn("limit: 120", page)
        self.assertNotIn("type: 'select', start: 0, width: 1", page)
        self.assertIn("載入更多", cards)
        self.assertIn("池內", cards)
        self.assertIn("放寬後結果", cards)
        self.assertIn("未有足夠近義資料", cards)
        self.assertIn("onToggleLock", canvas)
        self.assertIn("is-in-span", canvas)
        self.assertIn("onDoubleClick", canvas)
        self.assertIn("sentence-canvas__heading-actions", canvas)
        self.assertIn("span-hand-input", canvas)
        self.assertIn("span-hand-toggle", canvas)
        self.assertIn("canvas-clear-surfaces", canvas)
        self.assertIn("slot-reading-footer", canvas)
        self.assertIn("is-code-surface", canvas)
        self.assertIn("code-summary", canvas)
        self.assertIn("candidate-groups--sound-first", cards)
        self.assertIn("candidate-group__toggle", cards)
        self.assertNotIn("candidate-scroll", cards)
        self.assertNotIn("scrollResetKey", cards)
        self.assertNotIn("scrollTop = 0", cards)
        self.assertNotIn("candidateScrollResetKey", page)
        self.assertNotIn("scrollResetKey={candidateScrollResetKey}", page)
        self.assertIn("workbench-return-to-input", page)
        self.assertIn("IntersectionObserver", page)
        self.assertIn("scrollIntoView", page)
        self.assertNotIn("lineInputFormRef.current?.focus", page)
        self.assertIn("span-hand-input__actions", canvas)
        self.assertIn("line-input-form__undo", (WORKBENCH / "workbench-page.css").read_text(encoding="utf-8"))
        self.assertIn("copy.rank", compare)
        self.assertIn("排序順位", (WORKBENCH.parents[2] / "shared/workbench-i18n.mjs").read_text(encoding="utf-8"))
        self.assertIn("sourceRank", compare)
        self.assertIn("compareSoundOnlyCandidates", (WORKBENCH / "candidate-rank.ts").read_text(encoding="utf-8"))
        self.assertIn("sound_candidate_sort_key", (ROOT / "app" / "services" / "workbench" / "candidate_rank.py").read_text(encoding="utf-8"))
        candidate_groups = (WORKBENCH / "candidate-session" / "groups.ts").read_text(encoding="utf-8")
        self.assertIn("sound_only: filterByProjectPos", candidate_groups)
        self.assertIn("return rows.filter", (ROOT / "client" / "src" / "pos" / "filter.ts").read_text(encoding="utf-8"))
        # P2#4 candidate session owns load-more
        self.assertIn("candidates.loadMore", page)
        self.assertIn("engineTotal", page)

    def test_compact_entry_flow_is_shared_by_query_and_workbench(self) -> None:
        result_list = (ROOT / "client" / "src" / "result-list.tsx").read_text(encoding="utf-8")
        compact_entry = (ROOT / "client" / "src" / "compact-entry.ts").read_text(encoding="utf-8")
        cards = (WORKBENCH / "CandidateGrid.tsx").read_text(encoding="utf-8")
        shared_css = (ROOT / "shared" / "workbench.css").read_text(encoding="utf-8")
        workbench_css = (WORKBENCH / "workbench-page.css").read_text(encoding="utf-8")

        self.assertIn("compactEntryLength", compact_entry)
        self.assertIn("data-literal-length={compactEntryLength(group.literal)}", result_list)
        self.assertIn("data-literal-length={compactEntryLength(candidate.literal)}", cards)
        self.assertIn("candidate-card__literal", cards)
        self.assertIn("candidate-card__code", cards)
        self.assertNotIn("candidate-card--wide", cards)
        self.assertNotIn("candidate-card__jyutping", cards)
        self.assertNotIn("candidate-card__reason", cards)

        self.assertIn("display: flex", shared_css)
        self.assertIn("flex-wrap: wrap", shared_css)
        self.assertIn("inline-size: fit-content", shared_css)
        self.assertIn("min-inline-size: 44px", shared_css)
        self.assertIn("data-literal-length='medium'", shared_css)
        self.assertNotIn("data-literal-span", shared_css)
        self.assertNotIn("grid-template-columns: repeat(auto-fill, minmax(min(100%, 5.5em), 1fr))", shared_css)

        self.assertIn("display: flex", workbench_css)
        self.assertIn("flex-wrap: wrap", workbench_css)
        self.assertIn("inline-size: fit-content", workbench_css)
        self.assertIn("min-inline-size: 44px", workbench_css)
        self.assertNotIn("grid-template-columns: repeat(auto-fill, minmax(min(100%, 6.5rem), 1fr))", workbench_css)
        self.assertNotIn("grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr))", workbench_css)
        self.assertIn("flex: 0 0 calc((100% - 3.5rem) / 6)", workbench_css)
        self.assertIn("width: calc((100% - 3.5rem) / 6)", workbench_css)
        self.assertNotIn("grid-template-columns: repeat(6, minmax(0, 1fr))", workbench_css)
        self.assertNotIn(".candidate-scroll", workbench_css)
        self.assertNotIn("max-block-size: min(60dvh, 36rem)", workbench_css)
        self.assertNotIn("max-block-size: 52dvh", workbench_css)
        self.assertIn("scroll-margin-top", workbench_css)
        self.assertIn("env(safe-area-inset-bottom)", workbench_css)
        self.assertIn("--workbench-install-banner-clearance: 56px", workbench_css)
        self.assertIn(".app-shell.has-install-banner .workbench-return-to-input", workbench_css)
        self.assertIn("box-sizing: border-box", workbench_css)
        self.assertIn(".span-hand-input__actions", workbench_css)

    def test_phase2_bridge_and_shortcuts(self) -> None:
        page = (WORKBENCH / "WorkbenchPage.tsx").read_text(encoding="utf-8")
        compare = (WORKBENCH / "ComparePanel.tsx").read_text(encoding="utf-8")
        app = (ROOT / "client" / "src" / "App.tsx").read_text(encoding="utf-8")
        detail = (ROOT / "client" / "src" / "entry-detail" / "EntryDetailPanel.tsx").read_text(encoding="utf-8")
        bar = (WORKBENCH / "ConstraintBar.tsx").read_text(encoding="utf-8")
        css = (WORKBENCH / "workbench-page.css").read_text(encoding="utf-8")
        engine = (ROOT / "client" / "src" / "db" / "position-match" / "engine.ts").read_text(encoding="utf-8")
        self.assertIn("useWorkbenchInput", page)
        self.assertIn("consumeIngest", (WORKBENCH / "useWorkbenchInput.ts").read_text(encoding="utf-8"))
        # Candidate 04: lock intents route through the single coordinator owner.
        self.assertIn("useWorkbenchSessionCoordinator", page)
        self.assertIn("coordinator.actions.toggleLock", page)
        self.assertNotIn("slot.locked && slot.surface", page)
        self.assertIn("整段押韻", bar)
        self.assertIn("整段同聲母", bar)
        self.assertIn("跟原韻", bar)
        self.assertIn("跟原聲", bar)
        self.assertIn("復原", bar)
        self.assertIn("復原最近一次套用／放寬／手改", bar)
        self.assertIn("onUndo", bar)
        self.assertNotIn("末格同韻", bar)
        self.assertIn("copy.openSearch", compare)
        self.assertIn("在搜尋頁查看", (WORKBENCH.parents[2] / "shared/workbench-i18n.mjs").read_text(encoding="utf-8"))
        self.assertIn("tDetail('detail.putWorkbench'", detail)
        self.assertIn("openSearchTabWithQuery", app)
        self.assertIn("PutInWorkbenchModal", app)
        self.assertIn("ModeMenu", page)
        self.assertIn("HeaderHero", page)
        self.assertIn("BrandLogo", page)
        self.assertNotIn("返回查韻", page)
        self.assertIn("useWorkbenchTransfer", app)
        self.assertIn("consumeNavigate", (WORKBENCH / "useWorkbenchTransfer.ts").read_text(encoding="utf-8"))
        self.assertIn("writeNavigate", page)
        self.assertIn('value="m1">0243</option>', bar)
        self.assertIn("同音（預設）", bar)
        self.assertIn("指定碼", bar)
        # default mode m1 lives in session defaults after P1
        defaults = (WORKBENCH / "session" / "defaults.ts").read_text(encoding="utf-8")
        self.assertIn("mode: 'm1'", defaults)
        self.assertIn("var(--ink)", css)
        self.assertNotIn("--wb-ink", css)
        self.assertIn("workbench-route", css)
        self.assertIn("const sorted = await cooperativeSort", engine)
        self.assertNotIn("const phonemeSlot = !code ? firstPhonemeAnchorSlot(spec) : null", engine)
        self.assertNotRegex(page, r"consumeIngest[\s\S]{0,400}apply_candidate")

    def test_opfs_worker_loads_canonical_ranking_before_workbench_snapshots(self) -> None:
        worker = (
            ROOT / "client" / "src" / "db" / "opfs-vfs-worker.ts"
        ).read_text(encoding="utf-8")
        ranking_load = worker.index("await loadBrowserRankingIndex()")
        snapshot_reset = worker.index("workbenchSnapshots = new PwaCandidateSnapshotStore()", ranking_load)
        self.assertLess(ranking_load, snapshot_reset)


if __name__ == "__main__":
    unittest.main()
