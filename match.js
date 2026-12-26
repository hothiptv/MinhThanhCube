const justJoinedMap = {};
let activeResultMatchId = null;
let activeRoundIndex = 0;
let activeResultEditMode = false;
let expandedSolverMemberId = null;
let draftExtraMemberIds = [];
let removedEditorMemberIds = [];

function getReadyModal(modalId) {
    const existingInBody = document.querySelectorAll(`body > #${modalId}`);
    const modalEl = document.getElementById(modalId);
    if (!modalEl) return null;

    if (modalEl.parentElement !== document.body) {
        existingInBody.forEach(old => old.remove());
        document.body.appendChild(modalEl);
    }
    return modalEl;
}

function canManageTournament(t) {
    const u = state.currentUser;
    if (!u || !t) return false;
    return u.role === 'admin' || (Array.isArray(t.referees) && t.referees.includes(u.id));
}

function canEditTournamentResults(t) {
    if (!t || !canManageTournament(t)) return false;
    return t.status === 'completed';
}

function isMatchDatePastToday(t) {
    if (!t) return false;
    const end = t.endDate || t.date;
    if (!end) return false;
    const today = new Date().toISOString().slice(0, 10);
    return today > end;
}

function toggleJoinTournament(id) {
    const u = state.currentUser;
    const t = state.tournaments.find(x => x.id === id);
    if (!u || !t) return;
    t.participants = Array.isArray(t.participants) ? t.participants : [];
    t.referees = Array.isArray(t.referees) ? t.referees : [];

    const idx = t.participants.indexOf(u.id);
    if (idx === -1) {
        t.participants.push(u.id);
        justJoinedMap[id] = true;
        renderMatches();
        setTimeout(() => { delete justJoinedMap[id]; renderMatches(); }, 1000);
        showToast('Đã tham gia giải đấu!');
    } else {
        t.participants.splice(idx, 1);
        t.referees = t.referees.filter(rid => rid !== u.id);
        (t.locations || []).forEach(l => l.votes = (l.votes || []).filter(vid => vid !== u.id));
        delete justJoinedMap[id];
        showToast('Đã hủy tham gia và hủy bình chọn');
        renderMatches();
    }
    saveToFirebase();
}

function parseSolverToSeconds(str) {
    if (!str) return null;
    const s = String(str).trim();
    if (!s) return null;
    if (s.includes(':')) {
        const parts = s.split(':');
        if (parts.length !== 2) return NaN;
        const m = parseInt(parts[0], 10);
        const sec = parseFloat(parts[1]);
        if (Number.isNaN(m) || Number.isNaN(sec) || sec >= 60 || sec < 0) return NaN;
        return m * 60 + sec;
    }
    const val = parseFloat(s);
    if (Number.isNaN(val) || val < 0) return NaN;
    return val;
}

function formatSeconds(sec) {
    if (sec === null || sec === undefined || Number.isNaN(sec)) return '--';
    if (sec >= 60) {
        const m = Math.floor(sec / 60);
        const r = (sec - m * 60).toFixed(2).padStart(5, '0');
        return `${m}:${r}`;
    }
    return Number(sec).toFixed(2) + 's';
}

function computeMemberStats(solvers) {
    const secs = (solvers || []).map(parseSolverToSeconds).filter(v => v !== null && !Number.isNaN(v));
    if (secs.length === 0) return { avg: null, best: null, validCount: 0 };
    const best = Math.min(...secs);
    const sum = secs.reduce((a, b) => a + b, 0);
    const avg = sum / secs.length;
    return { avg, best, validCount: secs.length };
}

function syncMemberBestSolver(memberId, bestSec) {
    if (bestSec === null || bestSec === undefined || Number.isNaN(Number(bestSec))) return;
    const mem = state.members.find(m => m.id === memberId);
    if (!mem) return;
    const currentBest = (mem.bestSolver === null || mem.bestSolver === undefined || Number.isNaN(Number(mem.bestSolver)))
        ? Infinity
        : Number(mem.bestSolver);
    if (Number(bestSec) < currentBest) {
        mem.bestSolver = Number(bestSec);
    }
}

function ensureRoundsStructure(t) {
    const roundsCount = Math.max(1, parseInt(t.roundsCount, 10) || (Array.isArray(t.rounds) && t.rounds.length) || 3);
    const solversCount = Math.max(1, parseInt(t.solversCount, 10) || 5);
    if (!Array.isArray(t.rounds) || t.rounds.length === 0) {
        t.rounds = Array.from({ length: roundsCount }, (_, idx) => ({
            name: `Round ${idx + 1}`,
            solversCount,
            published: false,
            rewardsGranted: false,
            rewardedMemberIds: [],
            entries: {}
        }));
    }
    t.rounds.forEach((r, idx) => {
        r.name = r.name || `Round ${idx + 1}`;
        r.solversCount = Math.max(1, parseInt(r.solversCount || solversCount, 10) || 5);
        r.entries = r.entries && typeof r.entries === 'object' ? r.entries : {};
        r.rewardedMemberIds = Array.isArray(r.rewardedMemberIds) ? r.rewardedMemberIds : [];
        if (r.published && !r.rewardsGranted && r.rewardedMemberIds.length === 0 && Object.keys(r.entries).length > 0) {
            r.rewardsGranted = true;
            r.rewardedMemberIds = Object.keys(r.entries);
        }
    });
}

