/* ==========================================================================
 * Marginalia Review · 90-plugin
 * 主类：生命周期、事件总线、命令注册、数据流（store <-> CM state）、卸载清理。
 * ========================================================================== */

const { MarkdownView: NrMarkdownView } = nrObsidian;

class NoteReviewPlugin extends nrObsidian.Plugin {
	async onload() {
		await this.loadSettings();

		this.store = new NrReviewStore(this);
		this.cmViews = new WeakMap();
		// 编辑器 <-> 文件绑定必须挂在插件实例上（而不是 EditorView 上）：
		// 重载插件时 EditorView 实例不变，若把 __nrKey 写在 cm 上，
		// 新实例会误判「已加载」而跳过读盘，随后用空状态覆盖磁盘。
		this.cmBindings = new WeakMap();
		this.lastClear = null;
		this.lastGutterAnchor = null;
		this._syncTimer = nrTimerSlot();

		NR_RUNTIME.plugin = this;
		NR_RUNTIME.onGutterClick = (view, nodeIndex, ev) => this.handleGutterClick(view, nodeIndex, ev);
		NR_RUNTIME.onGutterHover = (view, nodeIndex, el, entering, ev) =>
			this.handleGutterHover(view, nodeIndex, el, entering, ev);

		this.registerEditorExtension(nrBuildEditorExtension());

		this.registerEvent(this.app.workspace.on('layout-change', () => this.scheduleSyncAll()));
		this.registerEvent(this.app.workspace.on('resize', () => this.scheduleSyncAll()));
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', () => {
				nrCloseActivePopover();
				nrCloseClearDialog();
				nrCloseExportPopover();
				this.scheduleSyncAll();
			})
		);
		this.registerEvent(
			this.app.workspace.on('file-open', () => {
				nrCloseActivePopover();
				nrCloseClearDialog();
				nrCloseExportPopover();
				this.scheduleSyncAll();
			})
		);
		this.registerEvent(this.app.workspace.on('window-open', () => this.scheduleSyncAll()));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.onVaultRename(file, oldPath)));
		this.registerEvent(this.app.vault.on('delete', (file) => this.onVaultDelete(file)));

		this.registerCommands();
		this.addSettingTab(new NrSettingsTab(this.app, this));

		this.app.workspace.onLayoutReady(() => {
			this.syncAllViews();
			if (this.store && typeof this.store.ensureIndex === 'function') this.store.ensureIndex();
		});
	}

	onunload() {
		nrTimerClear(this._syncTimer);
		const leaves = this.app.workspace.getLeavesOfType('markdown');
		for (const leaf of leaves) {
			const view = leaf.view;
			if (!view) continue;
			if (view.__nrRaf && view.__nrRafWin) {
				try {
					view.__nrRafWin.cancelAnimationFrame(view.__nrRaf);
				} catch (e) {
					/* 窗口已关闭 */
				}
			}
			view.__nrRaf = 0;
			view.__nrRafWin = null;
			const cm = view.editor && view.editor.cm;
			if (cm && cm.dom) {
				if (cm.dom.classList) {
					cm.dom.classList.remove(
						'nr-on',
						'nr-dim-on',
						'nr-gutter-top',
						'nr-gutter-center',
						'nr-native-linenums',
						'nr-gutter-left-of-numbers',
						'nr-gutter-right-of-numbers',
						'nr-hide-linenums',
						'nr-bar-gap-on'
					);
				}
				if (cm.dom.style && cm.dom.style.removeProperty) {
					cm.dom.style.removeProperty('--nr-dim-opacity');
					cm.dom.style.removeProperty('--nr-gutter-gap');
					cm.dom.style.removeProperty('--nr-bar-gap');
				}
				delete cm.dom.__nrVarSig;
			}
			if (view.__nrActionEl) {
				try {
					view.__nrActionEl.remove();
				} catch (e) {
					/* 忽略 */
				}
				view.__nrActionEl = null;
			}
			this.stopAutoMarkTimer(view);
			nrRemoveViewShell(view);
		}
		for (const off of this._scrollBindings || []) {
			try {
				off();
			} catch (e) {
				/* 忽略 */
			}
		}
		this._scrollBindings = [];
		nrHideBlockCapsule();
		nrHideInlineBar();
		nrHideSelectionToolbar();
		nrCloseActivePopover();
		nrCloseClearDialog();
		nrCloseExportPopover();
		if (this.store) {
			for (const path of Array.from(this.store.timers.keys())) this.store.flush(path);
		}
		NR_RUNTIME.plugin = null;
		NR_RUNTIME.onGutterClick = null;
		NR_RUNTIME.onGutterHover = null;
		this.lastGutterAnchor = null;
	}

	/* ---------------------------------------------------------------- 设置 */

	async loadSettings() {
		const raw = (await this.loadData()) || {};
		const merged = Object.assign({}, NR_DEFAULT_SETTINGS, raw);
		merged.language = raw.language === 'en' || raw.language === 'zh' ? raw.language : 'auto';
		nrSetLocale(merged.language);
		merged.statuses =
			Array.isArray(raw.statuses) && raw.statuses.length
				? raw.statuses.map((s) => ({
						id: s.id || nrUid('st'),
						label: s.label || s.id || nrT('common.statusFallback'),
						color: s.color || NR_NEUTRAL_COLOR,
						icon: s.icon || 'circle',
						countsAsDone: !!s.countsAsDone,
				  }))
				: nrDefaultStatusesForLocale(nrGetLocale());
		if (merged.statuses.length > 0 && !merged.statuses.some((s) => s.countsAsDone)) {
			merged.statuses[0].countsAsDone = true;
		}
		const nonDoneFallback =
			merged.statuses.find((s) => s.id === 'issue' && !s.countsAsDone) ||
			merged.statuses.filter((s) => !s.countsAsDone).pop() ||
			null;
		if (typeof raw.autoNoteStatusId === 'string') {
			if (raw.autoNoteStatusId === '') {
				merged.autoNoteStatusId = '';
			} else if (merged.statuses.some((s) => s.id === raw.autoNoteStatusId && !s.countsAsDone)) {
				merged.autoNoteStatusId = raw.autoNoteStatusId;
			} else {
				merged.autoNoteStatusId = nonDoneFallback ? nonDoneFallback.id : '';
			}
		} else {
			if (raw.autoIssueOnNote === false) merged.autoNoteStatusId = '';
			else merged.autoNoteStatusId = nonDoneFallback ? nonDoneFallback.id : '';
		}
		delete merged.autoIssueOnNote;
		if (
			typeof raw.autoInlineCommentStatusId === 'string' &&
			raw.autoInlineCommentStatusId &&
			merged.statuses.some((s) => s.id === raw.autoInlineCommentStatusId && !s.countsAsDone)
		) {
			merged.autoInlineCommentStatusId = raw.autoInlineCommentStatusId;
		} else {
			merged.autoInlineCommentStatusId = '';
		}
		if (typeof merged.dimOpacity !== 'number') merged.dimOpacity = 0.6;
		// 旧版本默认值是 0.48（一个不好理解的档位）；未改过设置的用户一次性迁到 0.6
		if (!raw.rev && merged.dimOpacity === 0.48) merged.dimOpacity = 0.6;
		// v1.0.1 起默认完成态绿色从高饱和 #10b981 降饱和为 #4d9a78（仅一次性迁移旧默认）
		if ((raw.rev || 0) < 2) {
			const conf = merged.statuses.find((s) => s.id === 'confirmed');
			if (conf && String(conf.color || '').toLowerCase() === '#10b981') {
				conf.color = '#4d9a78';
			}
			merged.rev = 2;
		}
		if (typeof merged.hoverDelay !== 'number') merged.hoverDelay = 120;
		if (merged.gutterAlign !== 'center') merged.gutterAlign = 'top';
		if (typeof merged.gutterGap !== 'number' || !Number.isFinite(merged.gutterGap)) {
			merged.gutterGap = 4;
		}
		if (typeof merged.barGap !== 'number' || !Number.isFinite(merged.barGap)) {
			merged.barGap = 4;
		} else {
			merged.barGap = nrClamp(Math.round(merged.barGap), 0, 24);
		}
		if (
			merged.gutterPosition !== 'right-of-numbers' &&
			merged.gutterPosition !== 'hide-numbers'
		) {
			merged.gutterPosition = 'left-of-numbers';
		}
		if (typeof merged.drawerWidth !== 'number' || !Number.isFinite(merged.drawerWidth)) {
			merged.drawerWidth = 250;
		}
		if (typeof merged.memoWidth !== 'number' || !Number.isFinite(merged.memoWidth)) {
			merged.memoWidth = 420;
		} else {
			merged.memoWidth = nrClamp(Math.round(merged.memoWidth), 280, 720);
		}
		if (typeof merged.memoHeight !== 'number' || !Number.isFinite(merged.memoHeight)) {
			merged.memoHeight = 280;
		} else {
			merged.memoHeight = nrClamp(Math.round(merged.memoHeight), 180, 640);
		}
		const validMemoPos = ['top-right', 'bottom-right', 'top-left', 'bottom-left', 'custom'];
		if (!validMemoPos.includes(merged.memoPosition)) {
			merged.memoPosition = 'top-right';
		}
		if (
			raw.memoCustomPos &&
			typeof raw.memoCustomPos === 'object' &&
			typeof raw.memoCustomPos.rx === 'number' &&
			Number.isFinite(raw.memoCustomPos.rx) &&
			typeof raw.memoCustomPos.ry === 'number' &&
			Number.isFinite(raw.memoCustomPos.ry)
		) {
			merged.memoCustomPos = {
				rx: nrClamp(raw.memoCustomPos.rx, 0, 1),
				ry: nrClamp(raw.memoCustomPos.ry, 0, 1),
			};
		} else {
			merged.memoCustomPos = null;
			if (merged.memoPosition === 'custom') merged.memoPosition = 'top-right';
		}
		if (typeof merged.preserveScrollOnExternalEdit !== 'boolean') {
			merged.preserveScrollOnExternalEdit = true;
		}
		if (merged.paragraphSplit !== 'single' && merged.paragraphSplit !== 'blank') {
			merged.paragraphSplit = 'auto';
		}
		const rawExport =
			raw.exportOptions && typeof raw.exportOptions === 'object'
				? raw.exportOptions
				: raw.aiExport && typeof raw.aiExport === 'object'
				? raw.aiExport
				: {};
		merged.exportOptions = {
			includeMemo: rawExport.includeMemo !== false,
			includeComments: rawExport.includeComments !== false,
			includeStatusIds: Array.isArray(rawExport.includeStatusIds)
				? rawExport.includeStatusIds.filter((x) => typeof x === 'string' && x)
				: [],
			includeAiPrompt: rawExport.includeAiPrompt !== false,
		};
		merged.aiPromptTemplate = typeof raw.aiPromptTemplate === 'string' ? raw.aiPromptTemplate : '';
		merged.topbarChips =
			raw.topbarChips && typeof raw.topbarChips === 'object' ? Object.assign({}, raw.topbarChips) : {};
		const rawTools = raw.topbarTools && typeof raw.topbarTools === 'object' ? raw.topbarTools : {};
		merged.topbarTools = {};
		for (const t of NR_TOPBAR_TOOLS) {
			merged.topbarTools[t.id] = rawTools[t.id] !== false;
		}
		delete merged.aiExport;
		this.settings = merged;
	}

	async saveSettings() {
		this._statusSig = null;
		await this.saveData(this.settings);
		if (
			this._commandsRegistered &&
			typeof this.addCommand === 'function' &&
			typeof this.removeCommand === 'function'
		) {
			this.syncStatusCommands();
		}
		this.syncAllViews();
	}

	/** 当前状态配置的签名（惰性计算并缓存，设置改动时置空） */
	statusSignature() {
		if (!this._statusSig) this._statusSig = nrStatusSignature(this.settings.statuses);
		return this._statusSig;
	}

	doneStatusId() {
		const list = this.settings.statuses || [];
		const done = list.find((s) => s.countsAsDone);
		return done ? done.id : null;
	}

	/** 完成态的显示名，用于圆点 tooltip / 弹窗等文案 */
	doneStatusLabel() {
		const status = nrStatusById(this.settings.statuses, this.doneStatusId());
		return status ? status.label : nrT('status.confirmed');
	}

	/**
	 * 默认的「待跟进」非完成态：
	 * 1) 优先取用户指定的 autoNoteStatusId（前提是仍存在且未计入完成）；
	 * 2) 否则优先内置 id 'issue'（前提是未计入完成）；
	 * 3) 否则取最后一个未计入完成的状态（全为完成态则返回 null）。
	 */
	issueStatusId() {
		const list = this.settings.statuses || [];
		const chosen = typeof this.settings.autoNoteStatusId === 'string' ? this.settings.autoNoteStatusId : '';
		if (chosen && list.some((s) => s.id === chosen && !s.countsAsDone)) return chosen;
		const explicit = list.find((s) => s.id === 'issue' && !s.countsAsDone);
		if (explicit) return explicit.id;
		const notDone = list.filter((s) => !s.countsAsDone);
		if (notDone.length) return notDone[notDone.length - 1].id;
		return null;
	}

	/** 写段落备注时自动赋予的状态 id；用户显式选了「不自动标记」则返回 null */
	autoNoteStatusId() {
		const list = this.settings.statuses || [];
		if (typeof this.settings.autoNoteStatusId === 'string') {
			if (!this.settings.autoNoteStatusId) return null;
			return list.some((s) => s.id === this.settings.autoNoteStatusId && !s.countsAsDone)
				? this.settings.autoNoteStatusId
				: null;
		}
		// 兼容旧结构（例如单测 harness 未显式设置 autoNoteStatusId）
		if (this.settings.autoIssueOnNote === false) return null;
		return this.issueStatusId();
	}

	/** 写行内批注时自动赋予所属段落的状态 id；未开启则返回 null */
	autoInlineCommentStatusId() {
		const list = this.settings.statuses || [];
		const cur = this.settings.autoInlineCommentStatusId;
		if (typeof cur !== 'string' || !cur) return null;
		return list.some((s) => s.id === cur && !s.countsAsDone) ? cur : null;
	}

	/** 当状态被删除或改勾选「计入完成」后，自动把失效的 autoNoteStatusId / autoInlineCommentStatusId 迁回可用非完成态或关闭 */
	reconcileAutoNoteStatus() {
		const list = this.settings.statuses || [];
		const cur = this.settings.autoNoteStatusId;
		if (typeof cur === 'string' && cur && !list.some((s) => s.id === cur && !s.countsAsDone)) {
			this.settings.autoNoteStatusId = this.issueStatusId() || '';
		}
		const curInline = this.settings.autoInlineCommentStatusId;
		if (
			typeof curInline === 'string' &&
			curInline &&
			!list.some((s) => s.id === curInline && !s.countsAsDone)
		) {
			this.settings.autoInlineCommentStatusId = '';
		}
	}

	/** Obsidian 是否开启了原生行号 */
	nativeLineNumbersOn(cm) {
		return nrNativeLineNumbersOn(this.app, cm);
	}

	/** 当前是否应按单回车切分普通自然段 */
	shouldSplitSingleLine() {
		return nrShouldSplitSingleLine(this.app, this.settings && this.settings.paragraphSplit);
	}

	/** 同步边槽布局（圆点在行号左/右、是否隐藏行号） */
	applyGutterLayout(cm) {
		if (!cm) return;
		nrSyncGutterLayout(cm, this.settings, this.nativeLineNumbersOn(cm));
	}

	/* -------------------------------------------------------- 视图参数解析 */

	/**
	 * 统一视图解析器：接受 Obsidian MarkdownView 或 CM6 EditorView。
	 * CM6 扩展（边槽、工具条、编辑器事件）回传的永远是 EditorView，
	 * 而插件的数据动作都基于 MarkdownView，这里做唯一收口。
	 */
	resolveMarkdownView(viewOrCm) {
		if (!viewOrCm) return null;
		// 已是 MarkdownView（有 editor）或至少像 ItemView（有 contentEl/file）
		if (viewOrCm.editor || viewOrCm.contentEl) return viewOrCm;
		// CM6 EditorView：有 state + dom
		if (viewOrCm.state && viewOrCm.dom) {
			let view = this.cmViews.get(viewOrCm);
			if (!view) {
				view = this.findMarkdownViewForCm(viewOrCm);
				if (view) this.cmViews.set(viewOrCm, view);
			}
			return view || null;
		}
		return null;
	}

	/* ------------------------------------------------------------ 视图同步 */

	scheduleSyncAll() {
		if (this._syncTimer && this._syncTimer.id) return;
		const win = nrGetDomEnv(this.app.workspace.containerEl).win;
		nrTimerSet(this._syncTimer, win, () => this.syncAllViews(), 120);
	}

	syncAllViews() {
		if (!this.app || !this.app.workspace) return;
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file) continue;
			this.ensureViewAction(view);
			const cm = view.editor && view.editor.cm;
			if (cm) {
				this.cmViews.set(cm, view);
				this.attachEditor(cm);
			}
			this.refreshView(view);
		}
	}

	refreshAllViews() {
		this.syncAllViews();
	}

	invalidateAllShells() {
		if (!this.app || !this.app.workspace) return;
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const shell = leaf.view && leaf.view.__nrShell;
			if (shell) {
				shell.topSig = '';
				shell.drawerSig = '';
			}
		}
	}

	ensureViewAction(view) {
		if (!view || typeof view.addAction !== 'function') return;
		if (view.__nrActionEl && view.__nrActionEl.isConnected) return;
		const el = view.addAction('list-checks', nrT('action.toggle'), (ev) => {
			if (ev && ev.preventDefault) ev.preventDefault();
			this.toggleReviewMode(view);
		});
		if (!el) return;
		el.addClass('nr-view-toggle-btn');
		view.__nrActionEl = el;
	}

	refreshView(view) {
		if (!view) return;
		const cm = view.editor && view.editor.cm;
		if (cm) {
			nrApplyEditorVars(cm, this.settings);
			this.applyGutterLayout(cm);
		}
		// 状态没绑定到本文件（重载插件 / 编辑器被重建）→ 重新读盘，
		// 否则标记虽然还在磁盘上，界面上却一条都不显示。
		if (cm && view.file) {
			const raw = nrViewState(view);
			if (!raw || raw.key !== view.file.path) {
				const now = Date.now();
				if (!view.__nrReloadAt || now - view.__nrReloadAt > 500) {
					view.__nrReloadAt = now;
					this.attachEditor(cm);
				}
			}
		}

		this.syncAutoMarkTimer(view);
		const value = nrViewState(view);
		// 设置页改了状态名称/颜色/图标：把新配置推进编辑器，装饰会随之重建。
		// 签名在保存设置时算一次，这里只做字符串比较，不再每次 stringify。
		const wantSingleLine = this.shouldSplitSingleLine();
		if (
			cm &&
			value &&
			(value.statusSig !== this.statusSignature() || !!value.singleLineParagraphs !== wantSingleLine)
		) {
			cm.dispatch({
				effects: nrEffectPatch.of({
					statuses: this.settings.statuses,
					singleLineParagraphs: wantSingleLine,
				}),
			});
			return;
		}
		const enabled = !!(value && value.enabled);
		const hasData = !!(
			value &&
			(value.marks.length > 0 || value.inlineMarks.length > 0 || String(value.noteMemo || '').trim())
		);
		const el = view.__nrActionEl;
		if (el) {
			el.classList.toggle('is-active', enabled);
			el.classList.toggle('nr-has-data', hasData && !enabled);
			el.setAttribute(
				'aria-label',
				enabled ? nrT('action.disable') : hasData ? nrT('action.resume') : nrT('action.enable')
			);
		}
		nrRefreshViewShell(this, view);
	}

	/** 审阅数据读取失败：提示一次，并让该笔记停写，避免空数据覆盖磁盘 */
	notifyStoreFailure(filePath) {
		const key = `fail:${filePath}`;
		if (!this._notified) this._notified = new Set();
		if (this._notified.has(key)) return;
		this._notified.add(key);
		new Notice(nrT('notice.storeFailure', { path: filePath }), 8000);
	}

	/* -------------------------------------------------------- 编辑器 <-> 文件 */

	findMarkdownViewForCm(cm) {
		if (!cm) return null;
		// 第一轮：精确匹配 view.editor.cm（最可靠，嵌入编辑器不会误命中）
		let exact = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (exact) return;
			const view = leaf.view;
			if (!view) return;
			if (view.getViewType && view.getViewType() !== 'markdown') return;
			if (view.editor && view.editor.cm === cm) exact = view;
		});
		if (exact) return exact;

		// 第二轮：DOM 包含关系兜底（例如 view.editor.cm 尚未就绪）
		let contained = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (contained) return;
			const view = leaf.view;
			if (!view || !view.containerEl || !cm.dom) return;
			if (view.getViewType && view.getViewType() !== 'markdown') return;
			if (view.containerEl.contains(cm.dom)) contained = view;
		});
		return contained;
	}

	attachEditor(cm) {
		if (!cm || !cm.state) return;
		let view = this.cmViews.get(cm);
		if (!view) {
			view = this.findMarkdownViewForCm(cm);
			if (view) this.cmViews.set(cm, view);
		}
		if (!view || !view.file) return;
		this.bindScrollAnchor(cm);
		const path = view.file.path;
		const binding = this.cmBindings.get(cm);
		const value = cm.state.field(nrStateField, false);
		// Obsidian 重载外部文件时可能整体重建 EditorState：StateField 会被重新
		// create 成空值，但 EditorView 与绑定都还在。只看绑定会误判「已加载」，
		// 后续任何操作都会把空状态写回磁盘 —— 所以必须同时检查 state 是否已绑定。
		const bound = !!(value && value.key === path);
		if (binding && binding.path === path && (bound || binding.promise)) return;
		const next = { path, token: 0, promise: null };
		this.cmBindings.set(cm, next);
		const done = () => {
			next.promise = null;
		};
		next.promise = this.loadInto(cm, path, next).then(done, done);
	}

	async loadInto(cm, path, binding) {
		const b = binding || this.cmBindings.get(cm);
		if (b) b.token += 1;
		const token = b ? b.token : 0;
		const data = await this.store.load(path);
		if (b && b.token !== token) return;
		// 注意：这里不再用 value.key === path 提前返回。
		// 绑定表本身已保证同一实例只加载一次；而插件重载后绑定表是新的，
		// 此时编辑器里可能还留着上一次的 key，提前返回就会跳过读盘。
		cm.dispatch({
			effects: nrEffectPatch.of({
				key: path,
				enabled: data.reviewEnabled === true,
				dim: data.dimConfirmed === true,
				autoMark: data.autoMarkOnScroll === true,
				noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
				statuses: this.settings.statuses,
				singleLineParagraphs: this.shouldSplitSingleLine(),
				marks: data.blockMarks || [],
				inlineMarks: data.inlineMarks || [],
			}),
		});

		// 重载插件时 Obsidian 可能还没把本扩展装回编辑器：此时 patch 会被
		// 直接丢弃，状态停在「未绑定」。稍后重试几次，别让标记一直不显示。
		const applied = cm.state.field(nrStateField, false);
		if (b) {
			if (applied && applied.key === path) {
				b.retries = 0;
			} else if ((b.retries || 0) < 6) {
				b.retries = (b.retries || 0) + 1;
				const win = nrGetDomEnv(cm.dom).win;
				win.setTimeout(() => {
					const cur = this.cmBindings.get(cm);
					if (cur !== b || b.token !== token) return;
					this.attachEditor(cm);
				}, 150);
			}
		}

		const view = this.cmViews.get(cm);
		if (view) this.refreshView(view);
	}

	async ensureReady(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return false;
		const cm = view && view.editor ? view.editor.cm : null;
		if (!cm || !view.file) return false;
		const path = view.file.path;
		let binding = this.cmBindings.get(cm);
		const current = cm.state.field(nrStateField, false);
		const storeReady = this.store.isLoaded(path) || this.store.isFailed(path);
		const bound = !!(current && current.key === path && storeReady);
		if (!binding || binding.path !== path || (!bound && !binding.promise)) {
			binding = { path, token: 0, promise: null };
			this.cmBindings.set(cm, binding);
			const done = () => {
				binding.promise = null;
			};
			binding.promise = this.loadInto(cm, path, binding).then(done, done);
		}
		// 必须等读盘 + patch 落地：否则动作会作用在空状态上，写盘时抹掉整篇标记
		if (binding.promise) {
			try {
				await binding.promise;
			} catch (e) {
				/* loadInto 内部已兜底 */
			}
		}
		const after = cm.state.field(nrStateField, false);
		if (after && after.nodesStale) {
			cm.dispatch({ effects: nrEffectPatch.of({ refreshNodes: true }) });
		}
		return true;
	}

	onEditorUpdate(update) {
		const cm = update.view;
		if (!this.cmViews.has(cm)) {
			const view = this.findMarkdownViewForCm(cm);
			if (view) this.cmViews.set(cm, view);
		}
		this.attachEditor(cm);
		const view = this.cmViews.get(cm);
		if (!view) return;
		if (update.docChanged) {
			const value = cm.state.field(nrStateField, false);
			// 外部改写会让编辑器整体重排，先记下变更前的锚点再恢复
			if (value && value.enabled && value.externalBulk && this.settings.preserveScrollOnExternalEdit) {
				this.restoreScroll(view, value);
			}
		}
		this.scheduleRefresh(view);
		if (update.docChanged) this.persistView(view, { fromDocChange: true });
	}

	scheduleRefresh(view) {
		if (view.__nrRaf) return;
		const win = nrGetDomEnv(view.contentEl).win;
		view.__nrRafWin = win;
		view.__nrRaf = win.requestAnimationFrame(() => {
			view.__nrRaf = 0;
			view.__nrRafWin = null;
			this.refreshView(view);
		});
	}

	persistView(view, opts) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value || !view.file) return;
		const path = view.file.path;
		const cm = view.editor && view.editor.cm;
		// 尚未从磁盘读完（插件刚重载 / 首次打开）→ 一律不写，
		// 否则会把「空状态」当成用户操作写回去，抹掉整篇标记
		if (!this.store.isLoaded(path)) return;
		// 本视图还没把磁盘数据装进来（新建 / 被重建）→ 写回去就是清空
		if (value.key !== path) return;

		// 同一篇笔记可能同时开在主窗口与浮窗。外部改写会让两个视图同时收到
		// 文档变更，陈旧的那个视图会把另一边的标记整体覆盖掉。
		// 文档变更只让「正在编辑的那个视图」写盘，其余视图随后从磁盘同步。
		if (opts && opts.fromDocChange && cm && !cm.hasFocus && this.hasFocusedSibling(path, cm)) {
			return;
		}
		let data = this.store.get(path);
		if (!data) {
			data = this.store.emptyData(path);
			this.store.cache.set(path, data);
		}
		// 外部改写让标记缩水：覆盖前先把旧数据留一份，避免用户数据被静默抹掉
		if (value.externalDrop && value.externalDrop.lost > 0) {
			this.backupBeforeOverwrite(path, value.externalDrop);
		}
		data.filePath = path;
		data.reviewEnabled = !!value.enabled;
		data.dimConfirmed = !!value.dim;
		data.autoMarkOnScroll = !!value.autoMark;
		data.noteMemo = typeof value.noteMemo === 'string' ? value.noteMemo : '';
		data.blockMarks = value.marks.map(nrStripRuntimeFields);
		data.inlineMarks = value.inlineMarks.map(nrStripRuntimeFields);
		this.store.scheduleSave(path, 500);
		this.syncSiblingViews(path, cm);
	}

	/** 同一文件是否还有另一个正在编辑的视图 */
	hasFocusedSibling(path, cm) {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file || view.file.path !== path) continue;
			const other = view.editor && view.editor.cm;
			if (!other || other === cm) continue;
			if (other.hasFocus) return true;
		}
		return false;
	}

	/** 把刚写盘的数据推给同一文件的其它视图，避免它们停留在旧标记上 */
	syncSiblingViews(path, sourceCm) {
		const data = this.store.get(path);
		if (!data) return;
		const flags = {
			enabled: data.reviewEnabled === true,
			dim: data.dimConfirmed === true,
			autoMark: data.autoMarkOnScroll === true,
			noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
		};
		const want = nrMarkSignature(data.blockMarks, data.inlineMarks, flags);
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file || view.file.path !== path) continue;
			const cm = view.editor && view.editor.cm;
			if (!cm || cm === sourceCm) continue;
			const value = cm.state.field(nrStateField, false);
			if (!value) continue;
			const have = nrMarkSignature(value.marks, value.inlineMarks, {
				enabled: value.enabled === true,
				dim: value.dim === true,
				autoMark: value.autoMark === true,
				noteMemo: typeof value.noteMemo === 'string' ? value.noteMemo : '',
			});
			if (have === want) continue;
			this.cmBindings.set(cm, { path, token: 0, promise: null });
			cm.dispatch({
				effects: nrEffectPatch.of({
					key: path,
					enabled: flags.enabled,
					dim: flags.dim,
					autoMark: flags.autoMark,
					noteMemo: flags.noteMemo,
					statuses: this.settings.statuses,
					marks: data.blockMarks || [],
					inlineMarks: data.inlineMarks || [],
				}),
			});
		}
	}

	/* ------------------------------------------------------------ 段落操作 */

	makeBlockMark(node, statusId) {
		const now = Date.now();
		return {
			id: nrUid('bm'),
			statusId: statusId || null,
			note: '',
			resolved: false,
			startLine: node.startLine,
			blockType: node.type,
			headingPath: node.headingPath.slice(),
			fingerprint: node.fingerprint,
			textHash: node.textHash,
			isOrphaned: false,
			createdAt: now,
			updatedAt: now,
		};
	}

	dispatchMarks(view, marks, extra) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField, false);
		const patch = Object.assign({ marks, statuses: this.settings.statuses }, extra || {});
		if (value && !value.enabled) patch.enabled = true;
		cm.dispatch({ effects: nrEffectPatch.of(patch) });
		this.persistView(view);
		this.refreshView(view);
	}

	async setBlockStatus(view, nodeIndex, statusId, opts) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		if (nodeIndex < 0 || nodeIndex >= value.nodes.length) return;
		if (opts && opts.shiftKey) {
			const anchor = this.lastGutterAnchor;
			if (
				anchor &&
				view.file &&
				anchor.path === view.file.path &&
				anchor.nodeIndex >= 0 &&
				anchor.nodeIndex < value.nodes.length
			) {
				return this.setBlockStatusRange(view, anchor.nodeIndex, nodeIndex, statusId);
			}
		}
		const marks = value.marks.map(nrCloneMark);
		const existing = marks.find((m) => m._nodeIndex === nodeIndex);
		const target = statusId;
		let cleared = false;

		if (existing && existing.statusId === target) {
			existing.statusId = null;
			existing.updatedAt = Date.now();
			cleared = true;
			if (!existing.note) {
				const at = marks.indexOf(existing);
				if (at >= 0) marks.splice(at, 1);
			}
		} else if (existing) {
			existing.statusId = target;
			existing.updatedAt = Date.now();
		} else {
			const node = value.nodes[nodeIndex];
			marks.push(this.makeBlockMark(node, target));
		}
		this.dispatchMarks(view, marks);
		if (view.file) this.lastGutterAnchor = { path: view.file.path, nodeIndex, cleared };
	}

	async setBlockStatusRange(view, fromIndex, toIndex, statusId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const len = value.nodes.length;
		if (!len || fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len) return;

		const lo = Math.min(fromIndex, toIndex);
		const hi = Math.max(fromIndex, toIndex);
		const now = Date.now();
		const marks = value.marks.map(nrCloneMark);
		const byIdx = new Map();
		for (const m of marks) {
			if (m._nodeIndex >= 0) byIdx.set(m._nodeIndex, m);
		}
		const pruned = new Set();

		const hasAncestorInRange = (idx) => {
			let p = value.nodes[idx].parentIndex;
			let guard = 0;
			while (p !== null && p !== undefined && guard < 10000) {
				guard += 1;
				if (p >= lo && p <= hi) return true;
				p = value.nodes[p].parentIndex;
			}
			return false;
		};

		for (let i = lo; i <= hi; i++) {
			const existing = byIdx.get(i);
			if (statusId === null || hasAncestorInRange(i)) {
				if (existing) {
					existing.statusId = null;
					existing.updatedAt = now;
					if (!existing.note) pruned.add(existing);
				}
			} else if (existing) {
				existing.statusId = statusId;
				existing.updatedAt = now;
			} else {
				const created = this.makeBlockMark(value.nodes[i], statusId);
				marks.push(created);
				byIdx.set(i, created);
			}
		}

		const nextMarks = pruned.size ? marks.filter((m) => !pruned.has(m)) : marks;
		this.dispatchMarks(view, nextMarks);
		if (view.file) this.lastGutterAnchor = { path: view.file.path, nodeIndex: toIndex, cleared: statusId === null };
	}

	async setBlockNote(view, nodeIndex, text, markId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const trimmed = String(text == null ? '' : text).trim();
		const marks = value.marks.map(nrCloneMark);
		const existing = markId
			? marks.find((m) => m.id === markId)
			: marks.find((m) => m._nodeIndex === nodeIndex);

		if (!trimmed) {
			if (!existing) return;
			existing.note = '';
			existing.resolved = false;
			existing.updatedAt = Date.now();
			if (!existing.statusId) {
				const at = marks.indexOf(existing);
				if (at >= 0) marks.splice(at, 1);
			}
		} else if (existing) {
			const hadNote = !!(existing.note && String(existing.note).trim());
			existing.note = trimmed;
			existing.updatedAt = Date.now();
			// 仅在「从无到有新增备注」时重置未解决并触发自动标态；改已有备注措辞保持原 resolved 与段落状态
			if (!hadNote) {
				existing.resolved = false;
				const targetId = this.autoNoteStatusId();
				if (targetId && existing._nodeIndex >= 0) {
					const eff = value.effective[existing._nodeIndex];
					const alreadyActionable = !!(
						eff &&
						eff.statusId &&
						!nrIsDoneStatus(value.statuses, eff.statusId)
					);
					if (!alreadyActionable) existing.statusId = targetId;
				}
			}
		} else {
			if (nodeIndex < 0 || nodeIndex >= value.nodes.length) return;
			const node = value.nodes[nodeIndex];
			const mark = this.makeBlockMark(node, null);
			mark.note = trimmed;
			const targetId = this.autoNoteStatusId();
			if (targetId) {
				const eff = value.effective[nodeIndex];
				const alreadyActionable = !!(
					eff &&
					eff.statusId &&
					!nrIsDoneStatus(value.statuses, eff.statusId)
				);
				if (!alreadyActionable) mark.statusId = targetId;
			}
			marks.push(mark);
		}
		this.dispatchMarks(view, marks);
	}

	async clearBlockMark(view, nodeIndex) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const marks = value.marks
			.filter((m) => !(m._nodeIndex === nodeIndex))
			.map(nrCloneMark);
		this.dispatchMarks(view, marks);
	}

	openBlockNote(view, nodeIndex, anchorEl, markId, rect) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const mark = markId
			? value.marks.find((m) => m.id === markId)
			: value.marks.find((m) => m._nodeIndex === nodeIndex);
		const node = nodeIndex >= 0 ? value.nodes[nodeIndex] : null;
		const idx = mark ? mark._nodeIndex : nodeIndex;
		if (idx < 0 && !mark) return;
		const expectedPath = view.file ? view.file.path : '';
		const guard = (fn) => (...args) => {
			if (!view.file || view.file.path !== expectedPath) return;
			return fn(...args);
		};

		nrOpenCommentPopover({
			anchorEl: anchorEl || view.contentEl,
			rect,
			title: nrT('popover.blockNoteTitle'),
			excerpt: node
				? nrTruncate(nrStripMarkdown(node.rawHeadLine) || node.rawHeadLine.trim(), 140)
				: mark
				? nrTruncate(mark.fingerprint || '', 140)
				: '',
			initialText: mark ? mark.note : '',
			isResolved: !!(mark && mark.resolved),
			allowResolve: !!(mark && mark.note),
			allowDelete: !!(mark && mark.note),
			onSubmit: guard((text) => this.setBlockNote(view, idx, text, mark ? mark.id : null)),
			onResolve: guard(() => this.toggleBlockNoteResolved(view, idx, mark ? mark.id : null)),
			onDelete: guard(() => {
				if (!mark || !mark.note) return;
				const prevMark = nrCloneMark(mark);
				const prevNote = mark.note;
				const prevResolved = mark.resolved === true;
				this.setBlockNote(view, idx, '', mark.id);
				nrShowActionNotice(
					nrT('notice.noteDeleted'),
					nrT('notice.undoBtn'),
					async () => {
						if (!view.file || view.file.path !== expectedPath) return;
						if (!(await this.ensureReady(view))) return;
						const cm = view.editor && view.editor.cm;
						if (!cm) return;
						const cur = cm.state.field(nrStateField);
						const marks = cur.marks.map(nrCloneMark);
						const existing = marks.find(
							(m) => m.id === prevMark.id || (idx >= 0 && m._nodeIndex === idx)
						);
						if (existing) {
							existing.note = prevNote;
							existing.resolved = prevResolved;
							existing.updatedAt = Date.now();
						} else {
							prevMark.note = prevNote;
							prevMark.resolved = prevResolved;
							prevMark.updatedAt = Date.now();
							marks.push(prevMark);
						}
						this.dispatchMarks(view, marks);
						new Notice(nrT('notice.noteRestored'), 2500);
					},
					8000
				);
			}),
		});
	}

	/* ------------------------------------------------------------ 划词操作 */

	makeInlineMark(state, value, from, to, styles, color, comment) {
		const text = state.doc.toString();
		const coords = nrComputeInlineCoords(text, from, to);
		const selectedText = text.slice(from, to);
		const nodeIdx = nrFindNodeIndexForPos(value.nodes, from);
		const node = value.nodes[nodeIdx];
		let occurrenceIndex = 0;
		let at = text.indexOf(selectedText);
		while (at !== -1 && at < from) {
			occurrenceIndex += 1;
			at = text.indexOf(selectedText, at + 1);
		}
		const now = Date.now();
		const styleList = Array.isArray(styles) ? styles.filter(Boolean) : styles ? [styles] : [];
		return {
			id: nrUid('im'),
			styles: styleList,
			color: color || NR_PRESET_COLORS[0],
			comment: comment || '',
			resolved: false,
			startLine: coords.startLine,
			startChar: coords.startChar,
			endLine: coords.endLine,
			endChar: coords.endChar,
			selectedText,
			contextBefore: text.slice(Math.max(0, from - 40), from),
			contextAfter: text.slice(to, Math.min(text.length, to + 40)),
			headingPath: node ? node.headingPath.slice() : [],
			occurrenceIndex,
			isOrphaned: false,
			createdAt: now,
			updatedAt: now,
		};
	}

	dispatchInline(view, inlineMarks, extra) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField, false);
		const patch = Object.assign({ inlineMarks, statuses: this.settings.statuses }, extra || {});
		if (value && !value.enabled) patch.enabled = true;
		cm.dispatch({ effects: nrEffectPatch.of(patch) });
		this.persistView(view);
		this.refreshView(view);
	}

	/** 写入非空行内批注时，按设置计算所属段落的新 marks（已有未完成态则不动） */
	applyAutoStatusForInline(value, fromPos, toPos, targetId) {
		if (!targetId || !value || !value.nodes || !value.nodes.length) return null;
		const start = typeof fromPos === 'number' ? fromPos : -1;
		const end = typeof toPos === 'number' && toPos >= start ? toPos : start;
		if (start < 0) return null;
		let nodeIdx = -1;
		for (let i = 0; i < value.nodes.length; i++) {
			const n = value.nodes[i];
			if (n.to < start) continue;
			if (n.from > end) break;
			if (end > start && n.to === start) continue;
			nodeIdx = i;
			break;
		}
		if (nodeIdx < 0) return null;
		const eff = value.effective && value.effective[nodeIdx];
		if (eff && eff.statusId && !nrIsDoneStatus(value.statuses, eff.statusId)) return null;
		const marks = value.marks.map(nrCloneMark);
		const existing = marks.find((m) => m._nodeIndex === nodeIdx);
		if (existing) {
			existing.statusId = targetId;
			existing.updatedAt = Date.now();
		} else {
			marks.push(this.makeBlockMark(value.nodes[nodeIdx], targetId));
		}
		return marks;
	}

	/**
	 * 对当前选区施加/更新划词标记。
	 * @param {object} viewOrCm MarkdownView 或 CM6 EditorView
	 * @param {string|null} style 目标样式；null = 保留已有样式（没有则 highlight）
	 * @param {string|null} color 目标颜色；null = 保留已有颜色
	 * @param {{toggle?:boolean}} [opts] toggle=true 时「同款同色再点一次」取消该标记
	 */
	/**
	 * 对当前选区施加 / 叠加 / 取消划词样式。
	 * @param {object} viewOrCm MarkdownView 或 CM6 EditorView
	 * @param {string|null} style 目标样式；null = 只调色（保留已有样式，没有则 highlight）
	 * @param {string|null} color 目标颜色；null = 保留已有颜色
	 * @param {{toggle?:boolean}} [opts] toggle=true 时对已存在的同一样式做「再点取消」
	 */
	async applyInlineStyle(viewOrCm, style, color, opts) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const cm0 = view.editor && view.editor.cm;
		if (!cm0) return;
		const sel0 = cm0.state.selection.main;
		if (sel0.from === sel0.to) return;
		const from0 = sel0.from;
		const to0 = sel0.to;
		if (!(await this.ensureReady(view))) return;

		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.map(nrCloneMark);
		const toggle = !!(opts && opts.toggle);
		const exact = inline.find((m) => !m.isOrphaned && m._from === from0 && m._to === to0);
		const covering = exact
			? null
			: inline.find((m) => m._from <= from0 && m._to >= to0 && !m.isOrphaned);
		// 选区落在已有标记内部时：
		//   · 只调色 → 改覆盖它的那条
		//   · 取消已激活样式 → 也从覆盖它的那条上移除
		let existing = exact;
		if (!existing && covering) {
			if (!style) existing = covering;
			else if (toggle && nrInlineStylesOf(covering).indexOf(style) >= 0) existing = covering;
		}

		if (existing) {
			const current = nrInlineStylesOf(existing);
			let nextStyles;
			if (style) {
				nextStyles = toggle ? nrToggleStyleInList(current, style) : current.concat([style]);
			} else {
				nextStyles = current.length ? current.slice() : ['highlight'];
			}
			// 去重保序
			nextStyles = nextStyles.filter((x, i, arr) => arr.indexOf(x) === i);

			existing.styles = nextStyles;
			delete existing.style;
			existing.color = color || existing.color || NR_PRESET_COLORS[0];
			existing.updatedAt = Date.now();

			const hasComment = !!(existing.comment && String(existing.comment).trim());
			if (!nextStyles.length && !hasComment) {
				const at = inline.indexOf(existing);
				if (at >= 0) inline.splice(at, 1);
			}
		} else {
			const initial = style ? [style] : ['highlight'];
			inline.push(
				this.makeInlineMark(
					cm.state,
					value,
					from0,
					to0,
					initial,
					color || NR_PRESET_COLORS[0],
					''
				)
			);
		}
		this.dispatchInline(view, inline);
	}

	/**
	 * 橡皮擦：清除与 [from, to] 有交集的划词标记。
	 * 无文字批注 → 直接移除；有文字批注 → 只清空视觉样式，保留批注与句末微章；
	 * 已是「纯批注」状态的再擦一次 → 彻底移除。
	 */
	async clearInlineMarksInRange(viewOrCm, from, to) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const next = [];
		let touched = 0;
		for (const mark of value.inlineMarks) {
			const overlaps =
				typeof mark._from === 'number' &&
				typeof mark._to === 'number' &&
				mark._from < to &&
				mark._to > from;
			if (!overlaps) {
				next.push(nrCloneMark(mark));
				continue;
			}
			touched += 1;
			const hasComment = !!(mark.comment && String(mark.comment).trim());
			const hasStyles = nrInlineStylesOf(mark).length > 0;
			if (!hasComment) continue;
			if (!hasStyles) continue;
			const copy = nrCloneMark(mark);
			copy.styles = [];
			delete copy.style;
			copy.updatedAt = Date.now();
			next.push(copy);
		}
		if (!touched) return;
		this.dispatchInline(view, next);
	}

	/**
	 * 段落「已解决 / 未解决」原子切换：
	 * - 标为已解决：resolved=true，且 issue/pending → done 状态
	 * - 撤回未解决：resolved=false，且 done → issue 状态
	 * 一次 dispatch 完成，避免 setBlockStatus + setBlockResolved 互相覆盖。
	 */
	/** 仅切换段落备注本身的「已解决 / 未解决」状态，不改动段落审阅状态 */
	async toggleBlockNoteResolved(viewOrCm, nodeIndex, markId) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const marks = value.marks.map(nrCloneMark);
		const mark = markId
			? marks.find((m) => m.id === markId)
			: marks.find((m) => m._nodeIndex === nodeIndex);
		if (!mark || !String(mark.note || '').trim()) return;
		mark.resolved = !mark.resolved;
		mark.updatedAt = Date.now();
		this.dispatchMarks(view, marks);
	}

	async toggleBlockActionResolved(viewOrCm, nodeIndex) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const node = value.nodes[nodeIndex];
		if (!node) return;

		const doneId = this.doneStatusId();
		const issueId = this.issueStatusId();
		const marks = value.marks.map(nrCloneMark);
		let mark = marks.find((m) => m._nodeIndex === nodeIndex);

		const isResolved = nrIsBlockActionResolved(value, nodeIndex, mark);
		if (!mark) {
			// 继承态条目（如父标题标了有问题）：先落一条显式标记再切
			if (isResolved) {
				mark = this.makeBlockMark(node, issueId);
				mark.resolved = false;
			} else {
				mark = this.makeBlockMark(node, doneId);
				mark.resolved = true;
			}
			marks.push(mark);
		} else if (isResolved) {
			mark.resolved = false;
			if (nrIsDoneStatus(value.statuses, mark.statusId) && issueId) mark.statusId = issueId;
			else if (!mark.statusId && issueId) mark.statusId = issueId;
			mark.updatedAt = Date.now();
		} else {
			mark.resolved = true;
			if (doneId) mark.statusId = doneId;
			mark.updatedAt = Date.now();
		}
		this.dispatchMarks(view, marks);
	}

	openInlineCommentForSelection(view, rect) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor && view.editor.cm;
		if (!cm) return;
		const sel = cm.state.selection.main;
		if (sel.from === sel.to) return;
		const value = cm.state.field(nrStateField, false);
		if (!value) return;
		const existingMark = value.inlineMarks.find((m) => !m.isOrphaned && m._from === sel.from && m._to === sel.to);
		if (existingMark) {
			this.openInlineEditor(view, existingMark.id, cm.dom, rect);
			return;
		}
		const expectedPath = view.file ? view.file.path : '';
		const selectedText = cm.state.doc.sliceString(sel.from, sel.to);
		const { doc, win } = nrGetDomEnv(cm.dom);
		nrOpenCommentPopover({
			anchorEl: cm.dom,
			doc,
			win,
			rect,
			title: nrT('popover.inlineCommentTitle'),
			excerpt: `「${nrTruncate(selectedText, 80)}」`,
			initialText: '',
			onSubmit: async (text) => {
				if (!text) return;
				if (!view.file || view.file.path !== expectedPath) return;
				if (!(await this.ensureReady(view))) return;
				if (!view.file || view.file.path !== expectedPath) return;
				const state = view.editor.cm.state;
				const current = state.field(nrStateField);
				const from = nrClamp(sel.from, 0, state.doc.length);
				const to = nrClamp(sel.to, 0, state.doc.length);
				if (to <= from) return;
				const inline = current.inlineMarks.map(nrCloneMark);
				const existing = inline.find((m) => m._from === from && m._to === to);
				let addedNewComment = false;
				if (existing) {
					const hadComment = !!(existing.comment && String(existing.comment).trim());
					existing.comment = text;
					if (!hadComment) {
						existing.resolved = false;
						addedNewComment = true;
					}
					existing.updatedAt = Date.now();
				} else {
					addedNewComment = true;
					inline.push(
						this.makeInlineMark(
							state,
							current,
							from,
							to,
							['highlight'],
							nrToolbarColor || NR_PRESET_COLORS[0],
							text
						)
					);
				}
				const nextMarks = addedNewComment
					? this.applyAutoStatusForInline(current, from, to, this.autoInlineCommentStatusId())
					: null;
				this.dispatchInline(view, inline, nextMarks ? { marks: nextMarks } : null);
			},
		});
	}

	openInlineEditor(viewOrCm, markId, anchorEl, rect) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const mark = value.inlineMarks.find((m) => m.id === markId);
		if (!mark) return;
		const expectedPath = view.file ? view.file.path : '';
		const guard = (fn) => (...args) => {
			if (!view.file || view.file.path !== expectedPath) return;
			return fn(...args);
		};
		nrOpenCommentPopover({
			anchorEl: anchorEl || view.contentEl,
			rect,
			title: nrT('popover.inlineCommentTitle'),
			excerpt: `「${nrTruncate(mark.selectedText, 90)}」`,
			initialText: mark.comment,
			isResolved: mark.resolved === true,
			allowResolve: !!(mark.comment && String(mark.comment).trim()),
			allowDelete: true,
			onSubmit: guard((text) => this.setInlineComment(view, markId, text)),
			onResolve: guard(() => this.toggleInlineResolved(view, markId)),
			onDelete: guard(() => {
				const prevMark = nrCloneMark(mark);
				this.deleteInline(view, markId);
				nrShowActionNotice(
					nrT('notice.inlineDeleted'),
					nrT('notice.undoBtn'),
					async () => {
						if (!view.file || view.file.path !== expectedPath) return;
						if (!(await this.ensureReady(view))) return;
						const cm = view.editor && view.editor.cm;
						if (!cm) return;
						const cur = cm.state.field(nrStateField);
						const inline = cur.inlineMarks.map(nrCloneMark);
						if (!inline.some((m) => m.id === prevMark.id)) {
							inline.push(prevMark);
							this.dispatchInline(view, inline);
						}
						new Notice(nrT('notice.inlineRestored'), 2500);
					},
					8000
				);
			}),
		});
	}

	async setInlineComment(view, markId, text) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.map(nrCloneMark);
		const mark = inline.find((m) => m.id === markId);
		if (!mark) return;
		const hadComment = !!(mark.comment && String(mark.comment).trim());
		mark.comment = String(text || '').trim();
		// 清空纯批注文字且无任何视觉样式 → 直接移除，不留正文中不可见的空壳记录
		if (!mark.comment && nrInlineStylesOf(mark).length === 0) {
			const at = inline.indexOf(mark);
			if (at >= 0) inline.splice(at, 1);
			this.dispatchInline(view, inline);
			return;
		}
		// 仅改措辞 → 保留原「已解决 / 未解决」状态；从无到有新增批注 → 重新打开并按需自动标记所属段落
		if (!hadComment) mark.resolved = false;
		mark.updatedAt = Date.now();
		const nextMarks =
			!hadComment && mark.comment && !mark.isOrphaned && typeof mark._from === 'number'
				? this.applyAutoStatusForInline(value, mark._from, mark._to, this.autoInlineCommentStatusId())
				: null;
		this.dispatchInline(view, inline, nextMarks ? { marks: nextMarks } : null);
	}

	async toggleInlineResolved(view, markId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.map(nrCloneMark);
		const mark = inline.find((m) => m.id === markId);
		if (!mark) return;
		mark.resolved = !mark.resolved;
		mark.updatedAt = Date.now();
		this.dispatchInline(view, inline);
	}

	async deleteInline(view, markId) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const inline = value.inlineMarks.filter((m) => m.id !== markId).map(nrCloneMark);
		this.dispatchInline(view, inline);
	}

	/* ------------------------------------------------------------ 抽屉动作 */

	/** 抽屉卡片 / 弹窗共用：已解决 ↔ 未解决 双向切换 */
	resolveItem(view, kind, id, opts) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		if (kind === 'inline') {
			this.toggleInlineResolved(view, id);
			return;
		}
		let nodeIndex = -1;
		if (id && id.indexOf('node_') === 0) nodeIndex = parseInt(id.slice(5), 10);
		else {
			const mark = value.marks.find((m) => m.id === id);
			if (mark) nodeIndex = mark._nodeIndex;
		}
		if (nodeIndex < 0) return;
		if (opts && opts.noteOnly) {
			this.toggleBlockNoteResolved(view, nodeIndex, id && id.indexOf('node_') !== 0 ? id : null);
			return;
		}
		this.toggleBlockActionResolved(view, nodeIndex);
	}

	editItem(view, kind, id, anchorEl) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (kind === 'inline') {
			this.openInlineEditor(view, id, anchorEl);
			return;
		}
		const value = nrViewState(view);
		if (!value) return;
		let nodeIndex = -1;
		let mark = null;
		if (id && id.indexOf('node_') === 0) nodeIndex = parseInt(id.slice(5), 10);
		else {
			mark = value.marks.find((m) => m.id === id) || null;
			if (mark) nodeIndex = mark._nodeIndex;
		}
		if (nodeIndex < 0) {
			if (mark && String(mark.note || '').trim()) {
				this.openBlockNote(view, -1, anchorEl, mark.id);
				return;
			}
			new Notice(nrT('notice.blockUnlocated'));
			return;
		}
		this.openBlockNote(view, nodeIndex, anchorEl, id.indexOf('node_') === 0 ? null : id);
	}

	deleteItem(view, kind, id) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (kind === 'inline') {
			this.deleteInline(view, id);
			return;
		}
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const marks = value.marks.filter((m) => m.id !== id).map(nrCloneMark);
		this.dispatchMarks(view, marks);
	}

	jumpToItem(view, kind, id) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		if (kind === 'inline') {
			const mark = value.inlineMarks.find((m) => m.id === id);
			if (!mark) return;
			if (mark.isOrphaned || typeof mark._from !== 'number') {
				new Notice(nrT('notice.inlineOrphaned'));
				return;
			}
			this.pulseRange(view, mark._from, mark._to);
			return;
		}
		let nodeIndex = -1;
		if (id && id.indexOf('node_') === 0) nodeIndex = parseInt(id.slice(5), 10);
		else {
			const mark = value.marks.find((m) => m.id === id);
			if (mark) nodeIndex = mark._nodeIndex;
		}
		if (nodeIndex < 0) {
			new Notice(nrT('notice.blockOrphaned'));
			return;
		}
		this.jumpToBlock(view, nodeIndex);
	}

	/* ------------------------------------------------------------ 跳转/脉冲 */

	pulseRange(view, from, to) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const cm = view.editor.cm;
		const win = nrGetDomEnv(cm.dom).win;
		cm.dispatch({
			selection: { anchor: from },
			effects: [
				nrCMView.EditorView.scrollIntoView(from, { y: 'center' }),
				nrEffectPulse.of({ from, to }),
			],
		});
		cm.focus();
		win.setTimeout(() => {
			try {
				cm.dispatch({ effects: nrEffectPulse.of(null) });
			} catch (e) {
				/* 编辑器已销毁 */
			}
		}, 1300);
	}

	jumpToBlock(view, nodeIndex) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const node = value.nodes[nodeIndex];
		if (!node) return;
		this.pulseRange(view, node.from, node.to);
	}

	jumpToNextUnreviewed(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const head = cm.state.selection.main.head;
		const candidates = value.nodes.filter(
			(n) => nrIsSubstantiveBlock(n) && !value.effective[n.index].statusId
		);
		if (!candidates.length) {
			new Notice(nrT('notice.noUnmarked'));
			return;
		}
		const next = candidates.find((n) => n.from > head) || candidates[0];
		this.jumpToBlock(view, next.index);
	}

	jumpToPrevUnreviewed(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const head = cm.state.selection.main.head;
		const candidates = value.nodes.filter(
			(n) => nrIsSubstantiveBlock(n) && !value.effective[n.index].statusId
		);
		if (!candidates.length) {
			new Notice(nrT('notice.noUnmarked'));
			return;
		}
		const prev = candidates.filter((n) => n.from < head).pop() || candidates[candidates.length - 1];
		this.jumpToBlock(view, prev.index);
	}

	/**
	 * 顶栏筛选胶囊：循环跳到下一处对应类型的条目并脉冲定位。
	 * @param {string} kind 任意 status.id，或 'inline'
	 */
	jumpToNextOfKind(viewOrCm, kind) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const value = nrViewState(view);
		const cm = view.editor && view.editor.cm;
		if (!value || !cm) return;
		const head = cm.state.selection.main.head;
		const targets = [];

		if (kind === 'inline') {
			for (const mark of value.marks) {
				if (mark._nodeIndex < 0 || !String(mark.note || '').trim() || mark.resolved) continue;
				const node = value.nodes[mark._nodeIndex];
				if (node) targets.push({ from: node.from, to: node.to });
			}
			for (const mark of value.inlineMarks) {
				if (!nrInlineIsPending(mark) || mark.isOrphaned || typeof mark._from !== 'number') continue;
				targets.push({ from: mark._from, to: mark._to });
			}
		} else {
			for (let i = 0; i < value.nodes.length; i++) {
				const eff = value.effective[i];
				if (!eff || eff.statusId !== kind) continue;
				// 跳过同状态继承的子孙节点，点击胶囊时按块级区块逐处跳转
				const parentIdx = value.nodes[i].parentIndex;
				if (
					eff.source === 'inherited' &&
					parentIdx !== null &&
					parentIdx !== undefined &&
					value.effective[parentIdx] &&
					value.effective[parentIdx].statusId === kind
				) {
					continue;
				}
				targets.push({ from: value.nodes[i].from, to: value.nodes[i].to });
			}
		}

		const status = kind === 'inline' ? null : nrStatusById(value.statuses, kind);
		const label = kind === 'inline' ? nrT('topbar.comments') : status ? status.label : kind;
		if (!targets.length) {
			new Notice(nrT('notice.noKind', { label }));
			return;
		}
		targets.sort((a, b) => a.from - b.from);
		const next = targets.find((t) => t.from > head) || targets[0];
		this.pulseRange(view, next.from, next.to);
	}

	/** 跳转到整篇笔记最远的已标记位置（继续上次阅读进度） */
	jumpToFurthestMarked(viewOrCm) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const target = nrFindFurthestMarkedRange(value);
		if (!target) {
			new Notice(nrT('notice.noMarkedYet'));
			return;
		}
		this.pulseRange(view, target.from, target.to);
	}

	jumpToNextActionable(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		const value = nrViewState(view);
		if (!value) return;
		const cm = view.editor.cm;
		const head = cm.state.selection.main.head;
		const targets = [];
		for (let i = 0; i < value.nodes.length; i++) {
			const eff = value.effective[i];
			const mark = value.explicitMap.get(i);
			const actionableStatus = eff.statusId && !nrIsDoneStatus(value.statuses, eff.statusId);
			if (actionableStatus || (mark && mark.note && !mark.resolved)) {
				targets.push({ from: value.nodes[i].from, to: value.nodes[i].to, kind: 'block', index: i });
			}
		}
		for (const mark of value.inlineMarks) {
			if (!nrInlineIsPending(mark)) continue;
			if (mark.isOrphaned || typeof mark._from !== 'number') continue;
			targets.push({ from: mark._from, to: mark._to, kind: 'inline', id: mark.id });
		}
		if (!targets.length) {
			new Notice(nrT('notice.noActionable'));
			return;
		}
		targets.sort((a, b) => a.from - b.from);
		const next = targets.find((t) => t.from > head) || targets[0];
		this.pulseRange(view, next.from, next.to);
	}

	/* ------------------------------------------------------------ 模式/弱化 */

	async toggleReviewMode(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!nrViewIsSource(view)) {
			new Notice(nrT('notice.readingViewUnsupported'), 4000);
			return;
		}
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const next = !value.enabled;
		cm.dispatch({
			effects: nrEffectPatch.of({ enabled: next, statuses: this.settings.statuses }),
		});
		if (!next && view.file && nrIsMemoPopoverOpenFor(view.file.path)) nrCloseActivePopover();
		this.persistView(view);
		this.refreshView(view);
		if (next) new Notice(nrT('notice.reviewEnabled'), 2000);
	}

	async toggleDim(view) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		cm.dispatch({ effects: nrEffectPatch.of({ dim: !value.dim }) });
		this.persistView(view);
		this.refreshView(view);
	}

	async setNoteMemo(viewOrCm, text) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		cm.dispatch({
			effects: nrEffectPatch.of({ noteMemo: String(text == null ? '' : text) }),
		});
		this.persistView(view);
		this.refreshView(view);
	}

	async setNoteMemoForPath(path, text, view) {
		if (!path) return;
		if (view && view.file && view.file.path === path) {
			await this.setNoteMemo(view, text);
			return;
		}
		const data = await this.store.load(path);
		if (this.store.isFailed(path) || !data) return;
		data.noteMemo = String(text == null ? '' : text);
		await this.store.saveNow(path);
		this.reloadPath(path);
	}

	async openNoteMemo(viewOrCm, anchorEl) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const value = nrViewState(view);
		if (!value) return;
		const key = view.file ? view.file.path : '';
		const syncMemoExpanded = (expanded) => {
			const shell = view.__nrShell;
			const btn = shell && shell.topbar && shell.topbar.querySelector ? shell.topbar.querySelector('[data-act="memo"]') : null;
			if (btn && typeof btn.setAttribute === 'function') {
				btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
			}
			if (btn && btn.classList && typeof btn.classList.toggle === 'function') {
				btn.classList.toggle('is-active', !!expanded);
			}
		};
		const containerEl =
			(view.contentEl &&
				typeof view.contentEl.querySelector === 'function' &&
				(view.contentEl.querySelector('.cm-scroller') ||
					view.contentEl.querySelector('.markdown-source-view'))) ||
			view.contentEl;
		nrOpenMemoPopover({
			anchorEl: anchorEl || view.contentEl,
			containerEl,
			key,
			plugin: this,
			sourcePath: this.currentSourcePath(view),
			width: this.settings.memoWidth,
			height: this.settings.memoHeight,
			position: this.settings.memoPosition,
			customPos: this.settings.memoCustomPos,
			initialText: value.noteMemo || '',
			onChange: (txt) => this.setNoteMemoForPath(key, txt, view),
			onMove: async (pos) => {
				if (!pos || !Number.isFinite(pos.rx) || !Number.isFinite(pos.ry)) return;
				this.settings.memoPosition = 'custom';
				this.settings.memoCustomPos = {
					rx: nrClamp(pos.rx, 0, 1),
					ry: nrClamp(pos.ry, 0, 1),
				};
				await this.saveSettings();
			},
			onResetPosition: async () => {
				this.settings.memoPosition = 'top-right';
				this.settings.memoCustomPos = null;
				await this.saveSettings();
				new Notice(nrT('memo.positionReset'), 2000);
			},
			onResize: async (w, h) => {
				const nextW = nrClamp(Math.round(w), 280, 720);
				const nextH = nrClamp(Math.round(h), 180, 640);
				if (nextW === this.settings.memoWidth && nextH === this.settings.memoHeight) return;
				this.settings.memoWidth = nextW;
				this.settings.memoHeight = nextH;
				await this.saveSettings();
			},
			onClose: () => syncMemoExpanded(false),
		});
		syncMemoExpanded(true);
	}

	toggleNoteMemo(viewOrCm, anchorEl) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		const key = view.file ? view.file.path : '';
		if (key && nrIsMemoPopoverOpenFor(key)) {
			nrCloseActivePopover();
			return;
		}
		this.openNoteMemo(view, anchorEl);
	}

	/* -------------------------------------------------------- 批量与自动化 */

	/**
	 * 把剩余未标记段落一次性标为完成态。
	 * 用树形继承极简落标：只给「最外层未标记节点」打标，子树靠继承，
	 * 已有的「待定 / 有问题」显式状态优先级更高，不会被覆盖。
	 */
	async markRemainingAsDone(viewOrCm, targetStatusId) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const target = targetStatusId || this.doneStatusId();
		if (!target) {
			new Notice(nrT('notice.noDoneStatus'));
			return;
		}
		const remaining = value.progress.unmarked || 0;
		if (!remaining) {
			new Notice(nrT('notice.noUnmarked'));
			return;
		}

		const snapshot = {
			filePath: view.file ? view.file.path : null,
			reviewEnabled: value.enabled,
			dimConfirmed: value.dim,
			autoMarkOnScroll: value.autoMark,
			noteMemo: typeof value.noteMemo === 'string' ? value.noteMemo : '',
			blockMarks: value.marks.map(nrStripRuntimeFields),
			inlineMarks: value.inlineMarks.map(nrStripRuntimeFields),
		};

		// 1) 清掉显式「未标记」覆盖：有备注的只清状态，保留备注
		const marks = [];
		for (const mark of value.marks) {
			const copy = nrCloneMark(mark);
			if (copy.statusId === NR_UNMARKED) {
				if (String(copy.note || '').trim()) {
					copy.statusId = null;
					marks.push(copy);
				}
				continue;
			}
			marks.push(copy);
		}

		// 2) 用清完的状态重算，再挑最外层未标记节点
		const explicit = nrBuildExplicitMap(value.nodes, marks);
		const effective = nrComputeEffective(value.nodes, explicit);
		const derived = nrComputeDerived(value.nodes, explicit, effective, value.statuses);
		const picked = nrPickOutermostUnmarked(value.nodes, effective, derived);

		for (const idx of picked) {
			const existing = marks.find((m) => m._nodeIndex === idx);
			if (existing) {
				existing.statusId = target;
				existing.updatedAt = Date.now();
			} else {
				marks.push(this.makeBlockMark(value.nodes[idx], target));
			}
		}

		this.lastClear = snapshot;
		this.dispatchMarks(view, marks);
		const status = nrStatusById(value.statuses, target);
		this.showUndoNotice(
			nrT('notice.markRestDone', { count: remaining, label: status ? status.label : target })
		);
	}

	async toggleAutoMark(viewOrCm) {
		const view = this.resolveMarkdownView(viewOrCm);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		const next = !value.autoMark;
		cm.dispatch({ effects: nrEffectPatch.of({ autoMark: next }) });
		this.persistView(view);
		this.refreshView(view);
		new Notice(next ? nrT('notice.autoOn') : nrT('notice.autoOff'), 2500);
	}

	/* -------------------------------------------------------- 随阅读自动标记 */

	syncAutoMarkTimer(view) {
		if (!view) return;
		const cm = view.editor && view.editor.cm;
		const value = nrViewState(view);
		const on = !!(cm && value && value.enabled && value.autoMark && nrViewIsSource(view));
		if (!on) {
			this.stopAutoMarkTimer(view);
			return;
		}
		if (view.__nrAutoTimer && view.__nrAutoTimer.id) return;
		const { win } = nrGetDomEnv(cm.dom);
		const id = win.setInterval(() => this.autoMarkTick(view), 400);
		view.__nrAutoTimer = { win, id };
	}

	stopAutoMarkTimer(view) {
		const timer = view && view.__nrAutoTimer;
		if (!timer) return;
		try {
			timer.win.clearInterval(timer.id);
		} catch (e) {
			/* 窗口已关闭 */
		}
		view.__nrAutoTimer = null;
		view.__nrAutoSince = null;
	}

	/**
	 * 一次检查：只有当前窗口聚焦时才统计「连续完整可见 ≥1.5s」的块。
	 * @param {object} view
	 * @param {number} [now] 便于测试注入时间
	 */
	autoMarkTick(view, now) {
		const t = typeof now === 'number' ? now : Date.now();
		const cm = view && view.editor && view.editor.cm;
		if (!cm || !cm.state) return;
		// 编辑器已被销毁（标签页关闭）→ 停表，避免定时器空转
		if (cm.dom && cm.dom.isConnected === false) {
			this.stopAutoMarkTimer(view);
			return;
		}
		const { doc } = nrGetDomEnv(cm.dom);
		// 副屏 / 主窗口未聚焦时不自动打标，避免后台窗口悄悄改数据
		if (doc.hasFocus && !doc.hasFocus()) return;
		// 同一窗口左右分屏时，跳过非当前激活的窗格
		const activeView =
			this.app &&
			this.app.workspace &&
			this.app.workspace.activeLeaf &&
			this.app.workspace.activeLeaf.view;
		if (
			activeView &&
			activeView !== view &&
			activeView.contentEl &&
			activeView.contentEl.ownerDocument === doc
		) {
			return;
		}

		const value = cm.state.field(nrStateField, false);
		if (!value || !value.enabled || !value.autoMark) {
			this.stopAutoMarkTimer(view);
			return;
		}
		if (!view.__nrAutoSince) view.__nrAutoSince = new Map();

		const visible = this.collectVisibleBlocks(cm, value);
		const ready = nrPickDwellReady(visible, view.__nrAutoSince, t, 1500);
		if (!ready.length) return;

		const target = this.doneStatusId();
		if (!target) return;

		const marks = value.marks.map(nrCloneMark);
		let changed = false;
		for (const idx of ready) {
			if (!nrIsAutoMarkable(value, idx)) continue;
			const existing = marks.find((m) => m._nodeIndex === idx);
			if (existing) {
				existing.statusId = target;
				existing.updatedAt = t;
			} else {
				marks.push(this.makeBlockMark(value.nodes[idx], target));
			}
			changed = true;
		}
		if (!changed) return;
		// 一批只落一次标，避免高频重绘与写盘
		this.dispatchMarks(view, marks);
	}

	/** 当前视口内「完整可见」的候选块下标 */
	collectVisibleBlocks(cm, value) {
		const out = [];
		const scroll = cm.scrollDOM;
		if (!scroll || !cm.coordsAtPos || !cm.viewport || !cm.state) return out;
		const vp = scroll.getBoundingClientRect();
		if (!vp || vp.height <= 0) return out;

		let fromLine = 0;
		let toLine = Infinity;
		try {
			fromLine = cm.state.doc.lineAt(cm.viewport.from).number - 1;
			toLine = cm.state.doc.lineAt(cm.viewport.to).number - 1;
		} catch (e) {
			return out;
		}

		for (let i = 0; i < value.nodes.length; i++) {
			const node = value.nodes[i];
			if (node.endLine < fromLine || node.startLine > toLine) continue;
			if (!nrIsAutoMarkable(value, i)) continue;
			let top;
			let bottom;
			try {
				top = cm.coordsAtPos(node.from);
				bottom = cm.coordsAtPos(node.to);
			} catch (e) {
				continue;
			}
			if (!top || !bottom) continue;
			const tall = bottom.bottom - top.top > vp.height - 4;
			// 超长块：底部进入视口（含已滚过）即算可见
			const visible = tall
				? bottom.bottom <= vp.bottom + 1
				: top.top >= vp.top - 1 && bottom.bottom <= vp.bottom + 1;
			if (visible) out.push(i);
		}
		return out;
	}

	/* -------------------------------------------------- 外部改写：滚动位置 */

	bindScrollAnchor(cm) {
		if (!cm || cm.__nrAnchorBound || !cm.scrollDOM || !cm.scrollDOM.addEventListener) return;
		cm.__nrAnchorBound = true;
		const win = nrGetDomEnv(cm.dom).win;
		let timer = 0;
		// 滚动期间零 DOM 读写：captureAnchor 里有 getBoundingClientRect + posAtCoords，
		// 放进每帧 rAF 会造成强制同步重排（Layout Thrashing），滚轮必然一卡一卡。
		// 改成滚动停下 200ms 后采样一次 —— 记录下来的正是用户停留的位置。
		const onScroll = () => {
			if (timer) win.clearTimeout(timer);
			timer = win.setTimeout(() => {
				timer = 0;
				const view = this.cmViews.get(cm);
				if (!view) return;
				const value = nrViewState(view);
				if (!value || !value.enabled) return;
				this.captureAnchor(view);
			}, 200);
		};
		cm.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
		if (!this._scrollBindings) this._scrollBindings = [];
		this._scrollBindings.push(() => {
			cm.__nrAnchorBound = false;
			try {
				cm.scrollDOM.removeEventListener('scroll', onScroll);
				if (timer) win.clearTimeout(timer);
			} catch (e) {
				/* 忽略 */
			}
		});
	}

	/** 记录视口顶部所在的块（指纹优先，行号兜底）与 scrollTop */
	captureAnchor(view) {
		const cm = view && view.editor && view.editor.cm;
		if (!cm || !cm.state || !cm.scrollDOM || !cm.contentDOM || !cm.posAtCoords) return;
		const vp = cm.scrollDOM.getBoundingClientRect();
		const contentRect = cm.contentDOM.getBoundingClientRect();
		let pos = null;
		try {
			pos = cm.posAtCoords({ x: contentRect.left + 8, y: vp.top + 6 });
		} catch (e) {
			pos = null;
		}
		if (typeof pos !== 'number') return;
		let line = 0;
		try {
			line = cm.state.doc.lineAt(pos).number - 1;
		} catch (e) {
			return;
		}
		let hash = '';
		const value = cm.state.field(nrStateField, false);
		if (value && value.nodes.length) {
			const idx = nrFindNodeIndexForPos(value.nodes, pos);
			const node = value.nodes[idx];
			if (node && pos >= node.from && pos <= node.to) hash = node.textHash || '';
		}
		view.__nrAnchor = { line, hash, scrollTop: cm.scrollDOM.scrollTop };
	}

	restoreScroll(view, value) {
		const cm = view && view.editor && view.editor.cm;
		const anchor = view && view.__nrAnchor;
		if (!cm || !cm.scrollDOM || !anchor) return;
		const win = nrGetDomEnv(cm.dom).win;
		win.requestAnimationFrame(() => {
			if (!cm.dom || !cm.dom.isConnected) return;
			let node = null;
			if (anchor.hash) node = value.nodes.find((n) => n.textHash === anchor.hash) || null;
			if (!node && value.nodes.length) {
				let best = null;
				let bestGap = Infinity;
				for (const n of value.nodes) {
					const gap = Math.abs(n.startLine - anchor.line);
					if (gap < bestGap) {
						bestGap = gap;
						best = n;
					}
				}
				node = best;
			}
			if (node) {
				try {
					const coords = cm.coordsAtPos(node.from);
					const vp = cm.scrollDOM.getBoundingClientRect();
					if (coords) {
						cm.scrollDOM.scrollTop += coords.top - vp.top;
						return;
					}
				} catch (e) {
					/* 落到兜底 */
				}
			}
			cm.scrollDOM.scrollTop = anchor.scrollTop;
		});
	}

	/* ------------------------------------------------------ 外部改写：备份 */

	backupBeforeOverwrite(path, drop) {
		const guard = this._backupGuard || (this._backupGuard = new Map());
		const last = guard.get(path) || 0;
		if (Date.now() - last < 5000) return;
		guard.set(path, Date.now());

		if (typeof this.store.writeBackup !== 'function') return;
		const prev = this.store.get(path);
		if (!prev) return;
		// 深拷贝一份：随后 persistView 会就地改写缓存对象
		const snapshot = {
			reviewEnabled: !!prev.reviewEnabled,
			dimConfirmed: !!prev.dimConfirmed,
			autoMarkOnScroll: !!prev.autoMarkOnScroll,
			noteMemo: typeof prev.noteMemo === 'string' ? prev.noteMemo : '',
			blockMarks: (prev.blockMarks || []).map((m) => Object.assign({}, m)),
			inlineMarks: (prev.inlineMarks || []).map((m) => Object.assign({}, m)),
		};
		this.store.writeBackup(path, snapshot).then((ok) => {
			if (!ok) return;
			console.warn(`[${NR_ID}] 外部改写后有 ${drop.lost} 条标记未能定位，已写入 .bak.json`);
			this.showRestoreNotice(drop.lost, path);
		});
	}

	showRestoreNotice(lost, targetPath) {
		nrShowActionNotice(
			nrT('notice.externalDrop', { count: lost }),
			nrT('notice.restoreBackupBtn'),
			() => this.restoreBackup(targetPath),
			10000
		);
	}

	async restoreBackup(viewOrPath) {
		let path = '';
		if (typeof viewOrPath === 'string' && viewOrPath) {
			path = viewOrPath;
		} else {
			let view = this.resolveMarkdownView(viewOrPath);
			if (!view) view = this.app.workspace.getActiveViewOfType(NrMarkdownView);
			if (!view || !view.file) {
				new Notice(nrT('notice.openNoteToRestore'));
				return;
			}
			path = view.file.path;
		}
		const data = await this.store.readBackup(path);
		if (!data) {
			new Notice(nrT('notice.noBackup'));
			return;
		}
		data.filePath = path;
		this.store.cache.set(path, data);
		this.store.loaded.add(path);
		this.store.failed.delete(path);
		await this.store.saveNow(path);
		this.reloadPath(path);
		new Notice(nrT('notice.restoredBackup'), 3000);
	}

	/* ------------------------------------------------------------ 一键清除 */

	async clearAll(view, mode) {
		view = this.resolveMarkdownView(view);
		if (!view) return;
		if (!(await this.ensureReady(view))) return;
		const cm = view.editor.cm;
		const value = cm.state.field(nrStateField);
		if (!view.file) return;
		const snapshot = {
			filePath: view.file.path,
			reviewEnabled: value.enabled,
			dimConfirmed: value.dim,
			autoMarkOnScroll: value.autoMark,
			noteMemo: typeof value.noteMemo === 'string' ? value.noteMemo : '',
			blockMarks: value.marks.map(nrStripRuntimeFields),
			inlineMarks: value.inlineMarks.map(nrStripRuntimeFields),
		};

		let marks = [];
		let inline = [];
		let enabled = false;
		let noteMemo = '';
		if (mode === 'confirmed') {
			const doneIds = new Set(this.settings.statuses.filter((s) => s.countsAsDone).map((s) => s.id));
			marks = value.marks
				.filter((m) => !(m.statusId && doneIds.has(m.statusId) && !m.note))
				.map(nrStripRuntimeFields);
			inline = value.inlineMarks.map(nrStripRuntimeFields);
			enabled = value.enabled;
			noteMemo = typeof value.noteMemo === 'string' ? value.noteMemo : '';
		}

		this.lastClear = snapshot;
		this.lastGutterAnchor = null;
		const patch = { marks, inlineMarks: inline, enabled, noteMemo, statuses: this.settings.statuses };
		if (mode !== 'confirmed') {
			patch.dim = false;
			patch.autoMark = false;
		}
		cm.dispatch({
			effects: nrEffectPatch.of(patch),
		});
		this.persistView(view);
		await this.store.flush(view.file.path);
		if (mode === 'all') await this.store.removeBackup(view.file.path);
		this.refreshView(view);
		this.showUndoNotice(mode === 'confirmed' ? nrT('notice.clearedDone') : nrT('notice.clearedAll'));
	}

	showUndoNotice(message) {
		nrShowActionNotice(message, nrT('notice.undoBtn'), () => this.undoLastClear(), 10000);
	}

	async undoLastClear() {
		const snapshot = this.lastClear;
		if (!snapshot) {
			new Notice(nrT('notice.noUndo'));
			return;
		}
		this.lastClear = null;
		const data = this.store.emptyData(snapshot.filePath);
		data.reviewEnabled = snapshot.reviewEnabled;
		data.dimConfirmed = snapshot.dimConfirmed;
		data.autoMarkOnScroll = snapshot.autoMarkOnScroll === true;
		data.noteMemo = typeof snapshot.noteMemo === 'string' ? snapshot.noteMemo : '';
		data.blockMarks = snapshot.blockMarks;
		data.inlineMarks = snapshot.inlineMarks;
		this.store.cache.set(snapshot.filePath, data);
		// saveNow 有 loaded 守卫，恢复快照时必须同时把它标记为已加载
		this.store.loaded.add(snapshot.filePath);
		this.store.failed.delete(snapshot.filePath);
		await this.store.saveNow(snapshot.filePath);
		this.reloadPath(snapshot.filePath);
		new Notice(nrT('notice.undone'), 2500);
	}

	reloadPath(path) {
		const data = this.store.get(path) || this.store.emptyData(path);
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!view || !view.file || view.file.path !== path) continue;
			const cm = view.editor && view.editor.cm;
			if (!cm) continue;
			this.cmBindings.set(cm, { path, token: 0, promise: null });
			cm.dispatch({
				effects: nrEffectPatch.of({
					key: path,
					enabled: data.reviewEnabled === true,
					dim: data.dimConfirmed === true,
					autoMark: data.autoMarkOnScroll === true,
					noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
					statuses: this.settings.statuses,
					marks: data.blockMarks || [],
					inlineMarks: data.inlineMarks || [],
				}),
			});
			this.refreshView(view);
		}
	}

	/* ------------------------------------------------------------ 边槽交互 */

	handleGutterClick(view, nodeIndex, ev) {
		const doneId = this.doneStatusId();
		if (!doneId) {
			new Notice(nrT('notice.noDoneStatus'));
			return;
		}
		if (ev && ev.shiftKey) {
			const mdView = this.resolveMarkdownView(view);
			const anchor = this.lastGutterAnchor;
			if (anchor && mdView && mdView.file && anchor.path === mdView.file.path) {
				if (anchor.cleared) {
					const val = mdView.editor && mdView.editor.cm && mdView.editor.cm.state.field(nrStateField, false);
					const eff = val && val.effective ? val.effective[nodeIndex] : null;
					if (!eff || !eff.statusId) {
						return this.setBlockStatus(mdView, nodeIndex, doneId);
					}
					return this.setBlockStatusRange(mdView, anchor.nodeIndex, nodeIndex, null);
				}
				return this.setBlockStatusRange(mdView, anchor.nodeIndex, nodeIndex, doneId);
			}
		}
		return this.setBlockStatus(view, nodeIndex, doneId);
	}

	handleGutterHover(view, nodeIndex, el, entering, ev) {
		if (!entering) {
			// 离开圆点：先取消尚未触发的展开；若指针仍在「圆点 + 胶囊」热区内
			// （正在移向按钮），则保持展开，只有真正离开才起宽限计时
			if (ev && typeof ev.clientX === 'number') nrKeepOrHideAtPoint(ev.clientX, ev.clientY, 320);
			else nrScheduleCapsuleHide(320);
			return;
		}
		// 同一圆点已展开时，nrScheduleCapsuleShow 内部只取消隐藏定时器，不重建 DOM
		nrScheduleCapsuleShow(
			view,
			nodeIndex,
			el,
			this.settings.hoverDelay == null ? 120 : this.settings.hoverDelay
		);
	}

	/** 统计 reviews 目录下的 JSON 数量（排除 .bak.json，设置页展示用） */
	async countReviewFiles() {
		try {
			const adapter = this.app.vault.adapter;
			if (!adapter || typeof adapter.list !== 'function') return 0;
			const list = await adapter.list(this.store.reviewDir);
			return (list.files || []).filter(
				(f) => f.endsWith('.json') && !f.endsWith('.bak.json') && !f.endsWith('/index.json') && f !== 'index.json'
			).length;
		} catch (e) {
			return 0;
		}
	}

	/* ------------------------------------------------------------ 文件事件 */

	async onVaultRename(file, oldPath) {
		if (!file || !file.path) return;
		if (file.extension !== 'md') return;
		if (oldPath === file.path) return;
		// 单篇 .md 改名/移动：无论是否打开过，都要迁移磁盘上的审阅文件
		await this.store.rename(oldPath, file.path);
		this.reloadPath(file.path);
	}

	async onVaultDelete(file) {
		if (!file || !file.path) return;
		if (file.extension !== 'md') return;
		await this.store.remove(file.path);
	}

	/* ------------------------------------------------------------ 命令 */

	currentSourcePath(view) {
		return view && view.file ? view.file.path : '';
	}

	currentBasename(view) {
		return view && view.file ? view.file.basename : nrT('common.fallbackNoteName');
	}

	/** 按当前状态数量动态同步打标命令（前 3 个保留历史 ID，第 4 个起用 mark-block-slot-N） */
	syncStatusCommands() {
		if (!this._makeMarkSlotCallback || typeof this.addCommand !== 'function') return;
		const statuses = Array.isArray(this.settings.statuses) ? this.settings.statuses : [];
		const sig = [nrGetLocale(), ...statuses.map((s) => `${s.id}:${s.label}`)].join('|');
		if (this._statusCmdSig === sig) return;
		const legacySlotIds = ['mark-block-confirmed', 'mark-block-pending', 'mark-block-issue'];
		if (Array.isArray(this._statusCmdIds) && typeof this.removeCommand === 'function') {
			for (const oldId of this._statusCmdIds) {
				try {
					this.removeCommand(oldId);
				} catch (e) {
					/* 旧命令不存在时忽略 */
				}
			}
		}
		const nextIds = [];
		for (let i = 0; i < statuses.length; i++) {
			const status = statuses[i];
			const id = i < legacySlotIds.length ? legacySlotIds[i] : `mark-block-slot-${i + 1}`;
			const label = status && status.label ? status.label : nrT('cmd.markSlotFallback', { n: i + 1 });
			this.addCommand({
				id,
				name: nrT('cmd.markSlot', { label }),
				callback: this._makeMarkSlotCallback(i),
			});
			nextIds.push(id);
		}
		this._statusCmdIds = nextIds;
		this._statusCmdSig = sig;
	}

	registerCommands() {
		const withView = (fn) => async () => {
			const view = this.app.workspace.getActiveViewOfType(NrMarkdownView);
			if (!view || !view.file) {
				new Notice(nrT('notice.openMdFirst'));
				return;
			}
			await fn(view);
		};

		const withSourceView = (fn) =>
			withView(async (view) => {
				if (!nrViewIsSource(view)) {
					new Notice(nrT('notice.readingViewUnsupported'), 4000);
					return;
				}
				if (!(await this.ensureReady(view))) return;
				if (!view.editor || !view.editor.cm) return;
				await fn(view);
			});

		this._makeMarkSlotCallback = (index) =>
			withSourceView(async (view) => {
				const status = this.settings.statuses[index];
				if (!status) {
					new Notice(nrT('notice.statusMissing'));
					return;
				}
				const cm = view.editor.cm;
				const idx = nrBlockIndexAtCursor(cm.state);
				if (idx < 0) {
					new Notice(nrT('notice.cursorNotOnBlock'));
					return;
				}
				await this.setBlockStatus(view, idx, status.id);
			});

		this.addCommand({
			id: 'toggle-review-mode',
			name: nrT('cmd.toggleReview'),
			callback: withView((view) => this.toggleReviewMode(view)),
		});

		this._commandsRegistered = true;
		this.syncStatusCommands();

		this.addCommand({
			id: 'edit-block-note',
			name: nrT('cmd.editNote'),
			callback: withSourceView(async (view) => {
				const cm = view.editor.cm;
				const idx = nrBlockIndexAtCursor(cm.state);
				if (idx < 0) {
					new Notice(nrT('notice.cursorNotOnBlock'));
					return;
				}
				const value = cm.state.field(nrStateField);
				const mark = value.marks.find((m) => m._nodeIndex === idx);
				const head = cm.state.selection.main.head;
				const coords = cm.coordsAtPos ? cm.coordsAtPos(head) : null;
				const rect = coords
					? {
							left: coords.left,
							right: coords.right,
							top: coords.top,
							bottom: coords.bottom,
							width: coords.right - coords.left,
							height: coords.bottom - coords.top,
					  }
					: null;
				if (mark && mark.note) {
					this.openBlockNote(view, idx, cm.dom, mark.id, rect);
				} else {
					this.openBlockNote(view, idx, cm.dom, null, rect);
				}
			}),
		});

		this.addCommand({
			id: 'clear-block-mark',
			name: nrT('cmd.clearBlock'),
			callback: withSourceView(async (view) => {
				const cm = view.editor.cm;
				const idx = nrBlockIndexAtCursor(cm.state);
				if (idx < 0) return;
				await this.clearBlockMark(view, idx);
			}),
		});

		this.addCommand({
			id: 'jump-next-unreviewed',
			name: nrT('cmd.jumpNextUnreviewed'),
			callback: withSourceView((view) => this.jumpToNextUnreviewed(view)),
		});

		this.addCommand({
			id: 'jump-prev-unreviewed',
			name: nrT('cmd.jumpPrevUnreviewed'),
			callback: withSourceView((view) => this.jumpToPrevUnreviewed(view)),
		});

		this.addCommand({
			id: 'jump-next-actionable',
			name: nrT('cmd.jumpNextActionable'),
			callback: withSourceView((view) => this.jumpToNextActionable(view)),
		});

		this.addCommand({
			id: 'jump-furthest-marked',
			name: nrT('cmd.jumpFurthestMarked'),
			callback: withSourceView((view) => this.jumpToFurthestMarked(view)),
		});

		this.addCommand({
			id: 'toggle-dim-confirmed',
			name: nrT('cmd.toggleDim'),
			callback: withSourceView((view) => this.toggleDim(view)),
		});

		this.addCommand({
			id: 'toggle-review-drawer',
			name: nrT('cmd.toggleDrawer'),
			callback: withSourceView((view) => {
				nrEnsureViewShell(this, view);
				const value = nrViewState(view);
				if (!value || !value.enabled) {
					view.editor.cm.dispatch({
						effects: nrEffectPatch.of({ enabled: true, statuses: this.settings.statuses }),
					});
					this.persistView(view);
					this.refreshView(view);
					nrToggleDrawer(this, view, true);
					return;
				}
				nrRefreshViewShell(this, view);
				nrToggleDrawer(this, view);
			}),
		});

		this.addCommand({
			id: 'clear-all-review-data',
			name: nrT('cmd.clearAll'),
			callback: withSourceView((view) => {
				nrOpenClearDialog(this, view, view.__nrActionEl || view.contentEl);
			}),
		});

		this.addCommand({
			id: 'undo-last-clear',
			name: nrT('cmd.undoClear'),
			callback: () => this.undoLastClear(),
		});

		this.addCommand({
			id: 'mark-remaining-done',
			name: nrT('cmd.markRemaining'),
			callback: withSourceView((view) => this.markRemainingAsDone(view)),
		});

		this.addCommand({
			id: 'toggle-auto-mark',
			name: nrT('cmd.toggleAutoMark'),
			callback: withSourceView((view) => this.toggleAutoMark(view)),
		});

		this.addCommand({
			id: 'reload-review-data',
			name: nrT('cmd.reloadData'),
			callback: withView(async (view) => {
				const path = view.file.path;
				// 强制重读磁盘：先摘掉「已加载」标记，再 load 一次
				this.store.loaded.delete(path);
				this.store.cache.delete(path);
				await this.store.load(path);
				this.reloadPath(path);
				new Notice(nrT('notice.reloaded'), 2500);
			}),
		});

		this.addCommand({
			id: 'restore-from-backup',
			name: nrT('cmd.restoreBackup'),
			callback: withView((view) => this.restoreBackup(view)),
		});

		this.addCommand({
			id: 'open-note-memo',
			name: nrT('cmd.openNoteMemo'),
			callback: withSourceView((view) => {
				const memoBtn =
					view.__nrShell && view.__nrShell.topbar
						? view.__nrShell.topbar.querySelector('[data-act="memo"]')
						: null;
				this.toggleNoteMemo(view, memoBtn || view.contentEl);
			}),
		});

		this.addCommand({
			id: 'copy-export',
			name: nrT('cmd.copyExport'),
			callback: withSourceView((view) => nrCopyPendingList(this, view)),
		});

		this.addCommand({
			id: 'copy-review-json-path',
			name: nrT('cmd.copyReviewJsonPath'),
			callback: withView(async (view) => {
				const path = view.file.path;
				if (this.store.timers && this.store.timers.has(path)) {
					await this.store.flush(path);
				}
				const jsonPath = this.store.pathFor(path);
				const exists = this.store.has(path) || (await this.store.adapter.exists(jsonPath));
				if (!exists) {
					new Notice(nrT('export.noReviewFile'), 2500);
					return;
				}
				const env = nrGetDomEnv(view.contentEl);
				nrCopyToClipboard(
					jsonPath,
					env.doc,
					env.win,
					() => new Notice(nrT('export.jsonPathCopied', { path: jsonPath }), 3000),
					() => new Notice(nrT('export.copyFailed'))
				);
			}),
		});
	}
}

module.exports = NoteReviewPlugin;
