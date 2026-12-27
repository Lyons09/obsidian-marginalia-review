/* ==========================================================================
 * Marginalia Review · 40-reconciler
 * 纯函数：CM6 ChangeDesc 偏移映射（实时）+ 外部修改后的多信号模糊重锚定。
 * changes 用朴素结构 {fromA,toA,fromB,toB} 描述，插件侧从 tr.changes 转出来，
 * 这样本模块完全不依赖 @codemirror/state，可在 node 里直接单测。
 * ========================================================================== */

/**
 * 由变更列表构造偏移映射器。
 * @param {Array<{fromA:number,toA:number,fromB:number,toB:number}>} changes
 */
function nrBuildOffsetMapper(changes) {
	const list = (changes || [])
		.slice()
		.sort((a, b) => a.fromA - b.fromA || a.toA - b.toA);

	return {
		mapPos(pos, assoc) {
			const p = typeof pos === 'number' ? pos : 0;
			const dir = assoc == null ? 1 : assoc;
			let delta = 0;
			for (const ch of list) {
				const oldLen = ch.toA - ch.fromA;
				const newLen = ch.toB - ch.fromB;
				if (p < ch.fromA) break;
				if (p > ch.toA) {
					delta += newLen - oldLen;
					continue;
				}
				return dir > 0 ? ch.fromB + newLen : ch.fromB;
			}
			return p + delta;
		},
		isFullReplace(oldLength) {
			return (
				list.length === 1 &&
				list[0].fromA === 0 &&
				list[0].toA >= oldLength &&
				list[0].fromB === 0
			);
		},
	};
}

/** 把节点元数据同步回标记（位置、指纹、章节路径） */
function nrSyncMarkMeta(mark, node) {
	mark.startLine = node.startLine;
	mark.endLine = node.endLine;
	mark.blockType = node.type;
	mark.headingPath = node.headingPath.slice();
	mark.fingerprint = node.fingerprint;
	mark.textHash = node.textHash;
}

/**
 * 阶段一：编辑器内的实时偏移映射。
 * 就地更新 marks 的 _pos/_nodeIndex，返回 marks。
 */
function nrResyncBlockMarks(nodes, marks, mapper) {
	for (const mark of marks) {
		if (mark.isOrphaned) {
			mark._nodeIndex = -1;
			continue;
		}
		let pos = typeof mark._pos === 'number' ? mark._pos : null;
		if (pos === null) {
			const line = typeof mark.startLine === 'number' ? mark.startLine : 0;
			const guess = nodes.find((n) => line >= n.startLine && line <= n.endLine) || nodes[0];
			pos = guess ? guess.from : 0;
		}
		const mapped = mapper ? mapper.mapPos(pos, 1) : pos;
		mark._pos = mapped;
		const idx = nrFindNodeIndexForPos(nodes, mapped);
		const node = nodes[idx];
		if (node && mapped >= node.from && mapped <= node.to) {
			mark._nodeIndex = idx;
			mark.isOrphaned = false;
		} else {
			mark._nodeIndex = -1;
			mark.isOrphaned = true;
		}
	}

	// 冲突消解：整段被删除时 mapPos 会落到相邻段落，导致多条标记抢同一个块。
	// 每个块只保留一条（内容指纹一致者优先，其次行距最近），其余转为孤立，
	// 避免「静默覆盖」把相邻段落的标记顶掉。
	const byNode = new Map();
	for (const mark of marks) {
		if (mark._nodeIndex < 0) continue;
		const list = byNode.get(mark._nodeIndex);
		if (list) list.push(mark);
		else byNode.set(mark._nodeIndex, [mark]);
	}

	for (const [idx, list] of byNode) {
		if (list.length < 2) continue;
		const node = nodes[idx];
		const score = (mark) => {
			const hashHit = mark.textHash && node.textHash && mark.textHash === node.textHash ? 100 : 0;
			const lineGap = Math.abs((typeof mark.startLine === 'number' ? mark.startLine : 0) - node.startLine);
			return hashHit + Math.max(0, 20 - lineGap);
		};
		list.sort((a, b) => score(b) - score(a));
		for (let i = 1; i < list.length; i++) {
			list[i]._nodeIndex = -1;
			list[i].isOrphaned = true;
		}
	}

	// 内容指纹对不上，说明映射只是「落到了某个块里」，并不代表还是原来那段。
	// 两种情况仍视为原位编辑、直接接受：
	//   · 落点就是原来那一行（行号未变）；
	//   · 内容相似度足够高（改了措辞，但仍是同一段）。
	// 其余一律降级为未锚定，交给下面的强匹配重锚定——否则整段替换时，
	// 落在边界上的那条会静默占据别人的块。
	const suspects = [];
	for (const mark of marks) {
		if (mark._nodeIndex < 0) {
			suspects.push(mark);
			continue;
		}
		const node = nodes[mark._nodeIndex];
		const hashDiffers = !!(mark.textHash && node && node.textHash && mark.textHash !== node.textHash);
		if (!hashDiffers) continue;
		if (node.startLine === mark.startLine) continue;
		if (nrDiceSimilarity(mark.fingerprint || '', node.fingerprint || '') >= 0.55) continue;
		mark._nodeIndex = -1;
		mark.isOrphaned = true;
		suspects.push(mark);
	}

	if (suspects.length) {
		const occupied = new Set();
		for (const mark of marks) {
			if (!mark.isOrphaned && mark._nodeIndex >= 0) occupied.add(mark._nodeIndex);
		}
		// 阈值比冷启动更高：这里是「怀疑映射错了」的二次确认，
		// 只有内容高度相似才接受，避免把被删段落的标记吸到相邻段落上。
		nrAnchorMarks(nodes, suspects, 66, occupied);
	}

	// 最后同步元数据：否则 textHash 会被提前覆写，打分就失真了
	for (const mark of marks) {
		if (mark.isOrphaned || mark._nodeIndex < 0) continue;
		const node = nodes[mark._nodeIndex];
		if (node) nrSyncMarkMeta(mark, node);
	}
	return marks;
}

