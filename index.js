// ==================== SPA ROUTER & UI HELPERS ====================
let currentPage = 'login.html';
let currentHomeTab = 'home';
let secretLogoTaps = 0;
let toastTimer = null;

function showToast(message, isError = false) {
    const toast = document.getElementById('mtc-toast');
    const icon = document.getElementById('mtc-toast-icon');
    const text = document.getElementById('mtc-toast-text');
    if (!toast || !icon || !text) return;

    text.textContent = message;
    icon.textContent = isError ? 'error' : 'check_circle';
    toast.classList.toggle('error', isError);
    toast.classList.add('show');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

// Chạy các thẻ <script> bên trong HTML được fetch() động
function executeEmbeddedScripts(container) {
    if (!container) return;
    container.querySelectorAll('script').forEach(oldScript => {
        const newScript = document.createElement('script');
        if (oldScript.src) {
            newScript.src = oldScript.src;
        } else {
            newScript.textContent = oldScript.textContent;
        }
        document.body.appendChild(newScript);
        oldScript.remove();
        newScript.remove();
    });
}

// Cơ chế ẩn: bấm 15 lần vào logo (không phản hồi trước lần thứ 15) để mở tab Admin
function handleSecretLogoTap() {
    secretLogoTaps += 1;
    if (secretLogoTaps >= 15) {
        secretLogoTaps = 0;
        if (currentPage === 'home.html') {
            switchHomeTab('admin');
            showToast('Đã mở bảng Quản trị ẩn');
        }
    }
}

async function navigate(page) {
    currentPage = page;
    const container = document.getElementById('app-view');
    if (!container) return;

    try {
        const res = await fetch(page, { cache: 'no-store' });
        if (!res.ok) throw new Error('Không thể tải ' + page);
        container.innerHTML = await res.text();
        applyAllLogos(container);

        if (page === 'login.html') bindLoginEvents();
        if (page === 'register.html') bindRegisterEvents();
        if (page === 'home.html') bindHomeEvents();
        executeEmbeddedScripts(container);
    } catch (err) {
        container.innerHTML = `<div class="auth-wrapper"><div class="auth-card text-center"><h5 class="fw-bold text-danger">Lỗi tải trang</h5><p class="small text-secondary">${err.message}</p><button class="btn btn-mtc-primary" onclick="navigate('login.html')">Thử lại</button></div></div>`;
    }
}

// ==================== LOGIN & REGISTER ====================
function bindLoginEvents() {
    const form = document.getElementById('login-form');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value.trim().toLowerCase();
        const password = document.getElementById('login-password').value;
        const errEl = document.getElementById('login-error');

        let member = state.members.find(m => (m.username || '').toLowerCase() === username && m.password === password);
        if (!member && username === 'admin_mtc' && password === '123') {
            member = getDefaultData().members[0];
            if (!state.members.some(m => m.username === 'admin_mtc')) {
                state.members.unshift(member);
                saveToFirebase();
            }
        }

        if (!member) {
            errEl.textContent = 'Sai tên người dùng hoặc mật khẩu!';
            errEl.classList.remove('d-none');
            return;
        }

        errEl.classList.add('d-none');
        state.currentUser = { ...member };
        saveSession(state.currentUser);
        showToast(`Chào mừng ${member.name}!`);
        navigate('home.html');
    });
}