function getPrizePointsForRank(rankIdx) {
    const p = state.prizes || { top1: 30, top2: 20, top3: 15, top4: 5 };
    if (rankIdx === 0) return Number(p.top1 ?? 30);
    if (rankIdx === 1) return Number(p.top2 ?? 20);
    if (rankIdx === 2) return Number(p.top3 ?? 15);
    if (rankIdx === 3) return Number(p.top4 ?? 5);
    return 0;
}

function openResultModal(matchId, editMode = false) {
    const t = state.tournaments.find(x => x.id === matchId);
    if (!t) return;

    if (editMode && t.status !== 'completed') {
        showToast('Trận đấu đang sắp diễn ra, chưa thể chỉnh sửa kết quả!', true);
        return;
    }

    ensureRoundsStructure(t);

    activeResultMatchId = matchId;
    activeRoundIndex = 0;
    activeResultEditMode = editMode && canEditTournamentResults(t);
    expandedSolverMemberId = null;
    draftExtraMemberIds = [];
    removedEditorMemberIds = [];

    document.getElementById('rm-title').textContent = t.name;
    document.getElementById('rm-subtitle').textContent = `${t.date} → ${t.endDate || t.date} • ${t.events || '3x3'} • ${t.rounds.length} round`;

    renderResultModalContent();
    const modalEl = getReadyModal('matchResultModal');
    if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function switchResultRound(idx) {
    activeRoundIndex = idx;
    expandedSolverMemberId = null;
    draftExtraMemberIds = [];
    removedEditorMemberIds = [];
    renderResultModalContent();
}

function toggleExpandSolver(memberId) {
    expandedSolverMemberId = expandedSolverMemberId === memberId ? null : memberId;
    renderResultModalContent();
}

function addRoundToCurrentMatch() {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t)) return;
    ensureRoundsStructure(t);
    const nextIdx = t.rounds.length + 1;
    t.rounds.push({
        name: `Round ${nextIdx}`,
        solversCount: Math.max(1, parseInt(t.solversCount, 10) || 5),
        published: false,
        rewardsGranted: false,
        rewardedMemberIds: [],
        entries: {}
    });
    t.roundsCount = t.rounds.length;
    activeRoundIndex = t.rounds.length - 1;
    saveToFirebase();
    renderMatches();
    renderResultModalContent();
    showToast(`Đã thêm ${t.rounds[activeRoundIndex].name}`);
}

function deleteCurrentRound() {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t)) return;
    ensureRoundsStructure(t);
    if (t.rounds.length <= 1) {
        showToast('Phải giữ lại ít nhất 1 Round!', true);
        return;
    }
    const removed = t.rounds[activeRoundIndex];
    t.rounds.splice(activeRoundIndex, 1);
    t.rounds.forEach((r, idx) => { r.name = `Round ${idx + 1}`; });
    t.roundsCount = t.rounds.length;
    activeRoundIndex = Math.max(0, Math.min(activeRoundIndex, t.rounds.length - 1));
    saveToFirebase();
    renderMatches();
    renderResultModalContent();
    showToast(`Đã xóa ${removed ? removed.name : 'Round'}`);
}

function openAddMemberPickerModal() {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t)) return;
    const searchInp = document.getElementById('amp-search-inp');
    if (searchInp) searchInp.value = '';
    renderAddMemberPickerList();
    const modalEl = getReadyModal('addMemberPickerModal');
    if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function renderAddMemberPickerList() {
    const listEl = document.getElementById('amp-member-list');
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!listEl || !t) return;

    const q = (document.getElementById('amp-search-inp')?.value || '').trim().toLowerCase();
    const currentIds = getEditorMemberIds(t);

    const candidates = (state.members || []).filter(m => {
        if (currentIds.includes(m.id)) return false;
        if (!q) return true;
        return (m.name || '').toLowerCase().includes(q) || (m.username || '').toLowerCase().includes(q);
    });

    if (candidates.length === 0) {
        listEl.innerHTML = `<div class="p-3 rounded-3 bg-light text-center small text-secondary">Không còn thành viên nào phù hợp để thêm.</div>`;
        return;
    }

    listEl.innerHTML = candidates.map(m => `
        <button type="button" class="btn btn-light border rounded-4 p-2 px-3 d-flex align-items-center justify-content-between gap-2 text-start" onclick="confirmAddMemberToEditor('${m.id}')">
            <div class="d-flex align-items-center gap-2 overflow-hidden">
                ${renderMemberAvatarWithFrame(m, 34)}
                <div class="overflow-hidden">
                    <div class="fw-semibold small text-truncate">${m.name}</div>
                    <div class="text-secondary text-truncate" style="font-size:0.72rem;">@${m.username}</div>
                </div>
            </div>
            <span class="badge bg-success rounded-pill px-3">Thêm</span>
        </button>
    `).join('');
}

function confirmAddMemberToEditor(mid) {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t) || !mid) return;

    removedEditorMemberIds = removedEditorMemberIds.filter(id => id !== mid);
    t.participants = Array.isArray(t.participants) ? t.participants : [];
    if (!t.participants.includes(mid)) t.participants.push(mid);
    if (!draftExtraMemberIds.includes(mid)) draftExtraMemberIds.push(mid);

    const pickerEl = document.getElementById('addMemberPickerModal');
    if (pickerEl) bootstrap.Modal.getInstance(pickerEl)?.hide();

    saveToFirebase();
    renderMatches();
    renderResultModalContent();
    focusMemberEntryEditor(mid);
    showToast('Đã thêm thành viên vào Round này');
}

