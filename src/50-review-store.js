/* ==========================================================================
 * Marginalia Review · 50-review-store
 * 单笔记单 JSON 稀疏存储：<configDir>/plugins/<id>/reviews/<hash>.json
 * 空数据自动删文件；重命名/删除跟随；500ms 防抖写盘；64-bit 哈希 + 旧 32-bit 文件无感迁移。
 * ========================================================================== */

class NrReviewStore {
	constructor(plugin) {
		this.plugin = plugin;
		this.app = plugin.app;
		/** @type {Map<string, object>} filePath -> data */
		this.cache = new Map();
		/** @type {Map<string, any>} filePath -> timer */
		this.timers = new Map();
		/** 已经从磁盘成功读过的笔记：只有这些才允许写盘 */
		this.loaded = new Set();
		/** 读取失败的笔记：宁可停写，也不要用空数据覆盖磁盘 */
		this.failed = new Set();
		/** 进行中的读取（同一篇并发只读一次） */
		this.loading = new Map();
		this.dirReady = false;
		this._readyDir = '';
		/** @type {Object<string, string>|null} 轻量路径映射：filePath -> hash.json */
		this._index = null;
		this._indexLoading = null;
		this._indexQueue = Promise.resolve();
	}

	get reviewDir() {
		return nrResolveReviewDir(this.app, this.plugin && this.plugin.manifest);
	}

	isLoaded(filePath) {
		return this.loaded.has(filePath);
	}

	isFailed(filePath) {
		return this.failed.has(filePath);
	}

	get adapter() {
		return this.app.vault.adapter;
	}

	pathFor(filePath) {
		return `${this.reviewDir}/${nrPathHashHex(filePath)}.json`;
	}

	/** 外部改写导致标记缩水时的单份备份（每篇最多一份） */
	pathForBackup(filePath) {
		return `${this.reviewDir}/${nrPathHashHex(filePath)}.bak.json`;
	}

	/** 兼容旧版 32-bit FNV-1a 哈希路径（仅用于无感迁移与清理） */
	legacyPathFor(filePath) {
		return `${this.reviewDir}/${nrHashHex(filePath)}.json`;
	}

	legacyPathForBackup(filePath) {
		return `${this.reviewDir}/${nrHashHex(filePath)}.bak.json`;
	}

	/** 供本地 AI 代理按笔记路径反查审阅 JSON 的轻量索引文件 */
	indexPath() {
		return `${this.reviewDir}/index.json`;
	}

	_enqueueIndex(fn) {
		const run = () => Promise.resolve().then(fn);
		const next = (this._indexQueue || Promise.resolve()).then(run, run);
		this._indexQueue = next.catch(() => {});
		return next;
	}

	async loadIndex() {
		if (this._index) return this._index;
		if (this._indexLoading) return this._indexLoading;
		this._indexLoading = (async () => {
			const map = {};
			try {
				const idxPath = this.indexPath();
				if (await this.adapter.exists(idxPath)) {
					const raw = JSON.parse(await this.adapter.read(idxPath));
					const files = raw && typeof raw.files === 'object' && raw.files ? raw.files : {};
					for (const k of Object.keys(files)) {
						if (typeof files[k] === 'string' && files[k]) map[k] = files[k];
					}
				}
			} catch (e) {
				/* 索引损坏时退回空映射，不阻塞主数据读写 */
			}
			this._index = map;
			return map;
		})().finally(() => {
			this._indexLoading = null;
		});
		return this._indexLoading;
	}

	async writeIndex(map) {
		const idxPath = this.indexPath();
		const keys = Object.keys(map).sort();
		if (!keys.length) {
			if (await this.adapter.exists(idxPath)) await this.adapter.remove(idxPath);
			return;
		}
		const sorted = {};
		for (const k of keys) sorted[k] = map[k];
		await this.ensureDir();
		await this.adapter.write(
			idxPath,
			JSON.stringify(
				{
					schemaVersion: NR_SCHEMA_VERSION,
					updatedAt: Date.now(),
					files: sorted,
				},
				null,
				2
			)
		);
	}