function bindRegisterEvents() {
    const form = document.getElementById('register-form');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fullname = document.getElementById('reg-fullname').value.trim();
        const username = document.getElementById('reg-username').value.trim().toLowerCase();
        const password = document.getElementById('reg-password').value;
        const confirm = document.getElementById('reg-confirm').value;
        const errEl = document.getElementById('reg-error');

        if (!/^[a-z0-9_]+$/.test(username)) {
            errEl.textContent = 'Tên người dùng chỉ gồm chữ thường, số hoặc gạch dưới (không dấu, không cách).';
            errEl.classList.remove('d-none');
            return;
        }
        if (password.length < 3) {
            errEl.textContent = 'Mật khẩu phải có ít nhất 3 ký tự.';
            errEl.classList.remove('d-none');
            return;
        }
        if (password !== confirm) {
            errEl.textContent = 'Xác nhận mật khẩu không khớp.';
            errEl.classList.remove('d-none');
            return;
        }
        if (state.members.some(m => (m.username || '').toLowerCase() === username)) {
            errEl.textContent = 'Tên người dùng đã tồn tại!';
            errEl.classList.remove('d-none');
            return;
        }

        const newMember = {
            id: 'u-' + Date.now(),
            name: fullname,
            username,
            password,
            role: 'member',
            points: 0,
            wins: 0,
            losses: 0,
            bio: '',
            socials: ['', '', '']
        };

        state.members.push(newMember);
        state.notifications.unshift({
            id: 'n-' + Date.now(),
            text: `${fullname} (@${username}) đã gia nhập Minh Thành Cube!`,
            time: 'Vừa xong',
            read: false
        });

        state.currentUser = { ...newMember };
        saveSession(state.currentUser);
        saveToFirebase();
        showToast('Đăng ký tài khoản thành công!');
        navigate('home.html');
    });
}

function handleLogout() {
    state.currentUser = null;
    saveSession(null);
    showToast('Đã đăng xuất');
    navigate('login.html');
}

// ==================== HOME & TAB SWITCHING ====================
function bindHomeEvents() {
    renderHome();
    switchHomeTab(currentHomeTab || 'home');
}

async function switchHomeTab(tabName) {
    currentHomeTab = tabName;
    document.querySelectorAll('.mtc-nav-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.homeTab === tabName);
    });

    const homePane = document.getElementById('pane-home');
    const tabContent = document.getElementById('tab-content');
    if (!homePane || !tabContent) return;

    if (tabName === 'home') {
        homePane.classList.add('active');
        tabContent.classList.remove('active');
        tabContent.innerHTML = '';
        renderHome();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    const fileMap = {
        match: 'match.html',
        thanh: 'thanh.html',
        notify: 'notify.html',
        profile: 'profile.html',
        setting: 'setting.html',
        admin: 'admin.html'
    };
    const file = fileMap[tabName];
    if (!file) return;

    homePane.classList.remove('active');
    tabContent.classList.add('active');
    tabContent.innerHTML = `<div class="mtc-card-flat p-4 text-center text-secondary small">Đang tải...</div>`;

    try {
        const res = await fetch(file, { cache: 'no-store' });
        if (!res.ok) throw new Error('Không thể tải ' + file);
        tabContent.innerHTML = await res.text();
        applyAllLogos(tabContent);

        if (tabName === 'profile') bindProfileFormEvents();
        if (tabName === 'setting' && typeof bindSettingEvents === 'function') bindSettingEvents();
        if (tabName === 'admin' && typeof bindAdminEvents === 'function') bindAdminEvents();
        renderHome();
        executeEmbeddedScripts(tabContent);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
        tabContent.innerHTML = `<div class="mtc-card-flat p-4 text-center text-danger small">${err.message}</div>`;
    }
}