function removeMemberFromMatchEditor(mid) {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t) || !mid) return;
    ensureRoundsStructure(t);

    t.participants = (Array.isArray(t.participants) ? t.participants : []).filter(id => id !== mid);
    draftExtraMemberIds = draftExtraMemberIds.filter(id => id !== mid);
    if (!removedEditorMemberIds.includes(mid)) removedEditorMemberIds.push(mid);

    const round = t.rounds[activeRoundIndex];
    if (round && round.entries && round.entries[mid]) {
        delete round.entries[mid];
    }

    saveToFirebase();
    renderMatches();
    renderResultModalContent();
    showToast('Đã xóa thành viên khỏi danh sách sửa kết quả');
}

function getEditorMemberIds(t) {
    const round = (t.rounds || [])[activeRoundIndex];
    const entryIds = round && round.entries ? Object.keys(round.entries) : [];
    const base = Array.from(new Set([...getEffectiveParticipants(t), ...draftExtraMemberIds, ...entryIds]));
    return base.filter(id => !removedEditorMemberIds.includes(id));
}

function clearMemberRoundEntry(memberId) {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t)) return;
    ensureRoundsStructure(t);
    const round = t.rounds[activeRoundIndex];
    if (round && round.entries && round.entries[memberId]) {
        delete round.entries[memberId];
        saveToFirebase();
        renderResultModalContent();
        showToast('Đã xóa kết quả của thành viên trong Round này');
    }
}

function focusMemberEntryEditor(memberId) {
    const box = document.querySelector(`.solver-member-box[data-mid="${memberId}"]`);
    if (!box) return;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box.classList.add('border-primary');
    setTimeout(() => box.classList.remove('border-primary'), 1400);
    const input = box.querySelector('.direct-avg-row:not(.d-none) .direct-avg-inp, .solvers-inputs-row:not(.d-none) .solver-inp');
    if (input) input.focus();
}

function getEffectiveParticipants(t) {
    const base = Array.isArray(t.participants) ? [...t.participants] : [];
    const set = new Set(base);
    (t.rounds || []).forEach(r => {
        const entries = r && r.entries ? r.entries : {};
        Object.entries(entries).forEach(([mid, entry]) => {
            if (entry && entry.avg !== null && entry.avg !== undefined && !Number.isNaN(Number(entry.avg))) {
                set.add(mid);
            }
        });
    });
    return Array.from(set);
}

function saveCurrentRound(publish = false) {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canEditTournamentResults(t)) {
        showToast('Trận đấu đang sắp diễn ra, không thể lưu kết quả!', true);
        return;
    }
    ensureRoundsStructure(t);
    const round = t.rounds[activeRoundIndex];
    round.entries = round.entries || {};
    round.rewardedMemberIds = Array.isArray(round.rewardedMemberIds) ? round.rewardedMemberIds : [];
    t.participants = Array.isArray(t.participants) ? t.participants : [];

    let hasInvalidSec = false;
    document.querySelectorAll('.solver-member-box').forEach(box => {
        const mid = box.dataset.mid;
        const mname = box.dataset.mname;
        const mode = (box.querySelector('.entry-mode-select') || {}).value || 'solvers';

        if (mode === 'direct') {
            const directInp = box.querySelector('.direct-avg-inp');
            const rawDirect = directInp ? directInp.value.trim() : '';
            const parsedAvg = rawDirect ? parseSolverToSeconds(rawDirect) : null;
            if (rawDirect && Number.isNaN(parsedAvg)) {
                hasInvalidSec = true;
            }
            const cleanAvg = (parsedAvg === null || Number.isNaN(parsedAvg)) ? null : parsedAvg;
            if (cleanAvg === null) {
                delete round.entries[mid];
            } else {
                round.entries[mid] = {
                    memberId: mid,
                    name: mname,
                    mode: 'direct',
                    solvers: [],
                    avg: cleanAvg,
                    best: null
                };
                if (!t.participants.includes(mid)) t.participants.push(mid);
            }
            return;
        }

        const solvers = [];
        box.querySelectorAll('.solver-inp').forEach(inp => {
            const raw = inp.value.trim();
            if (raw && Number.isNaN(parseSolverToSeconds(raw))) {
                hasInvalidSec = true;
            }
            solvers.push(raw);
        });
        const stats = computeMemberStats(solvers);
        if (stats.avg === null) {
            delete round.entries[mid];
        } else {
            round.entries[mid] = {
                memberId: mid,
                name: mname,
                mode: 'solvers',
                solvers,
                avg: stats.avg,
                best: stats.best
            };
            if (!t.participants.includes(mid)) t.participants.push(mid);
            if (stats.best !== null) {
                syncMemberBestSolver(mid, stats.best);
            }
        }
    });

    if (hasInvalidSec) {
        showToast('Phát hiện số giây không hợp lệ (quá 59s phải ghi dạng 1:26)!', true);
        return;
    }

    if (publish) {
        round.published = true;
        t.status = 'completed';

        const ranked = Object.values(round.entries)
            .filter(e => e.avg !== null)
            .sort((a, b) => a.avg - b.avg);

        let newlyRewardedCount = 0;
        ranked.forEach((entry, idx) => {
            const mem = state.members.find(m => m.id === entry.memberId);
            if (!mem) return;
            if (entry.best !== null) {
                syncMemberBestSolver(mem.id, entry.best);
            }
            if (!round.rewardedMemberIds.includes(entry.memberId)) {
                const pts = getPrizePointsForRank(idx);
                mem.points = (mem.points || 0) + pts;
                if (idx < 3) mem.wins = (mem.wins || 0) + 1;
                else mem.losses = (mem.losses || 0) + 1;
                round.rewardedMemberIds.push(entry.memberId);
                newlyRewardedCount += 1;
            }
        });
        round.rewardsGranted = true;

        state.notifications.unshift({
            id: 'n-' + Date.now(),
            text: `Kết quả ${round.name} giải "${t.name}" đã được công bố!`,
            time: 'Vừa xong',
            read: false
        });

        saveToFirebase();
        renderHome();
        renderMatches();
        renderResultModalContent();
        showToast(newlyRewardedCount > 0
            ? `Đã công bố ${round.name} & cộng thưởng cho ${newlyRewardedCount} người!`
            : `Đã cập nhật ${round.name} (Round đã khóa thưởng, không cộng lặp)`
        );
        return;
    }

    saveToFirebase();
    renderHome();
    renderMatches();
    renderResultModalContent();
    showToast(`Đã lưu tạm ${round.name}`);
}