	async updateIndex(filePath, filename) {
		if (!filePath) return;
		return this._enqueueIndex(async () => {
			try {
				const map = await this.loadIndex();
				if (filename) {
					if (map[filePath] === filename) return;
					map[filePath] = filename;
				} else {
					if (!(filePath in map)) return;
					delete map[filePath];
				}
				await this.writeIndex(map);
			} catch (e) {
				console.error(`[${NR_ID}] 更新审阅索引失败`, e);
			}
		});
	}

	/** 首次升级时为已有的审阅 JSON 自动回填 index.json（已存在则直接跳过） */
	async ensureIndex() {
		return this._enqueueIndex(async () => {
			try {
				const idxPath = this.indexPath();
				if (await this.adapter.exists(idxPath)) return;
				if (!this.adapter || typeof this.adapter.list !== 'function') return;
				const listed = await this.adapter.list(this.reviewDir);
				const files = (listed && listed.files) || [];
				const map = this._index ? Object.assign({}, this._index) : {};
				for (const full of files) {
					const base = String(full).split('/').pop();
					if (!base || !base.endsWith('.json') || base.endsWith('.bak.json') || base === 'index.json') {
						continue;
					}
					try {
						const raw = JSON.parse(await this.adapter.read(full));
						if (raw && typeof raw.filePath === 'string' && raw.filePath && !(raw.filePath in map)) {
							map[raw.filePath] = base;
						}
					} catch (e) {
						/* 跳过损坏文件 */
					}
				}
				this._index = map;
				if (Object.keys(map).length) await this.writeIndex(map);
			} catch (e) {
				/* 目录尚不存在或不支持 list 时忽略 */
			}
		});
	}

	emptyData(filePath) {
		return {
			schemaVersion: NR_SCHEMA_VERSION,
			filePath: filePath || '',
			reviewEnabled: false,
			dimConfirmed: false,
			autoMarkOnScroll: false,
			noteMemo: '',
			updatedAt: Date.now(),
			blockMarks: [],
			inlineMarks: [],
		};
	}

	normalize(raw, filePath) {
		const base = this.emptyData(filePath);
		if (!raw || typeof raw !== 'object') return base;
		const out = Object.assign(base, {
			schemaVersion: raw.schemaVersion || NR_SCHEMA_VERSION,
			filePath: filePath || raw.filePath || '',
			reviewEnabled: raw.reviewEnabled === true,
			dimConfirmed: raw.dimConfirmed === true,
			autoMarkOnScroll: raw.autoMarkOnScroll === true,
			noteMemo: typeof raw.noteMemo === 'string' ? raw.noteMemo : '',
			updatedAt: raw.updatedAt || Date.now(),
			blockMarks: Array.isArray(raw.blockMarks) ? raw.blockMarks.filter(Boolean) : [],
			inlineMarks: Array.isArray(raw.inlineMarks) ? raw.inlineMarks.filter(Boolean) : [],
		});
		for (const m of out.blockMarks) {
			if (m.statusId === undefined) m.statusId = null;
			if (typeof m.note !== 'string') m.note = '';
			if (typeof m.startLine !== 'number') m.startLine = 0;
			m.resolved = m.resolved === true;
			m.isOrphaned = m.isOrphaned === true;
		}
		for (const m of out.inlineMarks) {
			if (typeof m.selectedText !== 'string') m.selectedText = '';
			if (typeof m.comment !== 'string') m.comment = '';
			m.resolved = m.resolved === true;
			m.isOrphaned = m.isOrphaned === true;
		}
		return out;
	}

	isEmpty(data) {
		if (!data) return true;
		return (
			!data.reviewEnabled &&
			!String(data.noteMemo || '').trim() &&
			(!data.blockMarks || data.blockMarks.length === 0) &&
			(!data.inlineMarks || data.inlineMarks.length === 0)
		);
	}