/* --------------------------------------------------------------------------
 * 模糊相似度
 * -------------------------------------------------------------------------- */

function nrBigrams(text) {
	const s = String(text || '');
	const out = [];
	for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
	return out;
}

/** Dice 系数（bigram） */
function nrDiceSimilarity(a, b) {
	const A = nrBigrams(a);
	const B = nrBigrams(b);
	if (!A.length || !B.length) return a && b && a === b ? 1 : 0;
	const counts = new Map();
	for (const g of A) counts.set(g, (counts.get(g) || 0) + 1);
	let overlap = 0;
	for (const g of B) {
		const c = counts.get(g) || 0;
		if (c > 0) {
			overlap += 1;
			counts.set(g, c - 1);
		}
	}
	return (2 * overlap) / (A.length + B.length);
}

/** 段落标记与候选块的综合打分（满分 100） */
function nrScoreBlockMatch(mark, node) {
	let score = 0;
	if (mark.textHash && node.textHash && mark.textHash === node.textHash) {
		score += 60;
	} else {
		score += nrDiceSimilarity(mark.fingerprint || '', node.fingerprint || '') * 55;
	}

	const mp = Array.isArray(mark.headingPath) ? mark.headingPath : [];
	const np = Array.isArray(node.headingPath) ? node.headingPath : [];
	if (mp.length === np.length && mp.every((t, i) => t === np[i])) {
		score += 20;
	} else if (mp.length || np.length) {
		let same = 0;
		const len = Math.min(mp.length, np.length);
		for (let i = 0; i < len; i++) if (mp[i] === np[i]) same += 1;
		score += Math.min(12, (same / Math.max(1, mp.length)) * 12);
	}

	if (mark.blockType && mark.blockType === node.type) score += 10;

	const lineDelta = Math.abs(node.startLine - (typeof mark.startLine === 'number' ? mark.startLine : 0));
	score += Math.max(0, 10 - lineDelta * 0.25);
	return score;
}

/**
 * 阶段二：冷启动 / 外部修改后的模糊重锚定。
 * @param {Array} nodes
 * @param {Array} marks
 * @param {number} [threshold=52]
 * @param {Iterable<number>} [occupied] 已被更高置信度占用的节点下标
 */
function nrAnchorMarks(nodes, marks, threshold, occupied) {
	const cut = typeof threshold === 'number' ? threshold : 52;
	const taken = new Set(occupied || []);
	const result = [];
	for (const mark of marks) {
		let bestIdx = -1;
		let bestScore = 0;
		for (let i = 0; i < nodes.length; i++) {
			if (taken.has(i)) continue;
			const s = nrScoreBlockMatch(mark, nodes[i]);
			if (s > bestScore) {
				bestScore = s;
				bestIdx = i;
			}
		}
		if (bestIdx >= 0 && bestScore >= cut) {
			taken.add(bestIdx);
			const node = nodes[bestIdx];
			mark._nodeIndex = bestIdx;
			mark._pos = node.from;
			mark.isOrphaned = false;
			nrSyncMarkMeta(mark, node);
		} else {
			mark._nodeIndex = -1;
			mark.isOrphaned = true;
		}
		result.push(mark);
	}
	return result;
}

/* --------------------------------------------------------------------------
 * 划词标记
 * -------------------------------------------------------------------------- */

/** 复用已算好的行起始偏移数组，二分查找行列坐标（0-based 行） */
function nrCoordsFromStarts(starts, from, to) {
	const locate = (pos) => {
		const target = Math.max(0, pos);
		let lo = 0;
		let hi = starts.length - 1;
		while (lo <= hi) {
			const mid = (lo + hi) >> 1;
			if (starts[mid] <= target) lo = mid + 1;
			else hi = mid - 1;
		}
		const line = Math.max(0, hi);
		return { line, ch: target - (starts[line] || 0) };
	};
	const a = locate(from);
	const b = locate(to);
	return { startLine: a.line, startChar: a.ch, endLine: b.line, endChar: b.ch };
}

/** 由字符偏移算行列坐标（0-based 行） */
function nrComputeInlineCoords(text, from, to) {
	return nrCoordsFromStarts(nrSplitLines(text).starts, from, to);
}

