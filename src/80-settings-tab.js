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
		containerEl.empty();
		containerEl.addClass('nr-settings');

		containerEl.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.intro'),
		});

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

		new Setting(containerEl).setName(nrT('settings.headingAppearance')).setHeading();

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

		new Setting(containerEl)
			.setName(nrT('settings.gutterPosName'))
			.setDesc(nrT('settings.gutterPosDesc'))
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

		new Setting(containerEl)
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

		new Setting(containerEl)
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

		new Setting(containerEl).setName(nrT('settings.headingBehavior')).setHeading();

		new Setting(containerEl)
			.setName(nrT('settings.autoIssueName'))
			.setDesc(nrT('settings.autoIssueDesc'))
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.autoIssueOnNote !== false).onChange(async (value) => {
					this.plugin.settings.autoIssueOnNote = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName(nrT('settings.dimOpacityName'))
			.setDesc(nrT('settings.dimOpacityDesc'))
			.addSlider((slider) =>
				slider
					.setLimits(0.1, 1, 0.05)
					.setValue(this.plugin.settings.dimOpacity == null ? 0.6 : this.plugin.settings.dimOpacity)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.dimOpacity = value;
						await this.plugin.saveSettings();
						this.plugin.refreshAllViews();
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

		new Setting(containerEl).setName(nrT('settings.headingData')).setHeading();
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
		dataBox.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.aiDesc'),
		});
		const dataActions = dataBox.createDiv({ cls: 'nr-settings-data-actions' });
		const doc = containerEl.ownerDocument || document;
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
		dataActions.appendChild(copyAiBtn);

		new Setting(containerEl)
			.setName(nrT('settings.aiExportName'))
			.setDesc(nrT('settings.aiExportDesc'));
		const aiChecks = containerEl.createDiv({ cls: 'nr-settings-checks' });
		const ensureAiCfg = () => {
			if (!this.plugin.settings.aiExport || typeof this.plugin.settings.aiExport !== 'object') {
				this.plugin.settings.aiExport = { includeMemo: true, includeComments: true, includeStatusIds: [] };
			}
			if (!Array.isArray(this.plugin.settings.aiExport.includeStatusIds)) {
				this.plugin.settings.aiExport.includeStatusIds = [];
			}
			return this.plugin.settings.aiExport;
		};
		const addCheck = (labelText, checked, dotColor, onToggle) => {
			const wrap = aiChecks.createEl('label', { cls: 'nr-settings-check' });
			const input = wrap.createEl('input', { type: 'checkbox' });
			input.checked = !!checked;
			input.addEventListener('change', async () => {
				await onToggle(input.checked);
			});
			if (dotColor) {
				const dot = wrap.createSpan({ cls: 'nr-badge-dot' });
				dot.style.setProperty('--nr-color', dotColor);
				dot.setAttribute('aria-hidden', 'true');
			}
			wrap.createSpan({ text: labelText });
		};
		const aiCfg = ensureAiCfg();
		addCheck(nrT('settings.aiExportMemo'), aiCfg.includeMemo !== false, null, async (on) => {
			ensureAiCfg().includeMemo = on;
			await this.plugin.saveSettings();
		});
		addCheck(nrT('settings.aiExportComments'), aiCfg.includeComments !== false, null, async (on) => {
			ensureAiCfg().includeComments = on;
			await this.plugin.saveSettings();
		});
		for (const status of this.plugin.settings.statuses) {
			if (status.countsAsDone) continue;
			addCheck(
				nrT('settings.aiExportStatusOnly', { label: status.label }),
				aiCfg.includeStatusIds.includes(status.id),
				status.color,
				async (on) => {
					const cfg = ensureAiCfg();
					const next = new Set(cfg.includeStatusIds);
					if (on) next.add(status.id);
					else next.delete(status.id);
					cfg.includeStatusIds = Array.from(next);
					await this.plugin.saveSettings();
				}
			);
		}

		new Setting(containerEl).setName(nrT('settings.headingHotkeys')).setHeading();
		const help = containerEl.createDiv({ cls: 'nr-settings-keys' });
		help.createEl('p', {
			cls: 'nr-settings-desc',
			text: nrT('settings.hotkeysDesc'),
		});
		const cmdList = help.createDiv({ cls: 'nr-settings-cmd-list' });
		for (const key of ['settings.cmdHint1', 'settings.cmdHint2', 'settings.cmdHint3', 'settings.cmdHint4']) {
			cmdList.createEl('div', { cls: 'nr-settings-cmd', text: nrT(key) });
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
			this.plugin.settings.statuses = nrDefaultStatusesForLocale(nrGetLocale());
			await this.plugin.saveSettings();
			this.plugin.refreshAllViews();
			this.display();
			const notice = new Notice(nrT('settings.statusesResetNotice'), 8000);
			const noticeEl = notice && (notice.messageEl || notice.noticeEl);
			if (noticeEl && typeof noticeEl.createSpan === 'function' && typeof noticeEl.createEl === 'function') {
				noticeEl.textContent = '';
				const span = noticeEl.createSpan({ text: nrT('settings.statusesResetNotice') });
				span.addClass('nr-notice-text');
				const undoBtn = noticeEl.createEl('button', { text: nrT('notice.undoBtn'), cls: 'nr-notice-undo' });
				undoBtn.type = 'button';
				undoBtn.addEventListener('click', async (e2) => {
					e2.preventDefault();
					if (notice.hide) notice.hide();
					this.plugin.settings.statuses = prev;
					await this.plugin.saveSettings();
					this.plugin.refreshAllViews();
					if (this.containerEl && this.containerEl.isConnected) this.display();
					new Notice(nrT('settings.statusesRestoredNotice'), 2500);
				});
			}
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
			syncIconValid(initIconOk);
			icon.addEventListener('input', () => {
				const ok = nrMountIcon(ico, icon.value.trim() || 'circle', '•');
				syncIconValid(ok);
			});
			icon.addEventListener('change', async () => {
				status.icon = icon.value.trim() || 'circle';
				const ok = nrMountIcon(ico, status.icon, '•');
				syncIconValid(ok);
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});

			const doneWrap = row.createEl('label', { cls: 'nr-settings-done' });
			const done = doneWrap.createEl('input', { type: 'checkbox' });
			done.checked = !!status.countsAsDone;
			done.addEventListener('change', async () => {
				status.countsAsDone = done.checked;
				await this.plugin.saveSettings();
				this.plugin.refreshAllViews();
			});
			doneWrap.createEl('span', { text: nrT('settings.countsAsDone') });

			const moveGroup = row.createDiv({ cls: 'nr-settings-move-group' });
			const upBtn = doc.createElement('button');
			upBtn.className = 'nr-settings-move';
			upBtn.type = 'button';
			upBtn.disabled = index === 0;
			upBtn.title = nrT('settings.moveUpAria');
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
			downBtn.title = nrT('settings.moveDownAria');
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
			del.title = nrT('settings.deleteStatusAria');
			del.setAttribute('aria-label', nrT('settings.deleteStatusAria'));
			nrMountIcon(del, 'x', '×');
			del.addEventListener('click', async () => {
				if (this.plugin.settings.statuses.length <= 1) {
					new Notice(nrT('notice.minOneStatus'));
					return;
				}
				this.plugin.settings.statuses.splice(index, 1);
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