function toggleEntryModeBox(selectEl) {
    const box = selectEl.closest('.solver-member-box');
    if (!box) return;
    const isDirect = selectEl.value === 'direct';
    box.querySelector('.solvers-inputs-row')?.classList.toggle('d-none', isDirect);
    box.querySelector('.direct-avg-row')?.classList.toggle('d-none', !isDirect);
}

function renderResultModalContent() {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t) return;
    ensureRoundsStructure(t);

    const tabsEl = document.getElementById('rm-round-tabs');
    tabsEl.innerHTML = t.rounds.map((r, idx) => `
        <button type="button" class="mtc-subtab-btn ${idx === activeRoundIndex ? 'active' : ''}" onclick="switchResultRound(${idx})">
            ${r.name} ${r.published ? '✓' : ''}
        </button>
    `).join('');

    const round = t.rounds[activeRoundIndex];
    const solversCount = Math.max(1, parseInt(round.solversCount || t.solversCount, 10) || 5);
    const participantIds = getEditorMemberIds(t);
    const entries = Object.values(round.entries || {})
        .filter(e => e.avg !== null)
        .sort((a, b) => a.avg - b.avg);
    const rankEl = document.getElementById('rm-ranking-list');

    if (!round.published && !activeResultEditMode) {
        rankEl.innerHTML = `<div class="p-3 rounded-4 bg-light text-center small text-secondary">Đang sắp xếp kết quả ${round.name}...</div>`;
    } else if (entries.length === 0) {
        rankEl.innerHTML = `<div class="p-3 rounded-4 bg-light text-center small text-secondary">Chưa có dữ liệu solver cho ${round.name}.</div>`;
    } else {
        rankEl.innerHTML = entries.map((e, idx) => {
            const rankClass = idx === 0 ? 'rank-card-1' : idx === 1 ? 'rank-card-2' : idx === 2 ? 'rank-card-3' : 'rank-card-other';
            const medal = idx === 0 ? '💎 #1' : idx === 1 ? '🥇 #2' : idx === 2 ? '🥈 #3' : `🥉 #${idx + 1}`;
            const pts = getPrizePointsForRank(idx);
            const isExpanded = expandedSolverMemberId === e.memberId;
            const isDirectEntry = e.mode === 'direct';
            const mem = state.members.find(m => m.id === e.memberId) || { id: e.memberId, name: e.name };
            const avatarHtml = renderMemberAvatarWithFrame(mem, 38);
            const isLockedReward = Array.isArray(round.rewardedMemberIds) && round.rewardedMemberIds.includes(e.memberId);

            const editActions = (activeResultEditMode && canEditTournamentResults(t)) ? `
                <div class="d-flex gap-1 ms-2" onclick="event.stopPropagation()">
                    <button type="button" class="btn btn-sm btn-light rounded-circle" title="Sửa kết quả" onclick="focusMemberEntryEditor('${e.memberId}')">
                        <span class="material-symbols-rounded fs-6">edit</span>
                    </button>
                    <button type="button" class="btn btn-sm btn-light text-danger rounded-circle" title="Xóa kết quả" onclick="clearMemberRoundEntry('${e.memberId}')">
                        <span class="material-symbols-rounded fs-6">delete</span>
                    </button>
                </div>
            ` : '';
            return `
                <div class="rounded-4 p-2 px-3 ${rankClass}" style="cursor:pointer;" onclick="toggleExpandSolver('${e.memberId}')">
                    <div class="d-flex justify-content-between align-items-center gap-2">
                        <div class="d-flex align-items-center gap-2 overflow-hidden">
                            ${avatarHtml}
                            <div class="overflow-hidden">
                                <div class="fw-bold small text-truncate">${medal} • ${e.name}</div>
                                <div style="font-size:0.72rem;" class="text-secondary text-truncate">${isDirectEntry ? 'Kết quả tính sẵn' : `Solver thấp nhất (Best): <strong>${formatSeconds(e.best)}</strong>`}</div>
                            </div>
                        </div>
                        <div class="d-flex align-items-center flex-shrink-0">
                            <div class="text-end">
                                <div class="fw-bold text-primary">${formatSeconds(e.avg)}</div>
                                <div style="font-size:0.7rem;" class="text-success fw-semibold">+${pts} MTC${isLockedReward ? ' • Đã khóa' : ''}</div>
                            </div>
                            ${editActions}
                        </div>
                    </div>
                    ${isExpanded ? `
                        <div class="mt-2 pt-2 border-top border-dark-subtle small">
                            ${isDirectEntry
                                ? `<div class="text-secondary mb-2">Người này nhập kết quả tính luôn nên không có chi tiết từng lượt solver.</div>`
                                : `<div class="fw-semibold mb-1">Chi tiết các lượt Solver (${solversCount} lượt):</div>
                                   <div class="d-flex flex-wrap gap-1 mb-2">
                                       ${Array.from({ length: solversCount }, (_, i) => `<span class="badge bg-white text-dark border">L${i + 1}: ${(e.solvers && e.solvers[i]) || '--'}</span>`).join('')}
                                   </div>`
                            }
                            <button type="button" class="btn btn-sm btn-outline-danger rounded-pill py-0 px-2" onclick="event.stopPropagation(); openReportDialog('${t.name} - ${round.name} (${e.name})')">Báo cáo sai sót</button>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    }

    const editorPanel = document.getElementById('rm-editor-panel');
    const editorMembers = document.getElementById('rm-editor-members');
    if (activeResultEditMode && canEditTournamentResults(t)) {
        editorPanel.classList.remove('d-none');
        const delRoundBtn = document.getElementById('rm-delete-round-btn');
        if (delRoundBtn) delRoundBtn.classList.toggle('d-none', t.rounds.length <= 1);

        const lockNote = document.getElementById('rm-round-lock-note');
        if (lockNote) {
            const hasRewarded = Array.isArray(round.rewardedMemberIds) && round.rewardedMemberIds.length > 0;
            lockNote.classList.toggle('d-none', !hasRewarded);
            if (hasRewarded) {
                lockNote.textContent = `${round.name} đã trao thưởng thắng/thua & điểm (đã khóa thưởng). Bạn vẫn có thể cập nhật kết quả và bấm Hiện kết quả Round, nhưng sẽ không cộng lặp (chỉ cộng thưởng cho thành viên mới chưa từng nhận ở Round này).`;
            }
        }

        const list = state.members.filter(m => participantIds.includes(m.id));
        const finalList = list;

        editorMembers.innerHTML = finalList.length === 0
            ? `<div class="p-3 rounded-3 bg-light text-center small text-secondary">Chưa có thành viên nào. Bấm <strong>+ Thêm thành viên</strong> để chọn.</div>`
            : finalList.map(m => {
                const ex = (round.entries && round.entries[m.id]) || { mode: 'solvers', solvers: [], avg: null };
                const sv = ex.solvers || [];
                const isDirect = ex.mode === 'direct';
                const avgVal = (ex.avg !== null && ex.avg !== undefined && !Number.isNaN(Number(ex.avg))) ? formatSeconds(ex.avg).replace(/s$/, '') : '';
                const hasEntry = !!(round.entries && round.entries[m.id]);
                return `
                    <div class="solver-member-box p-2 rounded-3 border bg-light" data-mid="${m.id}" data-mname="${m.name}">
                        <div class="d-flex justify-content-between align-items-center small mb-1 gap-2">
                            <span class="fw-semibold text-truncate">${m.name} (@${m.username})</span>
                            <div class="d-flex align-items-center gap-1 flex-shrink-0">
                                <select class="form-select form-select-sm entry-mode-select" style="width:auto;" onchange="toggleEntryModeBox(this)">
                                    <option value="solvers" ${!isDirect ? 'selected' : ''}>Từng lượt</option>
                                    <option value="direct" ${isDirect ? 'selected' : ''}>Tính luôn</option>
                                </select>
                                ${hasEntry ? `<button type="button" class="btn btn-sm btn-outline-warning py-0 px-2" title="Xóa kết quả" onclick="clearMemberRoundEntry('${m.id}')">Xóa KQ</button>` : ''}
                                <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" title="Xóa thành viên" onclick="removeMemberFromMatchEditor('${m.id}')">Xóa TV</button>
                            </div>
                        </div>
                        <div class="row g-1 solvers-inputs-row ${isDirect ? 'd-none' : ''}">
                            ${Array.from({ length: solversCount }, (_, i) => `
                                <div class="col">
                                    <input type="text" class="form-control form-control-sm solver-inp text-center" placeholder="L${i + 1}" value="${sv[i] || ''}">
                                </div>
                            `).join('')}
                        </div>
                        <div class="direct-avg-row ${isDirect ? '' : 'd-none'}">
                            <input type="text" class="form-control form-control-sm direct-avg-inp" placeholder="Nhập kết quả tính luôn (VD: 12.45 hoặc 1:26.50)" value="${avgVal}">
                        </div>
                    </div>
                `;
            }).join('');
    } else {
        editorPanel.classList.add('d-none');
    }
}

function isMatchEndedByDate(t) {
    if (!t) return false;
    if (t.status === 'completed') return true;
    const end = t.endDate || t.date;
    if (!end) return false;
    const today = new Date().toISOString().slice(0, 10);
    return today >= end;
}

function openEditMatchModal(id) {
    const t = state.tournaments.find(x => x.id === id);
    if (!t || !canManageTournament(t)) return;
    const modalEl = getReadyModal('editMatchModal');
    if (!modalEl) return;

    ensureRoundsStructure(t);
    document.getElementById('em-id').value = t.id;
    document.getElementById('em-name').value = t.name || '';
    document.getElementById('em-date').value = t.date || '';
    document.getElementById('em-end-date').value = t.endDate || t.date || '';
    document.getElementById('em-events').value = (t.events === '2x2' ? '2x2' : '3x3');
    document.getElementById('em-rounds-count').value = t.rounds.length;
    document.getElementById('em-solvers-count').value = Math.max(1, parseInt(t.solversCount, 10) || 5);

    const statusEl = document.getElementById('em-status');
    const pastEnd = isMatchDatePastToday(t);
    const upcomingOpt = statusEl ? statusEl.querySelector('option[value="upcoming"]') : null;
    if (upcomingOpt) upcomingOpt.disabled = pastEnd;
    statusEl.value = pastEnd ? 'completed' : (t.status || 'upcoming');

    const syncEditStatus = () => {
        const dStart = document.getElementById('em-date').value;
        const dEnd = document.getElementById('em-end-date').value || dStart;
        const today = new Date().toISOString().slice(0, 10);
        const isPast = !!(dEnd && today > dEnd);
        if (upcomingOpt) upcomingOpt.disabled = isPast;
        if (isPast) statusEl.value = 'completed';
    };
    document.getElementById('em-date').onchange = syncEditStatus;
    document.getElementById('em-end-date').onchange = syncEditStatus;

    const form = document.getElementById('edit-match-form');
    if (form && !form.dataset.bound) {
        form.dataset.bound = '1';
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const tid = document.getElementById('em-id').value;
            const target = state.tournaments.find(x => x.id === tid);
            if (!target || !canManageTournament(target)) return;

            const newDate = document.getElementById('em-date').value;
            const newEndDate = document.getElementById('em-end-date').value || newDate;
            if (newEndDate < newDate) {
                showToast('Ngày kết thúc không được nhỏ hơn ngày bắt đầu!', true);
                return;
            }

            const newRoundsCount = Math.max(1, Math.min(10, parseInt(document.getElementById('em-rounds-count').value, 10) || 3));
            const newSolversCount = Math.max(1, Math.min(12, parseInt(document.getElementById('em-solvers-count').value, 10) || 5));
            const today = new Date().toISOString().slice(0, 10);
            const isPast = !!(newEndDate && today > newEndDate);

            target.name = document.getElementById('em-name').value.trim();
            target.date = newDate;
            target.endDate = newEndDate;
            target.events = document.getElementById('em-events').value || '3x3';
            target.roundsCount = newRoundsCount;
            target.solversCount = newSolversCount;
            target.status = isPast ? 'completed' : document.getElementById('em-status').value;

            ensureRoundsStructure(target);
            if (target.rounds.length < newRoundsCount) {
                for (let i = target.rounds.length; i < newRoundsCount; i++) {
                    target.rounds.push({ name: `Round ${i + 1}`, solversCount: newSolversCount, published: false, rewardsGranted: false, rewardedMemberIds: [], entries: {} });
                }
            } else if (target.rounds.length > newRoundsCount) {
                target.rounds = target.rounds.slice(0, newRoundsCount);
            }
            target.rounds.forEach(r => { r.solversCount = newSolversCount; });

            saveToFirebase();
            renderMatches();
            showToast('Đã cập nhật trận đấu!');
            bootstrap.Modal.getInstance(modalEl)?.hide();
        });
    }

    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function toggleReferee(id) {
    const u = state.currentUser;
    const t = state.tournaments.find(x => x.id === id);
    if (!u || !t) return;
    if (!(t.participants || []).includes(u.id)) {
        showToast('Hãy tham gia giải đấu trước!', true);
        return;
    }
    t.referees = Array.isArray(t.referees) ? t.referees : [];
    const idx = t.referees.indexOf(u.id);
    if (idx === -1) {
        t.referees.push(u.id);
        showToast('Đã đăng ký làm trọng tài');
    } else {
        t.referees.splice(idx, 1);
        showToast('Đã hủy vai trò trọng tài');
    }
    saveToFirebase();
    renderMatches();
}