function renderHome() {
    const u = state.currentUser;
    if (!u) return;
    const isAdmin = u.role === 'admin';

    const headerRole = document.getElementById('header-role-text');
    const bannerAvatar = document.getElementById('banner-avatar');
    const bannerName = document.getElementById('banner-name');
    const bannerUsername = document.getElementById('banner-username');
    const bannerBadge = document.getElementById('banner-badge');
    if (headerRole) headerRole.textContent = isAdmin ? 'Quản trị viên' : 'Thành viên';
    if (bannerAvatar) {
        if (u.avatarUrl) {
            bannerAvatar.innerHTML = `<img src="${u.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${u.name.charAt(0).toUpperCase()}'">`;
        } else {
            bannerAvatar.textContent = u.name.charAt(0).toUpperCase();
        }
    }
    if (bannerName) bannerName.textContent = u.name;
    if (bannerUsername) bannerUsername.textContent = '@' + u.username;
    if (bannerBadge) bannerBadge.textContent = isAdmin ? 'Admin' : 'Solver';

    const adminTab = document.getElementById('nav-admin-tab');
    if (adminTab) adminTab.classList.toggle('d-none', !isAdmin);

    const quickAnn = document.getElementById('home-quick-announcement');
    const quickDesc = document.getElementById('home-site-description');
    if (quickAnn) quickAnn.textContent = (state.settings && state.settings.news) || '';
    if (quickDesc) quickDesc.textContent = (state.settings && state.settings.description) || '';

    const dot = document.getElementById('notif-dot');
    if (dot) dot.classList.toggle('d-none', !state.notifications.some(n => !n.read));

    const memberData = state.members.find(m => m.id === u.id) || u;
    const completedCount = state.tournaments.filter(t => t.status === 'completed' && (t.participants || []).includes(u.id)).length;
    const statPoints = document.getElementById('stat-points');
    const statCompleted = document.getElementById('stat-completed');
    const statWins = document.getElementById('stat-wins');
    const statLosses = document.getElementById('stat-losses');
    if (statPoints) statPoints.textContent = memberData.points || 0;
    if (statCompleted) statCompleted.textContent = completedCount;
    if (statWins) statWins.textContent = memberData.wins || 0;
    if (statLosses) statLosses.textContent = memberData.losses || 0;

    const bioInput = document.getElementById('profile-bio-input');
    if (bioInput) {
        bioInput.value = memberData.bio || '';
        document.getElementById('profile-social-1').value = (memberData.socials && memberData.socials[0]) || '';
        document.getElementById('profile-social-2').value = (memberData.socials && memberData.socials[1]) || '';
        document.getElementById('profile-social-3').value = (memberData.socials && memberData.socials[2]) || '';
    }
    const bioView = document.getElementById('profile-bio-view');
    const socialsView = document.getElementById('profile-socials-view');
    if (bioView) bioView.textContent = memberData.bio || 'Chưa có mô tả hồ sơ.';
    if (socialsView) {
        const sc = (memberData.socials || []).filter(Boolean);
        socialsView.innerHTML = sc.length
            ? sc.map((url, idx) => `<a href="${url}" target="_blank" rel="noopener" class="member-social-chip"><span class="material-symbols-rounded" style="font-size:0.9rem;">link</span>MXH ${idx + 1}</a>`).join('')
            : `<span class="small text-muted">Chưa thêm liên kết mạng xã hội.</span>`;
    }

    if (typeof renderMatches === 'function') renderMatches();
    renderMembersDirectory();
    renderNotifications();
    if (typeof renderAdminPanel === 'function') renderAdminPanel();
}

// ==================== PROFILE ====================
function bindProfileFormEvents() {
    const bioForm = document.getElementById('profile-bio-form');
    if (bioForm && !bioForm.dataset.bound) {
        bioForm.dataset.bound = '1';
        bioForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const u = state.currentUser;
            if (!u) return;
            const bio = document.getElementById('profile-bio-input').value.trim();
            const socials = [
                document.getElementById('profile-social-1').value.trim(),
                document.getElementById('profile-social-2').value.trim(),
                document.getElementById('profile-social-3').value.trim()
            ];
            const member = state.members.find(m => m.id === u.id);
            if (member) {
                member.bio = bio;
                member.socials = socials;
            }
            u.bio = bio;
            u.socials = socials;
            saveSession(u);
            saveToFirebase();
            showToast('Đã lưu hồ sơ!');
        });
    }
}

