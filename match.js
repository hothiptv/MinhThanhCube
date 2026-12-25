const justJoinedMap = {};
let activeResultMatchId = null;
let activeRoundIndex = 0;
let activeResultEditMode = false;
let expandedSolverMemberId = null;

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
            entries: {}
        }));
    } else {
        t.rounds.forEach(r => {
            if (!r.solversCount) r.solversCount = solversCount;
        });
    }
}

function openResultModal(id, allowEdit = false) {
    const t = state.tournaments.find(x => x.id === id);
    if (!t) return;
    const modalEl = getReadyModal('matchResultModal');
    if (!modalEl) return;

    ensureRoundsStructure(t);
    activeResultMatchId = id;
    activeResultEditMode = allowEdit && canManageTournament(t);
    activeRoundIndex = 0;
    expandedSolverMemberId = null;

    document.getElementById('rm-title').textContent = t.name;
    document.getElementById('rm-subtitle').textContent = `${t.date} → ${t.endDate || t.date} • ${t.events || '3x3'} • ${t.rounds.length} round`;
    renderResultModalContent();
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function switchResultRound(idx) {
    activeRoundIndex = idx;
    expandedSolverMemberId = null;
    renderResultModalContent();
}

function addRoundToCurrentMatch() {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canManageTournament(t)) return;
    ensureRoundsStructure(t);
    const solversCount = Math.max(1, parseInt(t.solversCount, 10) || 5);
    t.rounds.push({ name: `Round ${t.rounds.length + 1}`, solversCount, published: false, entries: {} });
    t.roundsCount = t.rounds.length;
    activeRoundIndex = t.rounds.length - 1;
    saveToFirebase();
    renderResultModalContent();
    showToast('Đã thêm Round mới');
}

function toggleExpandSolver(memberId) {
    expandedSolverMemberId = expandedSolverMemberId === memberId ? null : memberId;
    renderResultModalContent();
}