	has(filePath) {
		const data = this.cache.get(filePath);
		return !!data && !this.isEmpty(data);
	}

	/** 同步取缓存（未加载时返回 null） */
	get(filePath) {
		return this.cache.get(filePath) || null;
	}

	async ensureDir() {
		const dir = this.reviewDir;
		if (this.dirReady && this._readyDir === dir) return;
		try {
			const exists = await this.adapter.exists(dir);
			if (!exists) await this.adapter.mkdir(dir);
		} catch (e) {
			// 目录已存在时 mkdir 可能抛错，忽略
		}
		this.dirReady = true;
		this._readyDir = dir;
	}

	/**
	 * 读盘加载。**只认已从磁盘读过的缓存**：
	 * 之前这里用 cache.has() 直接短路，而 persistView 会先塞一个空对象进缓存，
	 * 结果「加载」拿到的是空数据，随后写盘把整篇标记抹掉。
	 */
	async load(filePath) {
		if (this.loaded.has(filePath)) return this.cache.get(filePath);
		if (this.loading.has(filePath)) return this.loading.get(filePath);

		const promise = this.readFromDisk(filePath);
		this.loading.set(filePath, promise);
		try {
			return await promise;
		} finally {
			this.loading.delete(filePath);
		}
	}

	/** 读取并校验 filePath，防止哈希碰撞误读/覆盖另一篇笔记的数据 */
	async readIfMatches(diskPath, expectedFilePath) {
		if (!(await this.adapter.exists(diskPath))) return null;
		const text = await this.adapter.read(diskPath);
		const raw = JSON.parse(text);
		if (raw && raw.filePath && raw.filePath !== expectedFilePath) {
			console.warn(
				`[${NR_ID}] 审阅文件哈希冲突：${diskPath} 记录的路径为 ${raw.filePath}，与 ${expectedFilePath} 不符`
			);
			return { mismatch: true, raw };
		}
		return { mismatch: false, raw, data: this.normalize(raw, expectedFilePath) };
	}

	async readFromDisk(filePath) {
		let data = null;
		let failed = false;
		let migrateLegacy = false;
		const path = this.pathFor(filePath);
		const legacyPath = this.legacyPathFor(filePath);
		try {
			const hit = await this.readIfMatches(path, filePath);
			if (hit) {
				if (hit.mismatch) {
					failed = true;
				} else {
					data = hit.data;
				}
			} else if (legacyPath !== path) {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) {
					data = legacyHit.data;
					migrateLegacy = true;
				} else if (legacyHit && legacyHit.mismatch) {
					console.warn(`[${NR_ID}] 已跳过不匹配的旧版审阅文件：${legacyPath}`);
				}
			}
		} catch (e) {
			failed = true;
			console.error(`[${NR_ID}] 读取审阅数据失败，已暂停该笔记的写入以免覆盖`, e);
		}

		if (failed) {
			// 读失败或哈希冲突 → 绝不标记为已加载，后续 persistView / saveNow 全部跳过
			this.failed.add(filePath);
			const fallback = this.cache.get(filePath) || this.emptyData(filePath);
			this.cache.set(filePath, fallback);
			if (this.plugin && this.plugin.notifyStoreFailure) this.plugin.notifyStoreFailure(filePath);
			return fallback;
		}

		const out = data || this.emptyData(filePath);
		this.cache.set(filePath, out);
		this.loaded.add(filePath);
		this.failed.delete(filePath);