function nrOffsetForCoords(starts, line, ch) {
	const idx = nrClamp(line || 0, 0, starts.length - 1);
	return (starts[idx] || 0) + (ch || 0);
}

function nrCollectOccurrences(text, needle) {
	const out = [];
	if (!needle) return out;
	let at = text.indexOf(needle);
	while (at !== -1 && out.length < 500) {
		out.push(at);
		at = text.indexOf(needle, at + 1);
	}
	return out;
}

/**
 * 划词标记重锚定：先精确切片校验，再在章节范围内搜精确子串，最后用前后文夹逼打分。
 * @returns {Array} marks（就地更新 _from/_to）
 */
function nrAnchorInlineMarks(text, nodes, marks, threshold) {
	const cut = typeof threshold === 'number' ? threshold : 62;
	const { starts } = nrSplitLines(text);
	const total = text.length;

	for (const mark of marks) {
		const from = nrOffsetForCoords(starts, mark.startLine, mark.startChar);
		const to = nrOffsetForCoords(starts, mark.endLine, mark.endChar);
		const needle = mark.selectedText || '';
		if (!needle) {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = from >= to;
			continue;
		}

		if (to <= total && to > from && text.slice(from, to) === needle) {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = false;
			continue;
		}

		const candidates = nrCollectOccurrences(text, needle);
		if (!candidates.length) {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = true;
			continue;
		}

		const before = String(mark.contextBefore || '').slice(-40);
		const after = String(mark.contextAfter || '').slice(0, 40);
		let best = -1;
		let bestScore = 0;

		candidates.forEach((at, order) => {
			let score = 55;
			const bSlice = text.slice(Math.max(0, at - before.length), at);
			const aSlice = text.slice(at + needle.length, at + needle.length + after.length);
			if (before) score += nrDiceSimilarity(before, bSlice) * 15;
			if (after) score += nrDiceSimilarity(after, aSlice) * 15;

			const nodeIdx = nrFindNodeIndexForPos(nodes, at);
			const node = nodes[nodeIdx];
			if (node && mark.headingPath && node.headingPath) {
				const same =
					node.headingPath.length === mark.headingPath.length &&
					node.headingPath.every((t, i) => t === mark.headingPath[i]);
				if (same) score += 15;
			}
			score += Math.max(0, 15 - Math.abs(order - (mark.occurrenceIndex || 0)) * 3);
			if (at === from) score += 8;
			if (score > bestScore) {
				bestScore = score;
				best = at;
			}
		});

		if (best >= 0 && bestScore >= cut) {
			mark._from = best;
			mark._to = best + needle.length;
			mark.isOrphaned = false;
			const coords = nrCoordsFromStarts(starts, mark._from, mark._to);
			mark.startLine = coords.startLine;
			mark.startChar = coords.startChar;
			mark.endLine = coords.endLine;
			mark.endChar = coords.endChar;
			const nodeIdx = nrFindNodeIndexForPos(nodes, best);
			if (nodes[nodeIdx]) mark.headingPath = nodes[nodeIdx].headingPath.slice();
		} else {
			mark._from = from;
			mark._to = to;
			mark.isOrphaned = true;
		}
	}
	return marks;
}

/**
 * 实时映射划词标记（编辑器内输入）。
 * @param {Array} [collapsed] 传入时，把「区间塌陷」的标记收集到这里交给调用方
 *   重锚定；不传则沿用旧行为（无批注直接丢弃、有批注转孤立）。
 */
function nrResyncInlineMarks(text, marks, mapper, collapsed) {
	const total = text.length;
	const { starts } = nrSplitLines(text);
	const kept = [];
	for (const mark of marks) {
		if (mark.isOrphaned) {
			if (collapsed) collapsed.push(mark);
			else if (String(mark.comment || '').trim()) kept.push(mark);
			continue;
		}
		let from = typeof mark._from === 'number' ? mark._from : null;
		let to = typeof mark._to === 'number' ? mark._to : null;
		if (from === null || to === null) {
			from = nrOffsetForCoords(starts, mark.startLine, mark.startChar);
			to = nrOffsetForCoords(starts, mark.endLine, mark.endChar);
		}
		const nf = mapper ? mapper.mapPos(from, 1) : from;
		const nt = mapper ? mapper.mapPos(to, -1) : to;
		mark._from = nf;
		mark._to = nt;
		if (nt <= nf || nt > total) {
			mark.isOrphaned = true;
			if (collapsed) {
				// 交给调用方先尝试重锚定，捞不回来再按原规则处理
				collapsed.push(mark);
				continue;
			}
			// 文字被彻底删空：纯视觉标记直接移除；带文字的批注保留为孤立项，防误删
			if (String(mark.comment || '').trim()) kept.push(mark);
			continue;
		}
		mark.isOrphaned = false;
		mark.selectedText = text.slice(nf, nt);
		const coords = nrCoordsFromStarts(starts, nf, nt);
		mark.startLine = coords.startLine;
		mark.startChar = coords.startChar;
		mark.endLine = coords.endLine;
		mark.endChar = coords.endChar;
		kept.push(mark);
	}
	return kept;
}