// ==================== MEMBERS DIRECTORY (thanh.html) ====================
function renderMembersDirectory() {
    const list = document.getElementById('members-directory-list');
    const countEl = document.getElementById('members-total-count');
    if (!list) return;

    if (countEl) countEl.textContent = `${state.members.length} thành viên`;
    const sorted = [...state.members].sort((a, b) => (b.points || 0) - (a.points || 0));

    list.innerHTML = sorted.map(m => {
        const socials = (m.socials || []).filter(Boolean);
        const socialHtml = socials.length
            ? `<div class="d-flex flex-wrap gap-1 mt-2">${socials.map((url, idx) => `<a href="${url}" target="_blank" rel="noopener" class="member-social-chip"><span class="material-symbols-rounded" style="font-size:0.9rem;">link</span>MXH ${idx + 1}</a>`).join('')}</div>`
            : '';
        const avatarHtml = m.avatarUrl
            ? `<img src="${m.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(m.name || 'M').charAt(0).toUpperCase()}'">`
            : (m.name || 'M').charAt(0).toUpperCase();
        const isAdm = m.role === 'admin';
        const cardInner = `
            <div class="d-flex align-items-center gap-3">
                <div class="member-avatar-sm overflow-hidden">${avatarHtml}</div>
                <div class="flex-grow-1 overflow-hidden">
                    <div class="d-flex align-items-center gap-2">
                        <span class="fw-bold text-truncate">${m.name}</span>
                        ${isAdm ? '<span class="badge bg-warning text-dark rounded-pill" style="font-size:0.65rem;">ADMIN</span>' : ''}
                    </div>
                    <div class="small text-secondary text-truncate">@${m.username}</div>
                </div>
                <div class="text-end">
                    <div class="fw-bold text-primary">${m.points || 0}</div>
                    <div class="text-secondary" style="font-size:0.7rem;">Điểm MTC</div>
                </div>
            </div>
            ${m.bio ? `<p class="small text-secondary mb-0 mt-2">${m.bio}</p>` : ''}
            <div class="d-flex gap-3 mt-2 pt-2 border-top small text-secondary">
                <span>Thắng: <strong class="text-success">${m.wins || 0}</strong></span>
                <span>Thua: <strong class="text-danger">${m.losses || 0}</strong></span>
            </div>
            ${socialHtml}
        `;
        return isAdm
            ? `<div class="admin-rainbow-card"><div class="member-card-inner">${cardInner}</div></div>`
            : `<div class="member-card">${cardInner}</div>`;
    }).join('');
}

// ==================== NOTIFICATIONS (notify.html) ====================
function renderNotifications() {
    const list = document.getElementById('notifications-list');
    const dot = document.getElementById('notif-dot');
    if (!list) return;
    const unread = state.notifications.some(n => !n.read);
    if (dot) dot.classList.toggle('d-none', !unread);

    list.innerHTML = state.notifications.length === 0
        ? `<div class="mtc-card-flat p-4 text-center text-secondary small">Không có thông báo nào.</div>`
        : state.notifications.map(n => `
            <div class="mtc-card-flat p-3 ${!n.read ? 'border-primary bg-primary-subtle' : ''}">
                <div class="small fw-medium">${n.text}</div>
                <div class="d-flex justify-content-between align-items-center mt-2">
                    <span class="text-secondary" style="font-size:0.74rem;">${n.time}</span>
                    <button class="btn btn-link btn-sm p-0 text-decoration-none" onclick="markNotificationRead('${n.id}')">${n.read ? 'Đã đọc' : 'Đọc thông báo'}</button>
                </div>
            </div>
        `).join('');
}

function markNotificationRead(id) {
    const n = state.notifications.find(x => x.id === id);
    if (!n) return;
    n.read = true;
    saveToFirebase();
    renderNotifications();
}

function markAllRead() {
    state.notifications.forEach(n => n.read = true);
    saveToFirebase();
    renderNotifications();
    showToast('Đã đọc tất cả thông báo');
}

function clearAllNotifications() {
    state.notifications = [];
    saveToFirebase();
    renderNotifications();
    showToast('Đã xóa hết thông báo');
}

// ==================== BOOTSTRAP APP ====================
window.addEventListener('DOMContentLoaded', () => {
    startFirebaseSync();
    if (state.currentUser) {
        navigate('home.html');
    } else {
        navigate('login.html');
    }
});