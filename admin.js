// ==================== ADMIN SUB-TABS ====================
let currentAdminSubTab = 'settings';

function isDatePastToday(dateStr) {
    if (!dateStr) return false;
    const today = new Date().toISOString().slice(0, 10);
    return today > dateStr;
}

function syncCreateMatchStatusByDate() {
    const endInput = document.getElementById('t-end-date');
    const startInput = document.getElementById('t-date');
    const statusSelect = document.getElementById('t-status');
    const noteEl = document.getElementById('t-status-lock-note');
    if (!endInput || !statusSelect) return;

    const endDate = endInput.value || (startInput ? startInput.value : '');
    const past = isDatePastToday(endDate);
    const upcomingOpt = statusSelect.querySelector('option[value="upcoming"]');
    if (upcomingOpt) upcomingOpt.disabled = past;
    if (past) {
        statusSelect.value = 'completed';
    }
    if (noteEl) {
        noteEl.classList.toggle('d-none', !past);
    }
}

function switchAdminSubTab(tab) {
    currentAdminSubTab = tab;
    document.querySelectorAll('.mtc-subtab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.adminTab === tab);
    });
    document.querySelectorAll('.mtc-subpane').forEach(pane => {
        pane.classList.toggle('active', pane.id === `admin-pane-${tab}`);
    });
    renderAdminPanel();
}