function toggleVoteLocation(tournamentId, locId) {
    const u = state.currentUser;
    const t = state.tournaments.find(x => x.id === tournamentId);
    if (!u || !t) return;
    if (!(t.participants || []).includes(u.id)) {
        showToast('Hãy tham gia giải đấu để bình chọn!', true);
        return;
    }
    (t.locations || []).forEach(loc => {
        loc.votes = Array.isArray(loc.votes) ? loc.votes : [];
        const i = loc.votes.indexOf(u.id);
        if (i !== -1) loc.votes.splice(i, 1);
        if (loc.id === locId && i === -1) loc.votes.push(u.id);
    });
    saveToFirebase();
    renderMatches();
}

function deleteTournament(id) {
    const t = state.tournaments.find(x => x.id === id);
    if (!t || !canManageTournament(t)) return;
    state.tournaments = state.tournaments.filter(x => x.id !== id);
    saveToFirebase();
    renderMatches();
    showToast('Đã xóa giải đấu');
}

function renderMemberAvatarWithFrame(m, sizePx = 36) {
    const init = (m.name || 'M').charAt(0).toUpperCase();
    const rawAvatar = m.avatarUrl
        ? `<img src="${m.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${init}'">`
        : init;
    const eq = m.equippedSkins || {};
    const frameItem = eq.khung ? (state.shopItems || []).find(s => s.id === eq.khung) : null;
    if (frameItem && typeof renderAvatarFrameHtml === 'function') {
        return `<span class="d-inline-flex align-items-center justify-content-center flex-shrink-0" style="width:${sizePx}px;height:${sizePx}px;border-radius:50%;overflow:visible;">${renderAvatarFrameHtml(rawAvatar, frameItem.config, sizePx)}</span>`;
    }
    return `<div class="member-avatar-sm overflow-hidden" style="width:${sizePx}px;height:${sizePx}px;font-size:${Math.max(11, Math.round(sizePx * 0.36))}px;">${rawAvatar}</div>`;
}