		if (migrateLegacy) {
			try {
				if (!this.isEmpty(out)) {
					await this.saveNow(filePath);
				}
				if (await this.adapter.exists(legacyPath)) await this.adapter.remove(legacyPath);
				await this.migrateLegacyBackup(filePath);
			} catch (e) {
				console.error(`[${NR_ID}] 迁移旧版审阅文件失败`, e);
			}
		}
		return out;
	}

	/** 迁移旧 32-bit 备份文件到 64-bit 文件名（仅当路径匹配时） */
	async migrateLegacyBackup(filePath) {
		const oldBak = this.legacyPathForBackup(filePath);
		const newBak = this.pathForBackup(filePath);
		if (oldBak === newBak) return;
		try {
			const hit = await this.readIfMatches(oldBak, filePath);
			if (hit && !hit.mismatch) {
				if (!(await this.adapter.exists(newBak))) {
					await this.ensureDir();
					await this.adapter.write(newBak, JSON.stringify(hit.raw, null, 2));
				}
				await this.adapter.remove(oldBak);
			}
		} catch (e) {
			/* 忽略 */
		}
	}

	/** 直接写入（不做防抖），空数据则删文件 */
	async saveNow(filePath) {
		// 没有成功读过磁盘就绝不写：否则会用内存里的空状态覆盖真实数据
		if (!this.loaded.has(filePath)) return false;
		const data = this.cache.get(filePath);
		if (!data) return false;
		data.updatedAt = Date.now();
		const path = this.pathFor(filePath);
		try {
			if (this.isEmpty(data)) {
				if (await this.adapter.exists(path)) await this.adapter.remove(path);
				this.cache.delete(filePath);
				// 必须同步清 loaded：否则下一次 store.load() 命中 loaded 却拿不到 cache，
				// 返回 undefined，loadInto() 访问 data.reviewEnabled 直接抛错
				this.loaded.delete(filePath);
				await this.updateIndex(filePath, null);
				return true;
			}
			await this.ensureDir();
			const payload = {
				schemaVersion: NR_SCHEMA_VERSION,
				filePath: data.filePath || filePath,
				reviewEnabled: !!data.reviewEnabled,
				dimConfirmed: !!data.dimConfirmed,
				autoMarkOnScroll: !!data.autoMarkOnScroll,
				noteMemo: typeof data.noteMemo === 'string' ? data.noteMemo : '',
				updatedAt: data.updatedAt,
				blockMarks: (data.blockMarks || []).map(nrStripRuntimeFields),
				inlineMarks: (data.inlineMarks || []).map(nrStripRuntimeFields),
			};
			await this.adapter.write(path, JSON.stringify(payload, null, 2));
			await this.updateIndex(filePath, `${nrPathHashHex(filePath)}.json`);
			return true;
		} catch (e) {
			console.error(`[${NR_ID}] 写入审阅数据失败`, e);
			return false;
		}
	}

	/** 500ms 防抖写盘（坚果云同步友好） */
	scheduleSave(filePath, delay) {
		if (this.timers.has(filePath)) clearTimeout(this.timers.get(filePath));
		const timer = setTimeout(() => {
			this.timers.delete(filePath);
			this.saveNow(filePath);
		}, typeof delay === 'number' ? delay : 500);
		this.timers.set(filePath, timer);
	}

	flush(filePath) {
		const timer = this.timers.get(filePath);
		if (timer) {
			clearTimeout(timer);
			this.timers.delete(filePath);
		}
		return this.saveNow(filePath);
	}

	async remove(filePath) {
		this.loaded.delete(filePath);
		this.failed.delete(filePath);
		this.loading.delete(filePath);
		const timer = this.timers.get(filePath);
		if (timer) {
			clearTimeout(timer);
			this.timers.delete(filePath);
		}
		this.cache.delete(filePath);
		const path = this.pathFor(filePath);
		const legacyPath = this.legacyPathFor(filePath);
		try {
			const hit = await this.readIfMatches(path, filePath);
			if (hit && !hit.mismatch) await this.adapter.remove(path);
		} catch (e) {
			console.error(`[${NR_ID}] 删除审阅数据失败`, e);
		}
		if (legacyPath !== path) {
			try {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) await this.adapter.remove(legacyPath);
			} catch (e) {
				/* 忽略 */
			}
		}
		await this.removeBackup(filePath);
		await this.updateIndex(filePath, null);
	}

	/**
	 * 写入备份。snapshot 是「覆盖前」的数据副本，直接落盘。
	 * @returns {Promise<boolean>} 是否写成功
	 */
	async writeBackup(filePath, snapshot) {
		try {
			await this.ensureDir();
			const payload = {
				schemaVersion: NR_SCHEMA_VERSION,
				filePath,
				reviewEnabled: !!snapshot.reviewEnabled,
				dimConfirmed: !!snapshot.dimConfirmed,
				autoMarkOnScroll: !!snapshot.autoMarkOnScroll,
				noteMemo: typeof snapshot.noteMemo === 'string' ? snapshot.noteMemo : '',
				updatedAt: Date.now(),
				backupOf: filePath,
				blockMarks: (snapshot.blockMarks || []).map((m) => Object.assign({}, m)),
				inlineMarks: (snapshot.inlineMarks || []).map((m) => Object.assign({}, m)),
			};
			await this.adapter.write(this.pathForBackup(filePath), JSON.stringify(payload, null, 2));
			return true;
		} catch (e) {
			console.error(`[${NR_ID}] 写入备份失败`, e);
			return false;
		}
	}

	/** 读取备份（没有则返回 null，兼容旧 32-bit 文件名） */
	async readBackup(filePath) {
		try {
			const path = this.pathForBackup(filePath);
			const hit = await this.readIfMatches(path, filePath);
			if (hit) return hit.mismatch ? null : hit.data;
			const legacyPath = this.legacyPathForBackup(filePath);
			if (legacyPath !== path) {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) return legacyHit.data;
			}
			return null;
		} catch (e) {
			console.error(`[${NR_ID}] 读取备份失败`, e);
			return null;
		}
	}

	async removeBackup(filePath) {
		const path = this.pathForBackup(filePath);
		try {
			const hit = await this.readIfMatches(path, filePath);
			if (hit && !hit.mismatch) await this.adapter.remove(path);
		} catch (e) {
			/* 忽略 */
		}
		const legacyPath = this.legacyPathForBackup(filePath);
		if (legacyPath !== path) {
			try {
				const legacyHit = await this.readIfMatches(legacyPath, filePath);
				if (legacyHit && !legacyHit.mismatch) await this.adapter.remove(legacyPath);
			} catch (e) {
				/* 忽略 */
			}
		}
	}

	/** 文件重命名：迁移内存缓存与磁盘文件（含旧 32-bit 文件） */
	async rename(oldPath, newPath) {
		// 旧路径可能还有未落盘的防抖任务，先取消，避免它写回旧文件名
		const pending = this.timers.get(oldPath);
		if (pending) {
			clearTimeout(pending);
			this.timers.delete(oldPath);
		}
		const oldFile = this.pathFor(oldPath);
		const oldLegacyFile = this.legacyPathFor(oldPath);
		const data = this.cache.get(oldPath);
		if (!data) {
			// 缓存里没有也要尝试迁移磁盘上的旧文件
			try {
				let hit = await this.readIfMatches(oldFile, oldPath);
				let sourceFile = oldFile;
				if (!hit && oldLegacyFile !== oldFile) {
					hit = await this.readIfMatches(oldLegacyFile, oldPath);
					sourceFile = oldLegacyFile;
				}
				if (hit && !hit.mismatch) {
					const parsed = this.normalize(hit.raw, newPath);
					this.cache.set(newPath, parsed);
					this.loaded.add(newPath);
					const saved = await this.saveNow(newPath);
					if (!saved) {
						return;
					}
					if (sourceFile !== this.pathFor(newPath)) {
						await this.adapter.remove(sourceFile);
					}
					if (oldPath !== newPath) await this.updateIndex(oldPath, null);
				}
			} catch (e) {
				console.error(`[${NR_ID}] 迁移审阅数据失败`, e);
			}
			await this.moveBackup(oldPath, newPath);
			return;
		}
		this.cache.delete(oldPath);
		const wasLoaded = this.loaded.has(oldPath);
		const wasFailed = this.failed.has(oldPath);
		this.loaded.delete(oldPath);
		this.failed.delete(oldPath);
		data.filePath = newPath;
		this.cache.set(newPath, data);
		if (!wasLoaded) {
			if (wasFailed) this.failed.add(newPath);
			return;
		}
		this.loaded.add(newPath);
		const saved = await this.saveNow(newPath);
		if (!saved) return;
		if (oldPath !== newPath) await this.updateIndex(oldPath, null);
		for (const candidate of [oldFile, oldLegacyFile]) {
			if (candidate === this.pathFor(newPath)) continue;
			try {
				const hit = await this.readIfMatches(candidate, oldPath);
				if (hit && !hit.mismatch) await this.adapter.remove(candidate);
			} catch (e) {
				/* 忽略 */
			}
		}
		await this.moveBackup(oldPath, newPath);
	}

	/** 备份文件跟随重命名（失败不影响主流程，兼容旧 32-bit 文件名） */
	async moveBackup(oldPath, newPath) {
		try {
			const oldBackup = this.pathForBackup(oldPath);
			const oldLegacyBackup = this.legacyPathForBackup(oldPath);
			let hit = await this.readIfMatches(oldBackup, oldPath);
			let source = oldBackup;
			if (!hit && oldLegacyBackup !== oldBackup) {
				hit = await this.readIfMatches(oldLegacyBackup, oldPath);
				source = oldLegacyBackup;
			}
			if (hit && !hit.mismatch) {
				const payload = Object.assign({}, hit.raw, { filePath: newPath, backupOf: newPath });
				await this.ensureDir();
				await this.adapter.write(this.pathForBackup(newPath), JSON.stringify(payload, null, 2));
				if (source !== this.pathForBackup(newPath)) {
					await this.adapter.remove(source);
				}
			}
		} catch (e) {
			/* 忽略 */
		}
	}
}