function bindAdminEvents() {
    // 1. Site Settings Form
    const sForm = document.getElementById('admin-settings-form');
    if (sForm && !sForm.dataset.bound) {
        sForm.dataset.bound = '1';
        sForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const siteName = (document.getElementById('set-site-name').value || '').trim() || 'Minh Thành Cube';
            const description = document.getElementById('set-description').value.trim();
            const news = document.getElementById('set-news').value.trim();
            const logoUrl = document.getElementById('set-logo-url').value.trim() || DEFAULT_LOGO_URL;

            state.settings = { ...(state.settings || {}), siteName, description, news, logoUrl };
            saveToFirebase();
            applyAllLogos();
            renderHome();
            renderAdminPanel();
            showToast('Đã lưu cài đặt trang web!');
        });
    }

    // 1b. Prizes Form
    const pForm = document.getElementById('admin-prizes-form');
    if (pForm && !pForm.dataset.bound) {
        pForm.dataset.bound = '1';
        pForm.addEventListener('submit', (e) => {
            e.preventDefault();
            state.prizes = {
                top1: Math.max(0, parseInt(document.getElementById('prize-top1').value, 10) || 0),
                top2: Math.max(0, parseInt(document.getElementById('prize-top2').value, 10) || 0),
                top3: Math.max(0, parseInt(document.getElementById('prize-top3').value, 10) || 0),
                top4: Math.max(0, parseInt(document.getElementById('prize-top4').value, 10) || 0)
            };
            saveToFirebase();
            showToast('Đã lưu điểm giải thưởng!');
        });
    }

    // 2. Create Tournament Form
    const tForm = document.getElementById('create-tournament-form');
    if (tForm && !tForm.dataset.bound) {
        tForm.dataset.bound = '1';
        const dStart = document.getElementById('t-date');
        const dEnd = document.getElementById('t-end-date');
        if (dStart) dStart.addEventListener('change', syncCreateMatchStatusByDate);
        if (dEnd) dEnd.addEventListener('change', syncCreateMatchStatusByDate);

        tForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('t-name').value.trim();
            const date = document.getElementById('t-date').value;
            const endDate = document.getElementById('t-end-date').value || date;
            if (endDate < date) {
                showToast('Ngày kết thúc không được nhỏ hơn ngày bắt đầu!', true);
                return;
            }
            const pastEnd = isDatePastToday(endDate);
            const statusSelect = document.getElementById('t-status');
            const status = pastEnd ? 'completed' : ((statusSelect && statusSelect.value) || 'upcoming');

            const events = document.getElementById('t-events').value || '3x3';
            const roundsCount = Math.max(1, Math.min(10, parseInt(document.getElementById('t-rounds-count').value, 10) || 3));
            const solversCount = Math.max(1, Math.min(12, parseInt(document.getElementById('t-solvers-count').value, 10) || 5));
            const locs = document.getElementById('t-locations').value.split(',').map(s => s.trim()).filter(Boolean);

            const rounds = Array.from({ length: roundsCount }, (_, idx) => ({
                name: `Round ${idx + 1}`,
                solversCount,
                published: false,
                entries: {}
            }));

            state.tournaments.unshift({
                id: 't-' + Date.now(),
                name,
                date,
                endDate,
                events,
                roundsCount,
                solversCount,
                rounds,
                status,
                participants: [],
                referees: [],
                locations: (locs.length ? locs : ['Địa điểm MTC']).map((n, i) => ({
                    id: `loc-${Date.now()}-${i}`,
                    name: n,
                    votes: []
                }))
            });
            state.notifications.unshift({
                id: 'n-' + Date.now(),
                text: `Giải đấu mới "${name}" (${status === 'completed' ? 'Đã kết thúc' : 'Sắp diễn ra'}, ${events}, ${roundsCount} round) đã được đăng!`,
                time: 'Vừa xong',
                read: false
            });
            tForm.reset();
            document.getElementById('t-events').value = '3x3';
            document.getElementById('t-rounds-count').value = '3';
            document.getElementById('t-solvers-count').value = '5';
            syncCreateMatchStatusByDate();
            saveToFirebase();
            switchHomeTab('match');
            showToast('Đã đăng giải đấu mới!');
        });
    }
    syncCreateMatchStatusByDate();

    // 3. Manage Members Form
    const amForm = document.getElementById('admin-member-form');
    if (amForm && !amForm.dataset.bound) {
        amForm.dataset.bound = '1';
        amForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const editId = document.getElementById('am-id').value;
            const name = document.getElementById('am-name').value.trim().replace(/\s+/g, ' ');
            const username = document.getElementById('am-username').value.trim().toLowerCase();
            const password = document.getElementById('am-password').value;
            const role = document.getElementById('am-role').value;
            const joinedAt = document.getElementById('am-joined-at').value || new Date().toISOString().slice(0, 10);
            const avatarUrl = document.getElementById('am-avatar-url').value.trim();
            const points = parseInt(document.getElementById('am-points').value, 10) || 0;
            const wins = parseInt(document.getElementById('am-wins').value, 10) || 0;
            const losses = parseInt(document.getElementById('am-losses').value, 10) || 0;
            const bestSolverRaw = document.getElementById('am-best-solver').value.trim();
            const bestSolver = bestSolverRaw === '' ? null : parseFloat(bestSolverRaw);
            const bio = document.getElementById('am-bio').value.trim();
            const socials = [
                document.getElementById('am-social-1').value.trim(),
                document.getElementById('am-social-2').value.trim(),
                document.getElementById('am-social-3').value.trim()
            ];

            if (typeof isValidFullName === 'function' && !isValidFullName(name)) {
                showToast('Họ và tên phải chuẩn (ít nhất 2 từ, không lặp chữ)!', true);
                return;
            }
            if (!/^[a-z0-9_]{8}$/.test(username)) {
                showToast('Tên người dùng phải đúng 8 ký tự không dấu!', true);
                return;
            }
            if (state.members.some(m => (m.username || '').toLowerCase() === username && m.id !== editId)) {
                showToast('Tên người dùng đã tồn tại!', true);
                return;
            }
            if (editId) {
                const m = state.members.find(x => x.id === editId);
                if (m) {
                    m.name = name;
                    m.username = username;
                    m.password = password;
                    m.role = role;
                    m.joinedAt = joinedAt;
                    m.avatarUrl = avatarUrl;
                    m.points = points;
                    m.wins = wins;
                    m.losses = losses;
                    m.bestSolver = Number.isNaN(bestSolver) ? null : bestSolver;
                    m.bio = bio;
                    m.socials = socials;
                }
                showToast('Đã cập nhật thành viên!');
            } else {
                state.members.push({
                    id: 'u-' + Date.now(),
                    name,
                    username,
                    password,
                    role,
                    joinedAt,
                    avatarUrl,
                    points,
                    wins,
                    losses,
                    bestSolver: Number.isNaN(bestSolver) ? null : bestSolver,
                    bio,
                    socials
                });
                showToast('Đã thêm thành viên!');
            }
            resetAdminMemberForm();
            saveToFirebase();
            renderHome();
            renderAdminPanel();
        });
    }

    switchAdminSubTab(currentAdminSubTab);
}