function openMatchMembersModal(id) {
    const t = state.tournaments.find(x => x.id === id);
    if (!t) return;
    const modalEl = getReadyModal('matchMembersModal');
    if (!modalEl) return;

    const pIds = getEffectiveParticipants(t);
    const rIds = Array.isArray(t.referees) ? t.referees : [];

    const referees = rIds.map(uid => state.members.find(m => m.id === uid)).filter(Boolean);
    const participants = pIds.map(uid => state.members.find(m => m.id === uid)).filter(Boolean);

    document.getElementById('mm-title').textContent = t.name;
    document.getElementById('mm-subtitle').textContent = `${t.date} → ${t.endDate || t.date} • ${t.events || '3x3'}`;
    document.getElementById('mm-ref-count').textContent = referees.length;
    document.getElementById('mm-part-count').textContent = participants.length;

    const renderPerson = (m, badgeHtml) => `
        <div class="d-flex align-items-center justify-content-between gap-2 p-2 px-3 rounded-4 border bg-light">
            <div class="d-flex align-items-center gap-2 overflow-hidden">
                ${renderMemberAvatarWithFrame(m, 38)}
                <div class="overflow-hidden">
                    <div class="fw-semibold small text-truncate">${m.name}</div>
                    <div class="text-secondary text-truncate" style="font-size:0.72rem;">@${m.username} • Solver: ${formatSeconds(m.bestSolver)}</div>
                </div>
            </div>
            ${badgeHtml}
        </div>
    `;

    document.getElementById('mm-referees-list').innerHTML = referees.length === 0
        ? `<div class="p-2 px-3 rounded-3 bg-light text-secondary small">Chưa có trọng tài nào.</div>`
        : referees.map(m => renderPerson(m, `<span class="badge bg-warning text-dark rounded-pill">Trọng tài</span>`)).join('');

    document.getElementById('mm-participants-list').innerHTML = participants.length === 0
        ? `<div class="p-2 px-3 rounded-3 bg-light text-secondary small">Chưa có thành viên nào tham gia.</div>`
        : participants.map(m => {
            const isRef = rIds.includes(m.id);
            const badge = isRef
                ? `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill">Tham gia • Trọng tài</span>`
                : `<span class="badge bg-primary-subtle text-primary rounded-pill">Tham gia</span>`;
            return renderPerson(m, badge);
        }).join('');

    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function renderMatches() {
    const upEl = document.getElementById('upcoming-matches-list');
    const pastEl = document.getElementById('past-matches-list');
    if (!upEl || !pastEl) return;

    const u = state.currentUser;
    const upcoming = state.tournaments.filter(t => t.status !== 'completed');
    const past = state.tournaments.filter(t => t.status === 'completed');

    upEl.innerHTML = upcoming.length === 0
        ? `<div class="mtc-card-flat p-4 text-center text-secondary small">Chưa có giải đấu sắp diễn ra.</div>`
        : upcoming.map(t => {
            const participants = getEffectiveParticipants(t);
            const referees = t.referees || [];
            const isJoined = u && participants.includes(u.id);
            const isRef = u && referees.includes(u.id);
            const canManage = canManageTournament(t);
            const endedByDate = isMatchEndedByDate(t);
            const roundsCount = t.roundsCount || (Array.isArray(t.rounds) && t.rounds.length) || 3;
            const solversCount = t.solversCount || 5;
            const totalVotes = (t.locations || []).reduce((s, l) => s + (l.votes || []).length, 0);

            let joinBtn = `<button class="btn btn-mtc-primary btn-sm px-3" onclick="toggleJoinTournament('${t.id}')">Tham gia</button>`;
            if (justJoinedMap[t.id]) {
                joinBtn = `<button class="btn btn-success btn-sm rounded-pill px-3">Đã tham gia</button>`;
            } else if (isJoined) {
                joinBtn = `<button class="btn btn-outline-danger btn-sm rounded-pill px-3" onclick="toggleJoinTournament('${t.id}')">Hủy tham gia</button>`;
            }

            const locHtml = (t.locations || []).map(l => {
                const votes = l.votes || [];
                const voted = u && votes.includes(u.id);
                const pct = totalVotes ? Math.round((votes.length / totalVotes) * 100) : 0;

                const voterMembers = votes.map(vid => state.members.find(m => m.id === vid)).filter(Boolean);
                const maxShow = 6;
                const shownVoters = voterMembers.slice(0, maxShow);
                const extraCount = voterMembers.length - shownVoters.length;
                const avatarsHtml = voterMembers.length > 0
                    ? `<div class="vote-avatar-stack">
                        ${shownVoters.map(m => `<span title="${m.name}">${renderMemberAvatarWithFrame(m, 28)}</span>`).join('')}
                        ${extraCount > 0 ? `<span class="vote-avatar-item vote-avatar-more" title="+${extraCount} người khác">+${extraCount}</span>` : ''}
                    </div>`
                    : '';

                return `
                    <button type="button" onclick="toggleVoteLocation('${t.id}', '${l.id}')" class="w-100 text-start p-2 rounded-3 border ${voted ? 'border-primary bg-primary-subtle' : 'bg-white'}">
                        <div class="d-flex justify-content-between small fw-medium">
                            <span>${l.name}</span><span>${votes.length} phiếu (${pct}%)</span>
                        </div>
                        <div class="progress mt-1" style="height:5px;">
                            <div class="progress-bar" style="width:${pct}%"></div>
                        </div>
                        ${avatarsHtml}
                    </button>
                `;
            }).join('');

            return `
                <div class="mtc-card p-3">
                    <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <div>
                            <div class="fw-bold">${t.name}</div>
                            <div class="small text-secondary">${t.date} → ${t.endDate || t.date} • ${t.events || '3x3'} • ${roundsCount} round • ${solversCount} solver/round</div>
                            <div class="small text-secondary">${participants.length} tham gia • ${referees.length} trọng tài</div>
                            ${endedByDate ? `<div class="small fw-semibold text-warning mt-1">Đang sắp xếp kết quả trận...</div>` : ''}
                        </div>
                        <div class="d-flex gap-1 align-items-center flex-wrap justify-content-end">
                            ${canManage ? `<button class="btn btn-sm btn-light rounded-circle" title="Chỉnh sửa" onclick="openEditMatchModal('${t.id}')"><span class="material-symbols-rounded fs-6">edit</span></button>` : ''}
                            ${canManage ? `<button class="btn btn-sm btn-light text-danger rounded-circle" title="Xóa" onclick="deleteTournament('${t.id}')"><span class="material-symbols-rounded fs-6">delete</span></button>` : ''}
                            ${joinBtn}
                        </div>
                    </div>
                    <div class="d-flex flex-wrap gap-2 py-2 border-top small align-items-center">
                        <button type="button" class="btn btn-sm btn-light rounded-pill px-3" onclick="openMatchMembersModal('${t.id}')">Thành viên (${participants.length})</button>
                        ${isJoined ? `<button type="button" class="btn btn-sm rounded-pill ms-auto ${isRef ? 'btn-warning' : 'btn-light'}" onclick="toggleReferee('${t.id}')">${isRef ? 'Hủy trọng tài' : 'Làm trọng tài'}</button>` : ''}
                    </div>
                    <div class="vstack gap-2 pt-2 border-top">${locHtml}</div>
                </div>
            `;
        }).join('');

    pastEl.innerHTML = past.length === 0
        ? `<div class="mtc-card-flat p-4 text-center text-secondary small">Chưa có giải đấu đã kết thúc.</div>`
        : past.map(t => {
            const canManage = canManageTournament(t);
            const hasPublishedRound = Array.isArray(t.rounds) && t.rounds.some(r => r.published);
            const participantsCount = getEffectiveParticipants(t).length;
            const roundsCount = t.roundsCount || (Array.isArray(t.rounds) && t.rounds.length) || 3;
            const solversCount = t.solversCount || 5;
            return `
                <div class="mtc-card-flat p-3">
                    <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
                        <div>
                            <div class="fw-semibold small">${t.name}</div>
                            <div class="small text-secondary">${t.date} → ${t.endDate || t.date} • ${t.events || '3x3'} • ${roundsCount} round • ${solversCount} solver/round</div>
                            ${!hasPublishedRound ? `<div class="small text-warning fw-semibold mt-1">Đang sắp xếp kết quả trận...</div>` : ''}
                        </div>
                        <div class="d-flex gap-1 align-items-center flex-wrap">
                            <button type="button" class="btn btn-sm btn-light rounded-pill px-3" onclick="openMatchMembersModal('${t.id}')">Thành viên (${participantsCount})</button>
                            <button type="button" class="btn btn-sm btn-outline-primary rounded-pill px-3" onclick="openResultModal('${t.id}', false)">Xem kết quả trận đấu</button>
                            ${canManage ? `<button type="button" class="btn btn-sm btn-primary rounded-pill px-2" onclick="openResultModal('${t.id}', true)">Sửa KQ</button>` : ''}
                            ${canManage ? `<button class="btn btn-sm btn-light rounded-circle" onclick="openEditMatchModal('${t.id}')"><span class="material-symbols-rounded fs-6">edit</span></button>` : ''}
                            ${canManage ? `<button class="btn btn-sm btn-light text-danger rounded-circle" onclick="deleteTournament('${t.id}')"><span class="material-symbols-rounded fs-6">delete</span></button>` : ''}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
}