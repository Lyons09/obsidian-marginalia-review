/* ==========================================================================
 * Marginalia Review · 80-settings-tab
 * 插件设置页：状态类别增删改（名称 / 颜色 / 图标 / 是否算完成）、
 * 「写段落备注自动标为有问题」开关、弱化透明度。
 * ========================================================================== */

const { PluginSettingTab, Setting } = nrObsidian;

class NrSettingsTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		const prevScroll = containerEl.scrollTop || 0;
		containerEl.empty();
		containerEl.addClass('nr-settings');
		const doc = containerEl.ownerDocument || document;

		// 1. 常规与状态类别
		new Setting(containerEl).setName(nrT('settings.headingGeneral')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.languageName'))
			.setDesc(nrT('settings.languageDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('auto', nrT('settings.langAuto'))
					.addOption('en', nrT('settings.langEn'))
					.addOption('zh', nrT('settings.langZh'))
					.setValue(this.plugin.settings.language || 'auto')
					.onChange(async (value) => {
						const pref = value === 'en' || value === 'zh' ? value : 'auto';
						this.plugin.settings.language = pref;
						nrSetLocale(pref);
						await this.plugin.saveSettings();
						this.plugin.invalidateAllShells();
						this.plugin.refreshAllViews();
						this.display();
						new Notice(nrT('settings.languageReloadHint'), 4000);
					})
			);

		this.renderStatuses(containerEl);

		// 2. 顶栏与面板
		new Setting(containerEl).setName(nrT('settings.headingToolbar')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.topbarChipsName'))
			.setDesc(nrT('settings.topbarChipsDesc'));

		if (!this.plugin.settings.topbarChips || typeof this.plugin.settings.topbarChips !== 'object') {
			this.plugin.settings.topbarChips = {};
		}
		this._topbarChipsGrid = containerEl.createDiv({ cls: 'nr-settings-tools-grid' });
		this.renderTopbarChipsGrid();

		new Setting(containerEl)
			.setName(nrT('settings.topbarToolsName'))
			.setDesc(nrT('settings.topbarToolsDesc'));

		if (!this.plugin.settings.topbarTools || typeof this.plugin.settings.topbarTools !== 'object') {
			this.plugin.settings.topbarTools = nrGetTopbarTools(this.plugin);
		}
		const toolsGrid = containerEl.createDiv({ cls: 'nr-settings-tools-grid' });
		for (const tool of NR_TOPBAR_TOOLS) {
			const enabled = this.plugin.settings.topbarTools[tool.id] !== false;
			const chip = toolsGrid.createEl('label', {
				cls: `nr-settings-tool-chip${enabled ? ' is-checked' : ''}`,
			});
			const input = chip.createEl('input', { type: 'checkbox' });
			input.checked = enabled;
			const ico = chip.createSpan({ cls: 'nr-settings-tool-ico' });
			nrMountIcon(ico, tool.icon, '');
			chip.createSpan({ cls: 'nr-settings-tool-label', text: nrT(tool.i18nKey) });
			input.addEventListener('change', async () => {
				this.plugin.settings.topbarTools[tool.id] = input.checked;
				chip.classList.toggle('is-checked', input.checked);
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});
		}

		new Setting(containerEl)
			.setName(nrT('settings.memoPosName'))
			.setDesc(nrT('settings.memoPosDesc'))
			.addDropdown((dropdown) => {
				dropdown.addOption('top-right', nrT('settings.memoPosTopRight'));
				dropdown.addOption('bottom-right', nrT('settings.memoPosBottomRight'));
				dropdown.addOption('top-left', nrT('settings.memoPosTopLeft'));
				dropdown.addOption('bottom-left', nrT('settings.memoPosBottomLeft'));
				dropdown.addOption('custom', nrT('settings.memoPosCustom'));
				const cur = this.plugin.settings.memoPosition || 'top-right';
				dropdown.setValue(cur);
				dropdown.onChange(async (value) => {
					this.plugin.settings.memoPosition = value;
					if (value !== 'custom') this.plugin.settings.memoCustomPos = null;
					await this.plugin.saveSettings();
				});
			});

		const sizesDetails = containerEl.createEl('details', { cls: 'nr-settings-sizes' });
		sizesDetails.createEl('summary', {
			cls: 'nr-settings-sizes-summary',
			text: nrT('settings.panelSizesSummary'),
		});
		const sizesBody = sizesDetails.createDiv({ cls: 'nr-settings-sizes-body' });
		sizesBody.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.panelSizesHint'),
		});

		new Setting(sizesBody)
			.setName(nrT('settings.drawerWidthName'))
			.setDesc(nrT('settings.drawerWidthDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(180, 520, 10)
					.setValue(this.plugin.settings.drawerWidth || 250)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.drawerWidth = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(sizesBody)
			.setName(nrT('settings.memoWidthName'))
			.setDesc(nrT('settings.memoWidthDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(280, 720, 20)
					.setValue(this.plugin.settings.memoWidth || 420)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.memoWidth = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(sizesBody)
			.setName(nrT('settings.memoHeightName'))
			.setDesc(nrT('settings.memoHeightDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(180, 640, 20)
					.setValue(this.plugin.settings.memoHeight || 280)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.memoHeight = value;
						await this.plugin.saveSettings();
					})
			);

		// 3. 页边与审阅体验
		new Setting(containerEl).setName(nrT('settings.headingReview')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.paragraphSplitName'))
			.setDesc(nrT('settings.paragraphSplitDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('auto', nrT('settings.paragraphSplitAuto'))
					.addOption('single', nrT('settings.paragraphSplitSingle'))
					.addOption('blank', nrT('settings.paragraphSplitBlank'))
					.setValue(this.plugin.settings.paragraphSplit || 'auto')
					.onChange(async (value) => {
						this.plugin.settings.paragraphSplit =
							value === 'single' || value === 'blank' ? value : 'auto';
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		this._autoNoteDropdown = null;
		new Setting(containerEl)
			.setName(nrT('settings.autoNoteStatusName'))
			.setDesc(nrT('settings.autoNoteStatusDesc'))
			.addDropdown((dropdown) => {
				this._autoNoteDropdown = dropdown;
				this.populateAutoNoteDropdown();
				dropdown.onChange(async (value) => {
					this.plugin.settings.autoNoteStatusId = value || '';
					await this.plugin.saveSettings();
				});
			});

		this._autoInlineDropdown = null;
		new Setting(containerEl)
			.setName(nrT('settings.autoInlineStatusName'))
			.setDesc(nrT('settings.autoInlineStatusDesc'))
			.addDropdown((dropdown) => {
				this._autoInlineDropdown = dropdown;
				this.populateAutoInlineDropdown();
				dropdown.onChange(async (value) => {
					this.plugin.settings.autoInlineCommentStatusId = value || '';
					await this.plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(nrT('settings.dimOpacityName'))
			.setDesc(nrT('settings.dimOpacityDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(10, 100, 5)
					.setValue(
						Math.round((this.plugin.settings.dimOpacity == null ? 0.6 : this.plugin.settings.dimOpacity) * 100)
					)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.dimOpacity = Math.round(value) / 100;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.gutterAlignName'))
			.setDesc(nrT('settings.gutterAlignDesc'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('top', nrT('settings.gutterAlignTop'))
					.addOption('center', nrT('settings.gutterAlignCenter'))
					.setValue(this.plugin.settings.gutterAlign === 'center' ? 'center' : 'top')
					.onChange(async (value) => {
						this.plugin.settings.gutterAlign = value === 'center' ? 'center' : 'top';
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		let gapSetting = null;
		const lineNumbersOn = this.plugin.nativeLineNumbersOn();

		const posSetting = new Setting(containerEl)
			.setName(nrT('settings.gutterPosName'))
			.setDesc(lineNumbersOn ? nrT('settings.gutterPosDesc') : nrT('settings.gutterPosDescDisabled'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('left-of-numbers', nrT('settings.gutterPosLeft'))
					.addOption('right-of-numbers', nrT('settings.gutterPosRight'))
					.addOption('hide-numbers', nrT('settings.gutterPosHide'))
					.setValue(this.plugin.settings.gutterPosition || 'left-of-numbers')
					.onChange(async (value) => {
						this.plugin.settings.gutterPosition = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
						if (gapSetting) gapSetting.setDesc(this.gutterGapDesc());
					})
			);
		if (!lineNumbersOn && posSetting.settingEl && posSetting.settingEl.classList) {
			posSetting.settingEl.classList.add('nr-setting-muted');
		}

		gapSetting = new Setting(containerEl)
			.setName(nrT('settings.gutterGapName'))
			.setDesc(this.gutterGapDesc())
			.addSlider((slider) =>
				slider
					.setLimits(0, 24, 2)
					.setValue(this.plugin.settings.gutterGap == null ? 4 : this.plugin.settings.gutterGap)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.gutterGap = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.barGapName'))
			.setDesc(nrT('settings.barGapDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(0, 24, 2)
					.setValue(this.plugin.settings.barGap == null ? 4 : this.plugin.settings.barGap)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.barGap = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.hoverDelayName'))
			.setDesc(nrT('settings.hoverDelayDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(0, 400, 20)
					.setValue(this.plugin.settings.hoverDelay == null ? 120 : this.plugin.settings.hoverDelay)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.hoverDelay = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName(nrT('settings.preserveScrollName'))
			.setDesc(nrT('settings.preserveScrollDesc'))
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.preserveScrollOnExternalEdit !== false)
					.onChange(async (value) => {
						this.plugin.settings.preserveScrollOnExternalEdit = value;
						await this.plugin.saveSettings();
					})
			);

		// 4. AI 协作与复制导出
		new Setting(containerEl).setName(nrT('settings.headingAi')).setHeading();
		const promptSetting = new Setting(containerEl)
			.setName(nrT('settings.aiPromptName'))
			.setDesc(nrT('settings.aiPromptDesc'));
		const promptWrap = containerEl.createDiv({ cls: 'nr-settings-prompt-wrap' });
		const promptArea = promptWrap.createEl('textarea', { cls: 'nr-settings-textarea' });
		promptArea.rows = 4;
		promptArea.spellcheck = false;
		if (promptSetting && promptSetting.nameEl) {
			const promptLabelId = nrUid('nr_ai_prompt_label');
			promptSetting.nameEl.id = promptLabelId;
			promptArea.setAttribute('aria-labelledby', promptLabelId);
		}
		const defaultPrompt = nrT('export.aiIntro');
		promptArea.value =
			typeof this.plugin.settings.aiPromptTemplate === 'string' && this.plugin.settings.aiPromptTemplate.trim()
				? this.plugin.settings.aiPromptTemplate
				: defaultPrompt;
		promptArea.addEventListener('change', async () => {
			const val = String(promptArea.value || '').trim();
			this.plugin.settings.aiPromptTemplate = !val || val === defaultPrompt.trim() ? '' : val;
			await this.plugin.saveSettings();
		});
		const resetPromptBtn = nrMakeIconLabelBtn(doc, 'rotate-ccw', nrT('settings.aiPromptReset'), 'nr-btn nr-btn--ghost');
		resetPromptBtn.addEventListener('click', async () => {
			this.plugin.settings.aiPromptTemplate = '';
			promptArea.value = nrT('export.aiIntro');
			await this.plugin.saveSettings();
			new Notice(nrT('settings.aiPromptResetNotice'), 2000);
		});
		promptSetting.controlEl.appendChild(resetPromptBtn);

		const agentSetting = new Setting(containerEl)
			.setName(nrT('settings.aiAgentName'))
			.setDesc(nrT('settings.aiDesc'));
		const copyAiBtn = nrMakeIconLabelBtn(doc, 'sparkles', nrT('settings.copyAiSnippet'), 'nr-btn nr-btn--ghost');
		copyAiBtn.addEventListener('click', () => {
			const snippet = nrT('settings.aiSnippetBody', {
				indexPath: this.plugin.store.indexPath(),
				reviewDir: this.plugin.store.reviewDir,
			});
			const env = nrGetDomEnv(containerEl);
			nrCopyToClipboard(
				snippet,
				env.doc,
				env.win,
				() => new Notice(nrT('settings.aiSnippetCopied'), 3500),
				() => new Notice(nrT('export.copyFailed'))
			);
		});
		agentSetting.controlEl.appendChild(copyAiBtn);

		const focusingAiPrompt = !!this.plugin._focusAiPromptOnOpen;
		if (focusingAiPrompt) {
			this.plugin._focusAiPromptOnOpen = false;
			const win = nrGetDomEnv(containerEl).win;
			const focusPrompt = () => {
				try {
					if (promptSetting.settingEl && typeof promptSetting.settingEl.scrollIntoView === 'function') {
						promptSetting.settingEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
					}
					if (typeof promptArea.focus === 'function') promptArea.focus();
				} catch (e) {
					/* 忽略 */
				}
			};
			if (win && typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(focusPrompt);
			else focusPrompt();
		}

		// 5. 存储与快捷键
		new Setting(containerEl).setName(nrT('settings.headingStorage')).setHeading();
		const dataBox = containerEl.createDiv({ cls: 'nr-settings-data' });
		dataBox.createEl('code', { text: `${this.plugin.store.reviewDir}/` });
		const countEl = dataBox.createEl('span', {
			cls: 'nr-settings-data-count',
			text: nrT('settings.dataCounting'),
		});
		this.plugin.countReviewFiles().then((n) => {
			countEl.textContent = nrT('settings.dataCount', { count: n });
		});
		dataBox.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.dataDesc'),
		});

		const hotkeySetting = new Setting(containerEl)
			.setName(nrT('settings.headingHotkeys'))
			.setDesc(nrT('settings.hotkeysDesc'));
		const openHotkeysBtn = nrMakeIconLabelBtn(doc, 'keyboard', nrT('settings.openHotkeysBtn'), 'nr-btn nr-btn--ghost');
		openHotkeysBtn.addEventListener('click', () => {
			const setting = this.app && this.app.setting;
			if (setting && typeof setting.openTabById === 'function') {
				setting.openTabById('hotkeys');
			}
		});
		hotkeySetting.controlEl.appendChild(openHotkeysBtn);

		const firstStatus = this.plugin.settings.statuses && this.plugin.settings.statuses[0];
		const firstStatusLabel = firstStatus && firstStatus.label ? firstStatus.label : nrT('status.confirmed');
		const cmdList = containerEl.createDiv({ cls: 'nr-settings-cmd-list' });
		cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint1') });
		this._cmdHint2El = cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint2', { label: firstStatusLabel }) });
		cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint3') });
		cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT('settings.cmdHint4') });

		if (prevScroll > 0 && !focusingAiPrompt) {
			containerEl.scrollTop = prevScroll;
		}
	}

	/** 渲染「顶栏进度与计数项」勾选网格（动态跟随自定义状态） */
	renderTopbarChipsGrid() {
		const grid = this._topbarChipsGrid;
		if (!grid) return;
		grid.textContent = '';
		if (!this.plugin.settings.topbarChips || typeof this.plugin.settings.topbarChips !== 'object') {
			this.plugin.settings.topbarChips = {};
		}
		const items = [
			{ key: 'progress', icon: 'check-circle-2', label: nrT('settings.chipProgress'), color: null },
			{ key: 'unmarked', icon: 'circle-dashed', label: nrT('topbar.unmarked'), color: null },
		];
		for (const s of this.plugin.settings.statuses || []) {
			if (s.countsAsDone) continue;
			items.push({ key: s.id, icon: null, label: s.label, color: s.color });
		}
		items.push({ key: 'comments', icon: 'message-square', label: nrT('topbar.comments'), color: null });

		for (const item of items) {
			const enabled = this.plugin.settings.topbarChips[item.key] !== false;
			const chip = grid.createEl('label', {
				cls: `nr-settings-tool-chip${enabled ? ' is-checked' : ''}`,
			});
			const input = chip.createEl('input', { type: 'checkbox' });
			input.checked = enabled;
			if (item.color) {
				const ico = chip.createSpan({ cls: 'nr-settings-tool-ico' });
				ico.setAttribute('aria-hidden', 'true');
				const dot = ico.createSpan({ cls: 'nr-chip-dot' });
				dot.style.setProperty('--nr-chip-color', item.color);
			} else {
				const ico = chip.createSpan({ cls: 'nr-settings-tool-ico' });
				nrMountIcon(ico, item.icon, '');
			}
			chip.createSpan({ cls: 'nr-settings-tool-label', text: item.label });
			input.addEventListener('change', async () => {
				this.plugin.settings.topbarChips[item.key] = input.checked;
				chip.classList.toggle('is-checked', input.checked);
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});
		}
	}

	/** 填充「不自动标记 + 所有非完成态」下拉框 */
	populateStatusDropdown(dropdown, currentId) {
		if (!dropdown) return;
		const selectEl = dropdown.selectEl;
		if (selectEl) {
			if (selectEl.options) selectEl.options.length = 0;
			else selectEl.textContent = '';
		}
		dropdown.addOption('', nrT('settings.autoNoteStatusNone'));
		for (const s of this.plugin.settings.statuses || []) {
			if (s.countsAsDone) continue;
			dropdown.addOption(s.id, s.label);
		}
		dropdown.setValue(currentId || '');
	}

	/** 填充「写段落备注时自动标记为」下拉框 */
	populateAutoNoteDropdown() {
		this.populateStatusDropdown(this._autoNoteDropdown, this.plugin.autoNoteStatusId() || '');
	}

	/** 填充「写行内批注时自动标记所属段落为」下拉框 */
	populateAutoInlineDropdown() {
		this.populateStatusDropdown(
			this._autoInlineDropdown,
			this.plugin.autoInlineCommentStatusId() || ''
		);
	}

	/** 状态改名或切换「计入进度」后，原地同步页面下方的依赖文案与下拉选项 */
	refreshDependentSettings() {
		this.populateAutoNoteDropdown();
		this.populateAutoInlineDropdown();
		this.renderTopbarChipsGrid();
		if (this._cmdHint2El) {
			const firstStatus = this.plugin.settings.statuses && this.plugin.settings.statuses[0];
			const firstStatusLabel = firstStatus && firstStatus.label ? firstStatus.label : nrT('status.confirmed');
			this._cmdHint2El.textContent = nrT('settings.cmdHint2', { label: firstStatusLabel });
		}
	}

	/** 「圆点与右侧内容的间距」说明：圆点紧邻行号时说明作用于行号 */
	gutterGapDesc() {
		const pos = this.plugin.settings.gutterPosition || 'left-of-numbers';
		const withNumbers = this.plugin.nativeLineNumbersOn();
		if (withNumbers && pos === 'left-of-numbers') {
			return nrT('settings.gutterGapToNumbers');
		}
		return nrT('settings.gutterGapToText');
	}

	renderStatuses(containerEl) {
		const doc = containerEl.ownerDocument || document;
		const wrap = containerEl.createDiv({ cls: 'nr-settings-statuses' });
		new Setting(wrap).setName(nrT('settings.headingStatuses')).setHeading();

		const actionsBar = wrap.createDiv({ cls: 'nr-settings-status-actions' });
		const resetBtn = nrMakeIconLabelBtn(doc, 'rotate-ccw', nrT('settings.resetStatuses'), 'nr-btn nr-btn--ghost');
		resetBtn.addEventListener('click', async () => {
			const prev = this.plugin.settings.statuses.map((s) => Object.assign({}, s));
			const prevExportIds =
				this.plugin.settings.exportOptions && Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)
					? this.plugin.settings.exportOptions.includeStatusIds.slice()
					: [];
			const prevAutoNoteStatusId = this.plugin.settings.autoNoteStatusId;
			const prevAutoInlineStatusId = this.plugin.settings.autoInlineCommentStatusId;
			this.plugin.settings.statuses = nrDefaultStatusesForLocale(nrGetLocale());
			if (this.plugin.settings.exportOptions && Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)) {
				const validIds = new Set(this.plugin.settings.statuses.map((s) => s.id));
				this.plugin.settings.exportOptions.includeStatusIds =
					this.plugin.settings.exportOptions.includeStatusIds.filter((id) => validIds.has(id));
			}
			this.plugin.reconcileAutoNoteStatus();
			await this.plugin.saveSettings();
			this.plugin.refreshAllViews();
			this.display();
			nrShowActionNotice(
				nrT('settings.statusesResetNotice'),
				nrT('notice.undoBtn'),
				async () => {
					this.plugin.settings.statuses = prev;
					this.plugin.settings.autoNoteStatusId = prevAutoNoteStatusId;
					this.plugin.settings.autoInlineCommentStatusId = prevAutoInlineStatusId;
					if (this.plugin.settings.exportOptions && Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)) {
						this.plugin.settings.exportOptions.includeStatusIds = prevExportIds;
					}
					await this.plugin.saveSettings();
					this.plugin.refreshAllViews();
					if (this.containerEl && this.containerEl.isConnected) this.display();
					new Notice(nrT('settings.statusesRestoredNotice'), 2500);
				},
				8000
			);
		});
		actionsBar.appendChild(resetBtn);

		const addBtn = nrMakeIconLabelBtn(doc, 'plus', nrT('settings.addStatus'), 'nr-btn nr-btn--ghost');
		addBtn.addEventListener('click', async () => {
			const n = this.plugin.settings.statuses.length + 1;
			this.plugin.settings.statuses.push({
				id: `status_${Date.now().toString(36)}`,
				label: nrT('settings.statusDefaultName', { n }),
				color: NR_PRESET_COLORS[n % NR_PRESET_COLORS.length],
				icon: 'circle',
				countsAsDone: false,
			});
			await this.plugin.saveSettings();
			this.plugin.refreshAllViews();
			this.display();
		});
		actionsBar.appendChild(addBtn);

		const cols = wrap.createDiv({ cls: 'nr-settings-status-cols' });
		cols.createSpan({ cls: 'nr-col-ico', text: '' });
		cols.createSpan({ cls: 'nr-col-name', text: nrT('settings.colName') });
		cols.createSpan({ cls: 'nr-col-color', text: nrT('settings.colColor') });
		cols.createSpan({ cls: 'nr-col-icon', text: nrT('settings.colIcon') });
		cols.createSpan({ cls: 'nr-col-done', text: nrT('settings.colDone') });
		cols.createSpan({ cls: 'nr-col-act', text: '' });

		const list = wrap.createDiv({ cls: 'nr-settings-status-list' });
		const statuses = this.plugin.settings.statuses;

		statuses.forEach((status, index) => {
			const row = list.createDiv({ cls: 'nr-settings-status-row' });

			const ico = row.createDiv({ cls: 'nr-settings-status-ico' });
			ico.style.setProperty('--nr-color', status.color);
			ico.style.setProperty('--nr-color-fg', nrContrastTextColor(status.color));
			const initIconOk = nrMountIcon(ico, status.icon || 'circle', '•');

			const label = row.createEl('input', { type: 'text', cls: 'nr-settings-input' });
			label.value = status.label;
			label.setAttribute('aria-label', nrT('settings.statusLabelAria'));
			label.addEventListener('change', async () => {
				status.label = label.value.trim() || status.id;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.refreshDependentSettings();
			});

			const color = row.createEl('input', { type: 'color', cls: 'nr-settings-color' });
			color.value = status.color;
			color.setAttribute('aria-label', nrT('settings.statusColorAria'));
			color.addEventListener('input', () => {
				status.color = color.value;
				ico.style.setProperty('--nr-color', color.value);
				ico.style.setProperty('--nr-color-fg', nrContrastTextColor(color.value));
			});
			color.addEventListener('change', async () => {
				status.color = color.value;
				ico.style.setProperty('--nr-color', color.value);
				ico.style.setProperty('--nr-color-fg', nrContrastTextColor(color.value));
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.renderTopbarChipsGrid();
			});

			const icon = row.createEl('input', { type: 'text', cls: 'nr-settings-input nr-settings-icon' });
			icon.value = status.icon || '';
			icon.setAttribute('placeholder', nrT('settings.statusIconPlaceholder'));
			icon.setAttribute('aria-label', nrT('settings.statusIconAria'));
			const iconErrId = nrUid('nr_icon_err');
			const iconErr = row.createDiv({
				cls: 'nr-settings-icon-err',
				text: nrT('settings.invalidIconHint'),
			});
			iconErr.id = iconErrId;
			iconErr.setAttribute('role', 'status');
			const syncIconValid = (ok) => {
				icon.classList.toggle('is-invalid', !ok);
				icon.setAttribute('aria-invalid', ok ? 'false' : 'true');
				if (ok) {
					icon.removeAttribute('aria-describedby');
					iconErr.style.display = 'none';
				} else {
					icon.setAttribute('aria-describedby', iconErrId);
					iconErr.style.display = '';
				}
			};
			let hadIconError = !initIconOk;
			syncIconValid(initIconOk);
			icon.addEventListener('input', () => {
				const ok = nrMountIcon(ico, icon.value.trim() || 'circle', '•');
				if (ok && hadIconError) {
					syncIconValid(true);
					hadIconError = false;
				}
			});
			icon.addEventListener('blur', () => {
				const ok = nrMountIcon(ico, icon.value.trim() || 'circle', '•');
				syncIconValid(ok);
				hadIconError = !ok;
			});
			icon.addEventListener('change', async () => {
				status.icon = icon.value.trim() || 'circle';
				const ok = nrMountIcon(ico, status.icon, '•');
				syncIconValid(ok);
				hadIconError = !ok;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});

			const doneWrap = row.createEl('label', { cls: 'nr-settings-done' });
			const done = doneWrap.createEl('input', { type: 'checkbox' });
			done.checked = !!status.countsAsDone;
			done.addEventListener('change', async () => {
				if (!done.checked && !statuses.some((s) => s !== status && s.countsAsDone)) {
					done.checked = true;
					new Notice(nrT('notice.minOneDoneStatus'));
					return;
				}
				status.countsAsDone = done.checked;
				this.plugin.reconcileAutoNoteStatus();
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.refreshDependentSettings();
			});
			doneWrap.createEl('span', { text: nrT('settings.countsAsDone') });

			const moveGroup = row.createDiv({ cls: 'nr-settings-move-group' });
			const upBtn = doc.createElement('button');
			upBtn.className = 'nr-settings-move';
			upBtn.type = 'button';
			upBtn.disabled = index === 0;
			upBtn.setAttribute('aria-label', nrT('settings.moveUpAria'));
			nrMountIcon(upBtn, 'chevron-up', '↑');
			upBtn.addEventListener('click', async () => {
				if (index <= 0) return;
				const tmp = statuses[index - 1];
				statuses[index - 1] = statuses[index];
				statuses[index] = tmp;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.display();
			});
			moveGroup.appendChild(upBtn);

			const downBtn = doc.createElement('button');
			downBtn.className = 'nr-settings-move';
			downBtn.type = 'button';
			downBtn.disabled = index === statuses.length - 1;
			downBtn.setAttribute('aria-label', nrT('settings.moveDownAria'));
			nrMountIcon(downBtn, 'chevron-down', '↓');
			downBtn.addEventListener('click', async () => {
				if (index >= statuses.length - 1) return;
				const tmp = statuses[index + 1];
				statuses[index + 1] = statuses[index];
				statuses[index] = tmp;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.display();
			});
			moveGroup.appendChild(downBtn);

			const del = row.createEl('button', { cls: 'nr-settings-del' });
			del.type = 'button';
			del.setAttribute('aria-label', nrT('settings.deleteStatusAria'));
			nrMountIcon(del, 'x', '×');
			del.addEventListener('click', async () => {
				if (this.plugin.settings.statuses.length <= 1) {
					new Notice(nrT('notice.minOneStatus'));
					return;
				}
				if (status.countsAsDone && !this.plugin.settings.statuses.some((s) => s !== status && s.countsAsDone)) {
					new Notice(nrT('notice.minOneDoneStatus'));
					return;
				}
				const removed = this.plugin.settings.statuses.splice(index, 1);
				const removedId = removed[0] && removed[0].id;
				if (
					removedId &&
					this.plugin.settings.exportOptions &&
					Array.isArray(this.plugin.settings.exportOptions.includeStatusIds)
				) {
					this.plugin.settings.exportOptions.includeStatusIds =
						this.plugin.settings.exportOptions.includeStatusIds.filter((id) => id !== removedId);
				}
				this.plugin.reconcileAutoNoteStatus();
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
				this.display();
			});
		});

		const foot = wrap.createEl('p', { cls: 'nr-settings-desc' });
		foot.appendText(nrT('settings.statusesFootPrefix'));
		const link = foot.createEl('a', {
			text: nrT('settings.statusesFootLink'),
			href: 'https://lucide.dev/icons/',
		});
		link.setAttribute('target', '_blank');
		link.setAttribute('rel', 'noopener');
		foot.appendText(nrT('settings.statusesFootSuffix'));
	}
}