function saveCurrentRound(publish = false) {
    const t = state.tournaments.find(x => x.id === activeResultMatchId);
    if (!t || !canManageTournament(t)) return;
    ensureRoundsStructure(t);
    const round = t.rounds[activeRoundIndex];
    round.entries = round.entries || {};

    let hasInvalidSec = false;
    document.querySelectorAll('.solver-member-box').forEach(box => {
        const mid = box.dataset.mid;
        const mname = box.dataset.mname;
        const solvers = [];
        box.querySelectorAll('.solver-inp').forEach(inp => {
            const raw = inp.value.trim();
            if (raw && Number.isNaN(parseSolverToSeconds(raw))) {
                hasInvalidSec = true;
            }
            solvers.push(raw);
        });
        const stats = computeMemberStats(solvers);
        round.entries[mid] = { memberId: mid, name: mname, solvers, avg: stats.avg, best: stats.best };
        if (stats.best !== null) {
            syncMemberBestSolver(mid, stats.best);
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

        ranked.forEach((entry, idx) => {
            const mem = state.members.find(m => m.id === entry.memberId);
            if (!mem) return;
            const pts = idx === 0 ? 30 : idx === 1 ? 20 : idx === 2 ? 15 : 5;
            mem.points = (mem.points || 0) + pts;
            if (idx < 3) mem.wins = (mem.wins || 0) + 1;
            else mem.losses = (mem.losses || 0) + 1;
            if (entry.best !== null) {
                syncMemberBestSolver(mem.id, entry.best);
            }
        });

        state.notifications.unshift({
            id: 'n-' + Date.now(),
            text: `Kết quả ${round.name} giải "${t.name}" đã được công bố!`,
            time: 'Vừa xong',
            read: false
        });
    }

    saveToFirebase();
    renderHome();
    renderMatches();
    renderResultModalContent();
    showToast(publish ? `Đã công bố kết quả ${round.name}!` : `Đã lưu tạm ${round.name}`);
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
    const entries = Object.values(round.entries || {}).filter(e => e.avg !== null).sort((a, b) => a.avg - b.avg);
    const rankEl = document.getElementById('rm-ranking-list');

    if (!round.published && !activeResultEditMode) {
        rankEl.innerHTML = `<div class="p-3 rounded-4 bg-light text-center small text-secondary">Đang sắp xếp kết quả ${round.name}...</div>`;
    } else if (entries.length === 0) {
        rankEl.innerHTML = `<div class="p-3 rounded-4 bg-light text-center small text-secondary">Chưa có dữ liệu solver cho ${round.name}.</div>`;
    } else {
        rankEl.innerHTML = entries.map((e, idx) => {
            const rankClass = idx === 0 ? 'rank-card-1' : idx === 1 ? 'rank-card-2' : idx === 2 ? 'rank-card-3' : 'rank-card-other';
            const medal = idx === 0 ? '💎 #1' : idx === 1 ? '🥇 #2' : idx === 2 ? '🥈 #3' : `🥉 #${idx + 1}`;
            const pts = idx === 0 ? 30 : idx === 1 ? 20 : idx === 2 ? 15 : 5;
            const isExpanded = expandedSolverMemberId === e.memberId;
            return `
                <div class="rounded-4 p-2 px-3 ${rankClass}" style="cursor:pointer;" onclick="toggleExpandSolver('${e.memberId}')">
                    <div class="d-flex justify-content-between align-items-center">
                        <div>
                            <div class="fw-bold small">${medal} • ${e.name}</div>
                            <div style="font-size:0.72rem;" class="text-secondary">Solver thấp nhất (Best): <strong>${formatSeconds(e.best)}</strong></div>
                        </div>
                        <div class="text-end">
                            <div class="fw-bold text-primary">${formatSeconds(e.avg)}</div>
                            <div style="font-size:0.7rem;" class="text-success fw-semibold">+${pts} MTC</div>
                        </div>
                    </div>
                    ${isExpanded ? `
                        <div class="mt-2 pt-2 border-top border-dark-subtle small">
                            <div class="fw-semibold mb-1">Chi tiết các lượt Solver (${solversCount} lượt):</div>
                            <div class="d-flex flex-wrap gap-1 mb-2">
                                ${Array.from({ length: solversCount }, (_, i) => `<span class="badge bg-white text-dark border">L${i + 1}: ${(e.solvers && e.solvers[i]) || '--'}</span>`).join('')}
                            </div>
                            <button type="button" class="btn btn-sm btn-outline-danger rounded-pill py-0 px-2" onclick="event.stopPropagation(); openReportDialog('${t.name} - ${round.name} (${e.name})')">Báo cáo sai sót</button>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    }

    const editorPanel = document.getElementById('rm-editor-panel');
    const editorMembers = document.getElementById('rm-editor-members');
    if (activeResultEditMode && canManageTournament(t)) {
        editorPanel.classList.remove('d-none');
        const pIds = t.participants || [];
        const list = state.members.filter(m => pIds.includes(m.id));
        const finalList = list.length ? list : state.members;

        editorMembers.innerHTML = finalList.map(m => {
            const ex = (round.entries && round.entries[m.id]) || { solvers: [] };
            const sv = ex.solvers || [];
            return `
                <div class="solver-member-box p-2 rounded-3 border bg-light" data-mid="${m.id}" data-mname="${m.name}">
                    <div class="d-flex justify-content-between align-items-center small mb-1">
                        <span class="fw-semibold">${m.name} (@${m.username})</span>
                        <span class="text-info fw-semibold">Solver KL: ${formatSeconds(m.bestSolver)}</span>
                    </div>
                    <div class="row g-1">
                        ${Array.from({ length: solversCount }, (_, i) => `
                            <div class="col">
                                <input type="text" class="form-control form-control-sm solver-inp text-center" placeholder="L${i + 1}" value="${sv[i] || ''}">
                            </div>
                        `).join('')}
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
    document.getElementById('em-status').value = t.status || 'upcoming';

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

            target.name = document.getElementById('em-name').value.trim();
            target.date = newDate;
            target.endDate = newEndDate;
            target.events = document.getElementById('em-events').value || '3x3';
            target.roundsCount = newRoundsCount;
            target.solversCount = newSolversCount;
            target.status = document.getElementById('em-status').value;

            ensureRoundsStructure(target);
            if (target.rounds.length < newRoundsCount) {
                for (let i = target.rounds.length; i < newRoundsCount; i++) {
                    target.rounds.push({ name: `Round ${i + 1}`, solversCount: newSolversCount, published: false, entries: {} });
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

function openMatchMembersModal(id) {
    const t = state.tournaments.find(x => x.id === id);
    if (!t) return;
    const modalEl = getReadyModal('matchMembersModal');
    if (!modalEl) return;

    const pIds = Array.isArray(t.participants) ? t.participants : [];
    const rIds = Array.isArray(t.referees) ? t.referees : [];

    const referees = rIds.map(uid => state.members.find(m => m.id === uid)).filter(Boolean);
    const participants = pIds.map(uid => state.members.find(m => m.id === uid)).filter(Boolean);

    document.getElementById('mm-title').textContent = t.name;
    document.getElementById('mm-subtitle').textContent = `${t.date} → ${t.endDate || t.date} • ${t.events || '3x3'}`;
    document.getElementById('mm-ref-count').textContent = referees.length;
    document.getElementById('mm-part-count').textContent = participants.length;

    const renderPerson = (m, badgeHtml) => {
        const avatarHtml = m.avatarUrl
            ? `<img src="${m.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(m.name || 'M').charAt(0).toUpperCase()}'">`
            : (m.name || 'M').charAt(0).toUpperCase();
        return `
            <div class="d-flex align-items-center justify-content-between gap-2 p-2 px-3 rounded-4 border bg-light">
                <div class="d-flex align-items-center gap-2 overflow-hidden">
                    <div class="member-avatar-sm overflow-hidden" style="width:36px;height:36px;font-size:0.9rem;">${avatarHtml}</div>
                    <div class="overflow-hidden">
                        <div class="fw-semibold small text-truncate">${m.name}</div>
                        <div class="text-secondary text-truncate" style="font-size:0.72rem;">@${m.username} • Solver: ${formatSolverRecord(m.bestSolver)}</div>
                    </div>
                </div>
                ${badgeHtml}
            </div>
        `;
    };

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
            const participants = t.participants || [];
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
                        ${shownVoters.map(m => {
                            const init = (m.name || 'M').charAt(0).toUpperCase();
                            const content = m.avatarUrl
                                ? `<img src="${m.avatarUrl}" alt="${m.name}" onerror="this.parentElement.textContent='${init}'">`
                                : init;
                            return `<span class="vote-avatar-item" title="${m.name}">${content}</span>`;
                        }).join('')}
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
                        ${canManage ? `<button type="button" class="btn btn-sm btn-primary rounded-pill px-3" onclick="openResultModal('${t.id}', true)">Chỉnh sửa kết quả</button>` : ''}
                        ${isJoined ? `<button class="btn btn-sm rounded-pill ms-auto ${isRef ? 'btn-warning' : 'btn-light'}" onclick="toggleReferee('${t.id}')">${isRef ? 'Hủy trọng tài' : 'Làm trọng tài'}</button>` : ''}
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
            const participantsCount = (t.participants || []).length;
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