function renderAdminPanel() {
    const siteNameEl = document.getElementById('set-site-name');
    const descEl = document.getElementById('set-description');
    const newsEl = document.getElementById('set-news');
    const logoEl = document.getElementById('set-logo-url');
    const previewImg = document.getElementById('set-logo-preview');
    if (siteNameEl) siteNameEl.value = (typeof getCurrentSiteName === 'function') ? getCurrentSiteName() : 'Minh Thành Cube';
    if (descEl) descEl.value = (state.settings && state.settings.description) || '';
    if (newsEl) newsEl.value = (state.settings && state.settings.news) || '';
    if (logoEl) logoEl.value = getCurrentLogoUrl();
    if (previewImg) previewImg.src = getCurrentLogoUrl();

    const prizes = (state.prizes) || { top1: 30, top2: 20, top3: 15, top4: 5 };
    const p1 = document.getElementById('prize-top1');
    const p2 = document.getElementById('prize-top2');
    const p3 = document.getElementById('prize-top3');
    const p4 = document.getElementById('prize-top4');
    if (p1) p1.value = prizes.top1 ?? 30;
    if (p2) p2.value = prizes.top2 ?? 20;
    if (p3) p3.value = prizes.top3 ?? 15;
    if (p4) p4.value = prizes.top4 ?? 5;

    const list = document.getElementById('admin-members-list');
    if (!list) return;
    list.innerHTML = state.members.map(m => `
        <div class="d-flex justify-content-between align-items-center p-2 px-3 rounded-4 border bg-white">
            <div>
                <div class="fw-semibold small">${m.name} ${m.role === 'admin' ? '<span class="badge bg-warning text-dark">ADMIN</span>' : ''}</div>
                <div class="text-secondary" style="font-size:0.75rem;">@${m.username} • MK: ${m.password}</div>
            </div>
            <div class="d-flex gap-1">
                <button class="btn btn-sm btn-light rounded-circle" onclick="editAdminMember('${m.id}')"><span class="material-symbols-rounded fs-6">edit</span></button>
                <button class="btn btn-sm btn-light text-danger rounded-circle" onclick="deleteAdminMember('${m.id}')"><span class="material-symbols-rounded fs-6">delete</span></button>
            </div>
        </div>
    `).join('');
}

function editAdminMember(id) {
    const m = state.members.find(x => x.id === id);
    if (!m) return;
    document.getElementById('am-id').value = m.id;
    document.getElementById('am-name').value = m.name;
    document.getElementById('am-username').value = m.username;
    document.getElementById('am-password').value = m.password;
    document.getElementById('am-role').value = m.role;
    document.getElementById('am-joined-at').value = m.joinedAt || '2026-01-01';
    document.getElementById('am-avatar-url').value = m.avatarUrl || '';
    document.getElementById('am-points').value = m.points || 0;
    document.getElementById('am-wins').value = m.wins || 0;
    document.getElementById('am-losses').value = m.losses || 0;
    document.getElementById('am-best-solver').value = (m.bestSolver === null || m.bestSolver === undefined) ? '' : m.bestSolver;
    document.getElementById('am-bio').value = m.bio || '';
    document.getElementById('am-social-1').value = (m.socials && m.socials[0]) || '';
    document.getElementById('am-social-2').value = (m.socials && m.socials[1]) || '';
    document.getElementById('am-social-3').value = (m.socials && m.socials[2]) || '';
    document.getElementById('am-submit-btn').textContent = 'Cập nhật';
    document.getElementById('am-cancel-btn').classList.remove('d-none');
}

function resetAdminMemberForm() {
    const form = document.getElementById('admin-member-form');
    if (form) form.reset();
    document.getElementById('am-id').value = '';
    document.getElementById('am-points').value = '0';
    document.getElementById('am-wins').value = '0';
    document.getElementById('am-losses').value = '0';
    document.getElementById('am-submit-btn').textContent = 'Lưu thành viên';
    document.getElementById('am-cancel-btn').classList.add('d-none');
}

function deleteAdminMember(id) {
    if (state.currentUser && state.currentUser.id === id) {
        showToast('Không thể tự xóa tài khoản đang đăng nhập!', true);
        return;
    }
    state.members = state.members.filter(x => x.id !== id);
    saveToFirebase();
    renderAdminPanel();
    showToast('Đã xóa thành viên');
}