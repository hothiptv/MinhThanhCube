// ==================== ADMIN SUB-TABS ====================
let currentAdminSubTab = 'settings';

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
    // 1. Site Settings Form (Mô tả, Tin, Link ảnh logo)
    const sForm = document.getElementById('admin-settings-form');
    if (sForm && !sForm.dataset.bound) {
        sForm.dataset.bound = '1';
        sForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const description = document.getElementById('set-description').value.trim();
            const news = document.getElementById('set-news').value.trim();
            const logoUrl = document.getElementById('set-logo-url').value.trim() || DEFAULT_LOGO_URL;

            state.settings = { description, news, logoUrl };
            saveToFirebase();
            applyAllLogos();
            renderAdminPanel();
            showToast('Đã lưu cài đặt trang web!');
        });
    }

    // 2. Create Tournament Form
    const tForm = document.getElementById('create-tournament-form');
    if (tForm && !tForm.dataset.bound) {
        tForm.dataset.bound = '1';
        tForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('t-name').value.trim();
            const date = document.getElementById('t-date').value;
            const endDate = document.getElementById('t-end-date').value || date;
            if (endDate < date) {
                showToast('Ngày kết thúc không được nhỏ hơn ngày bắt đầu!', true);
                return;
            }
            const events = document.getElementById('t-events').value.trim() || '3x3, 2x2';
            const locs = document.getElementById('t-locations').value.split(',').map(s => s.trim()).filter(Boolean);

            state.tournaments.unshift({
                id: 't-' + Date.now(),
                name,
                date,
                endDate,
                events,
                status: 'upcoming',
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
                text: `Giải đấu mới "${name}" (${date} → ${endDate}) đã mở đăng ký!`,
                time: 'Vừa xong',
                read: false
            });
            tForm.reset();
            document.getElementById('t-events').value = '3x3, 2x2';
            saveToFirebase();
            switchHomeTab('match');
            showToast('Đã đăng giải đấu mới!');
        });
    }

    // 3. Manage Members Form
    const amForm = document.getElementById('admin-member-form');
    if (amForm && !amForm.dataset.bound) {
        amForm.dataset.bound = '1';
        amForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const editId = document.getElementById('am-id').value;
            const name = document.getElementById('am-name').value.trim();
            const username = document.getElementById('am-username').value.trim().toLowerCase();
            const password = document.getElementById('am-password').value;
            const role = document.getElementById('am-role').value;

            if (!/^[a-z0-9_]+$/.test(username)) {
                showToast('Tên người dùng không dấu, không cách!', true);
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
                }
                showToast('Đã cập nhật thành viên!');
            } else {
                state.members.push({
                    id: 'u-' + Date.now(),
                    name,
                    username,
                    password,
                    role,
                    points: 0,
                    wins: 0,
                    losses: 0,
                    bio: '',
                    socials: ['', '', '']
                });
                showToast('Đã thêm thành viên!');
            }
            resetAdminMemberForm();
            saveToFirebase();
            renderAdminPanel();
        });
    }

    switchAdminSubTab(currentAdminSubTab);
}

function renderAdminPanel() {
    const descEl = document.getElementById('set-description');
    const newsEl = document.getElementById('set-news');
    const logoEl = document.getElementById('set-logo-url');
    const previewImg = document.getElementById('set-logo-preview');
    if (descEl) descEl.value = (state.settings && state.settings.description) || '';
    if (newsEl) newsEl.value = (state.settings && state.settings.news) || '';
    if (logoEl) logoEl.value = getCurrentLogoUrl();
    if (previewImg) previewImg.src = getCurrentLogoUrl();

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
    document.getElementById('am-submit-btn').textContent = 'Cập nhật';
    document.getElementById('am-cancel-btn').classList.remove('d-none');
}

function resetAdminMemberForm() {
    const form = document.getElementById('admin-member-form');
    if (form) form.reset();
    document.getElementById('am-id').value = '';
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