/**
 * 标记集合的轻量签名：覆盖模式开关与每条标记的内容字段（status/note/resolved/styles/color/坐标），
 * 避免同文件多视图在 id 未变时漏掉属性变更同步。
 */
function nrMarkSignature(blockMarks, inlineMarks, flags) {
	const b = blockMarks || [];
	const i = inlineMarks || [];
	const f = flags
		? `${flags.enabled ? 1 : 0}${flags.dim ? 1 : 0}${flags.autoMark ? 1 : 0}${
				typeof flags.noteMemo === 'string' ? ':' + nrPathHashHex(flags.noteMemo) : ''
		  }`
		: '';
	const bp = b
		.map((m) =>
			[
				m.id || '',
				m.statusId || '',
				m.resolved ? 1 : 0,
				m.isOrphaned ? 1 : 0,
				typeof m.startLine === 'number' ? m.startLine : '',
				m.textHash || '',
				m.note || '',
			].join('\x1f')
		)
		.join('\x1e');
	const ip = i
		.map((m) =>
			[
				m.id || '',
				nrInlineStylesOf(m).join(','),
				m.color || '',
				m.resolved ? 1 : 0,
				m.isOrphaned ? 1 : 0,
				`${m.startLine || 0}:${m.startChar || 0}-${m.endLine || 0}:${m.endChar || 0}`,
				m.comment || '',
			].join('\x1f')
		)
		.join('\x1e');
	return `${f}|${b.length}:${i.length}|${nrPathHashHex(bp)}:${nrPathHashHex(ip)}`;
}

/** 写盘前剥掉下划线开头的运行时字段 */
function nrStripRuntimeFields(mark) {
	const out = {};
	for (const key of Object.keys(mark)) {
		if (key.startsWith('_')) continue;
		out[key] = mark[key];
	}
	return out;
}
