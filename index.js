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

function isValidFullName(name) {
    const cleaned = String(name || '').trim().replace(/\s+/g, ' ');
    const parts = cleaned.split(' ');
    if (parts.length < 2) return false;
    if (parts.some(p => p.length < 2)) return false;
    if (/(.)\1{2,}/i.test(cleaned.replace(/\s+/g, ''))) return false;
    return /^[\p{L}\s]+$/u.test(cleaned);
}

function formatSolverRecord(sec) {
    if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return '--';
    const val = Number(sec);
    if (val >= 60) {
        const m = Math.floor(val / 60);
        const r = (val - m * 60).toFixed(2).padStart(5, '0');
        return `${m}:${r}`;
    }
    return val.toFixed(2) + 's';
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
        const fullname = document.getElementById('reg-fullname').value.trim().replace(/\s+/g, ' ');
        const username = document.getElementById('reg-username').value.trim().toLowerCase();
        const password = document.getElementById('reg-password').value;
        const confirm = document.getElementById('reg-confirm').value;
        const errEl = document.getElementById('reg-error');

        if (!isValidFullName(fullname)) {
            errEl.textContent = 'Họ và tên không hợp lệ! Vui lòng nhập họ tên chuẩn (ít nhất 2 từ, không ghi 1 ký tự hay lặp chữ như vvvv).';
            errEl.classList.remove('d-none');
            return;
        }
        if (!/^[a-z0-9_]{8}$/.test(username)) {
            errEl.textContent = 'Tên người dùng phải đúng 8 ký tự (chữ thường, số hoặc gạch dưới, không dấu, không cách).';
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
            errEl.textContent = 'Tên người dùng đã tồn tại, vui lòng chọn tên khác!';
            errEl.classList.remove('d-none');
            return;
        }
        if (state.members.some(m => (m.name || '').trim().toLowerCase() === fullname.toLowerCase())) {
            errEl.textContent = 'Họ và tên này đã được đăng ký bởi thành viên khác!';
            errEl.classList.remove('d-none');
            return;
        }

        const newMember = {
            id: 'u-' + Date.now(),
            name: fullname,
            username,
            password,
            role: 'member',
            joinedAt: new Date().toISOString().slice(0, 10),
            points: 0,
            wins: 0,
            losses: 0,
            bestSolver: null,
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

function bindHomeEvents() {
    renderHome();
    switchHomeTab(currentHomeTab || 'home');
}

function openMoreMenuModal() {
    const u = state.currentUser;
    const memberData = u ? (state.members.find(m => m.id === u.id) || u) : null;
    const isAdmin = !!(memberData && memberData.role === 'admin');
    const adminBtn = document.getElementById('more-menu-admin-btn');
    if (adminBtn) {
        adminBtn.classList.toggle('d-none', !isAdmin);
        adminBtn.classList.toggle('d-flex', isAdmin);
    }
    const modalEl = typeof getReadyModal === 'function' ? getReadyModal('moreMenuModal') : document.getElementById('moreMenuModal');
    if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function closeMoreMenuAndGo(tabName) {
    const modalEl = document.getElementById('moreMenuModal');
    if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getInstance(modalEl)?.hide();
    }
    switchHomeTab(tabName);
}

async function switchHomeTab(tabName) {
    currentHomeTab = tabName;
    document.querySelectorAll('.mtc-nav-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.homeTab === tabName);
    });

    const headerLogoBox = document.getElementById('header-logo-box');
    if (headerLogoBox) {
        headerLogoBox.classList.toggle('d-none', tabName === 'home');
    }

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
        admin: 'admin.html',
        shop: 'shop.html',
        kho: 'kho.html',
        creates: 'creates.html'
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
    const memberData = state.members.find(m => m.id === u.id) || u;
    const isAdmin = memberData.role === 'admin';

    const headerLogoBox = document.getElementById('header-logo-box');
    if (headerLogoBox) {
        headerLogoBox.classList.toggle('d-none', currentHomeTab === 'home');
    }

    const headerRole = document.getElementById('header-role-text');
    const headerTitle = document.querySelector('.mtc-header .fw-bold');
    const bannerTitle = document.querySelector('.profile-banner .fw-extrabold');
    const siteName = (typeof getCurrentSiteName === 'function') ? getCurrentSiteName() : 'Minh Thành Cube';
    if (headerTitle) headerTitle.textContent = siteName;
    if (bannerTitle) bannerTitle.textContent = siteName;

    const headerProfileBtn = document.getElementById('header-profile-btn');
    const bannerName = document.getElementById('banner-name');
    const bannerBadge = document.getElementById('banner-badge');
    if (headerRole) headerRole.textContent = isAdmin ? 'Quản trị viên' : 'Thành viên';

    const eq = memberData.equippedSkins || {};
    const frameItem = eq.khung ? (state.shopItems || []).find(s => s.id === eq.khung) : null;

    const rawAvatarInner = memberData.avatarUrl
        ? `<img src="${memberData.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(memberData.name || 'M').charAt(0).toUpperCase()}'">`
        : (memberData.name || 'M').charAt(0).toUpperCase();

    if (headerProfileBtn) {
        if (frameItem && typeof renderAvatarFrameHtml === 'function') {
            headerProfileBtn.className = 'btn p-0 border-0 bg-transparent d-inline-flex align-items-center justify-content-center overflow-hidden';
            headerProfileBtn.style.width = '40px';
            headerProfileBtn.style.height = '40px';
            headerProfileBtn.style.borderRadius = '50%';
            headerProfileBtn.innerHTML = renderAvatarFrameHtml(rawAvatarInner, frameItem.config, 40);
        } else {
            headerProfileBtn.className = 'btn btn-light rounded-circle p-0 overflow-hidden d-flex align-items-center justify-content-center fw-bold text-primary';
            headerProfileBtn.style.width = '40px';
            headerProfileBtn.style.height = '40px';
            headerProfileBtn.style.border = '1.5px solid var(--mtc-border)';
            headerProfileBtn.innerHTML = rawAvatarInner;
        }
    }
    if (bannerName) bannerName.textContent = `Xin chào ${memberData.name} (@${memberData.username})`;
    if (bannerBadge) bannerBadge.textContent = isAdmin ? 'Admin' : 'Solver';

    const upcomingMatch = state.tournaments.find(t => t.status !== 'completed');
    const upTitle = document.getElementById('home-upcoming-match-title');
    const upMeta = document.getElementById('home-upcoming-match-meta');
    if (upTitle && upMeta) {
        if (upcomingMatch) {
            upTitle.textContent = upcomingMatch.name;
            upMeta.textContent = `${upcomingMatch.date} → ${upcomingMatch.endDate || upcomingMatch.date} • ${upcomingMatch.events || '3x3'} • ${(upcomingMatch.participants || []).length} người tham gia`;
        } else {
            upTitle.textContent = 'Hiện chưa có trận đấu mới';
            upMeta.textContent = 'Hãy chờ Admin mở giải đấu tiếp theo trên hệ thống MTC.';
        }
    }

    const adminTab = document.getElementById('nav-admin-tab');
    if (adminTab) adminTab.classList.toggle('d-none', !isAdmin);

    const quickAnn = document.getElementById('home-quick-announcement');
    const quickDesc = document.getElementById('home-site-description');
    if (quickAnn) quickAnn.textContent = (state.settings && state.settings.news) || '';
    if (quickDesc) quickDesc.textContent = (state.settings && state.settings.description) || '';

    const notifEnabled = memberData.notifEnabled !== false;
    const dot = document.getElementById('notif-dot');
    if (dot) dot.classList.toggle('d-none', !notifEnabled || !state.notifications.some(n => !n.read));

    const pCardWrap = document.getElementById('profile-card-skin-wrap');
    const cardItem = eq.ho ? (state.shopItems || []).find(s => s.id === eq.ho) : null;
    if (pCardWrap) {
        const innerBodyHtml = `
            <div class="d-flex align-items-center gap-3">
                <div id="profile-avatar" class="avatar-circle overflow-hidden text-primary bg-primary-subtle">M</div>
                <div class="flex-grow-1 overflow-hidden">
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <span id="profile-name" class="fw-bold fs-6 text-truncate">Solver</span>
                        <span id="profile-role-badge" class="badge rounded-pill bg-primary-subtle text-primary">Solver</span>
                    </div>
                    <div id="profile-username" class="small text-secondary">@username</div>
                    <div class="small text-muted">Tham gia: <strong id="profile-joined-at">2026-01-01</strong></div>
                </div>
            </div>
        `;
        if (cardItem && typeof renderProfileCardWrapStart === 'function' && typeof renderProfileCardWrapEnd === 'function') {
            pCardWrap.innerHTML = `${renderProfileCardWrapStart(cardItem.config)}<div class="p-3">${innerBodyHtml}</div>${renderProfileCardWrapEnd(cardItem.config)}`;
        } else {
            pCardWrap.innerHTML = `<div class="mtc-card p-3">${innerBodyHtml}</div>`;
        }
    }

    const pAvatar = document.getElementById('profile-avatar');
    const pName = document.getElementById('profile-name');
    const pUser = document.getElementById('profile-username');
    const pJoined = document.getElementById('profile-joined-at');
    const pBadge = document.getElementById('profile-role-badge');

    if (pAvatar) {
        if (frameItem && typeof renderAvatarFrameHtml === 'function') {
            pAvatar.className = 'd-inline-flex align-items-center justify-content-center flex-shrink-0';
            pAvatar.style.width = '68px';
            pAvatar.style.height = '68px';
            pAvatar.innerHTML = renderAvatarFrameHtml(rawAvatarInner, frameItem.config, 66);
        } else {
            pAvatar.className = 'avatar-circle overflow-hidden text-primary bg-primary-subtle';
            pAvatar.style.width = '64px';
            pAvatar.style.height = '64px';
            pAvatar.innerHTML = rawAvatarInner;
        }
    }

    const nameItem = eq.ten ? (state.shopItems || []).find(s => s.id === eq.ten) : null;
    if (pName) {
        if (nameItem && typeof renderStyledNameHtml === 'function') {
            pName.innerHTML = renderStyledNameHtml(memberData.name, nameItem.config);
        } else {
            pName.textContent = memberData.name;
        }
    }
    if (pUser) pUser.textContent = '@' + (memberData.username || 'username');
    if (pJoined) pJoined.textContent = memberData.joinedAt || '2026-01-01';
    if (pBadge) {
        pBadge.textContent = isAdmin ? 'ADMIN' : 'Solver';
        pBadge.className = isAdmin ? 'badge rounded-pill bg-warning text-dark' : 'badge rounded-pill bg-primary-subtle text-primary';
    }

    const completedCount = state.tournaments.filter(t => {
        const joined = (t.participants || []).includes(u.id);
        const inResults = Array.isArray(t.rounds) && t.rounds.some(r => r.published && r.entries && r.entries[u.id] && r.entries[u.id].avg !== null);
        return t.status === 'completed' && (joined || inResults);
    }).length;
    const statPoints = document.getElementById('stat-points');
    const statSolver = document.getElementById('stat-solver');
    const statCompleted = document.getElementById('stat-completed');
    const statWins = document.getElementById('stat-wins');
    const statLosses = document.getElementById('stat-losses');
    if (statPoints) statPoints.textContent = memberData.points || 0;
    if (statSolver) statSolver.textContent = formatSolverRecord(memberData.bestSolver);
    if (statCompleted) statCompleted.textContent = completedCount;
    if (statWins) statWins.textContent = memberData.wins || 0;
    if (statLosses) statLosses.textContent = memberData.losses || 0;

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

function bindProfileFormEvents() {
    renderHome();
}

function openMemberDetailModal(memberId) {
    const m = state.members.find(x => x.id === memberId);
    if (!m) return;
    const modalEl = typeof getReadyModal === 'function' ? getReadyModal('memberDetailModal') : document.getElementById('memberDetailModal');
    const bodyEl = document.getElementById('member-detail-body');
    if (!modalEl || !bodyEl) return;

    const isAdm = m.role === 'admin';
    const viewerIsAdmin = state.currentUser && state.currentUser.role === 'admin';
    const avatarHtml = m.avatarUrl
        ? `<img src="${m.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(m.name || 'M').charAt(0).toUpperCase()}'">`
        : (m.name || 'M').charAt(0).toUpperCase();
    const eq = m.equippedSkins || {};
    const frameItem = eq.khung ? (state.shopItems || []).find(s => s.id === eq.khung) : null;
    const nameItem = eq.ten ? (state.shopItems || []).find(s => s.id === eq.ten) : null;
    const renderedAvatar = frameItem && typeof renderAvatarFrameHtml === 'function'
        ? renderAvatarFrameHtml(avatarHtml, frameItem.config, 60)
        : `<div class="member-avatar-sm overflow-hidden" style="width:56px;height:56px;font-size:1.3rem;">${avatarHtml}</div>`;
    const renderedName = nameItem && typeof renderStyledNameHtml === 'function'
        ? renderStyledNameHtml(m.name, nameItem.config)
        : `<span class="fw-bold fs-6">${m.name}</span>`;
    const socials = (m.socials || []).filter(Boolean);

    bodyEl.innerHTML = `
        <div class="d-flex align-items-center gap-3 mb-3">
            ${renderedAvatar}
            <div class="flex-grow-1 overflow-hidden">
                <div class="d-flex align-items-center gap-1 flex-wrap">${renderedName} ${isAdm ? '<span class="badge bg-warning text-dark rounded-pill">ADMIN</span>' : ''}</div>
                <div class="small text-secondary">@${m.username || 'username'}</div>
                <div class="small text-muted">Ngày tham gia: <strong>${m.joinedAt || '2026-01-01'}</strong></div>
            </div>
            ${viewerIsAdmin ? `<button type="button" class="btn btn-sm btn-outline-primary rounded-pill px-3 flex-shrink-0" onclick="quickEditMemberFromDirectory('${m.id}')">Chỉnh sửa</button>` : ''}
        </div>
        <div class="row g-2 mb-3">
            <div class="col-6"><div class="stat-pill"><div class="fw-bold text-primary">${m.points || 0}</div><div class="small text-secondary">Điểm MTC</div></div></div>
            <div class="col-6"><div class="stat-pill"><div class="fw-bold text-info">${formatSolverRecord(m.bestSolver)}</div><div class="small text-secondary">Solver KL</div></div></div>
            <div class="col-6"><div class="stat-pill"><div class="fw-bold text-success">${m.wins || 0}</div><div class="small text-secondary">Thắng</div></div></div>
            <div class="col-6"><div class="stat-pill"><div class="fw-bold text-danger">${m.losses || 0}</div><div class="small text-secondary">Thua</div></div></div>
        </div>
        <div class="small text-secondary mb-2">${m.bio || 'Chưa có mô tả.'}</div>
        ${socials.length ? `<div class="d-flex flex-wrap gap-1">${socials.map((url, idx) => `<a href="${url}" target="_blank" rel="noopener" class="member-social-chip"><span class="material-symbols-rounded" style="font-size:0.9rem;">link</span>MXH ${idx + 1}</a>`).join('')}</div>` : ''}
    `;
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

async function quickEditMemberFromDirectory(memberId) {
    const modalEl = document.getElementById('memberDetailModal');
    if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
    currentAdminSubTab = 'member';
    await switchHomeTab('admin');
    if (typeof editAdminMember === 'function') {
        editAdminMember(memberId);
    }
}

function renderMembersDirectory() {
    const list = document.getElementById('members-directory-list');
    const countEl = document.getElementById('members-total-count');
    if (!list) return;

    if (countEl) countEl.textContent = `${state.members.length} thành viên`;
    const sorted = [...state.members].sort((a, b) => (b.points || 0) - (a.points || 0));

    list.innerHTML = sorted.map(m => {
        const avatarHtml = m.avatarUrl
            ? `<img src="${m.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(m.name || 'M').charAt(0).toUpperCase()}'">`
            : (m.name || 'M').charAt(0).toUpperCase();
        const isAdm = m.role === 'admin';
        const eq = m.equippedSkins || {};
        const frameItem = eq.khung ? (state.shopItems || []).find(s => s.id === eq.khung) : null;
        const cardItem = eq.ho ? (state.shopItems || []).find(s => s.id === eq.ho) : null;
        const nameItem = eq.ten ? (state.shopItems || []).find(s => s.id === eq.ten) : null;

        const renderedAvatar = frameItem && typeof renderAvatarFrameHtml === 'function'
            ? renderAvatarFrameHtml(avatarHtml, frameItem.config, 52)
            : `<div class="member-avatar-sm overflow-hidden">${avatarHtml}</div>`;
        const renderedName = nameItem && typeof renderStyledNameHtml === 'function'
            ? renderStyledNameHtml(m.name, nameItem.config)
            : `<span class="fw-bold text-truncate">${m.name}</span>`;

        const cardInner = `
            <div class="d-flex align-items-center justify-content-between gap-3">
                <div class="d-flex align-items-center gap-3 overflow-hidden">
                    ${renderedAvatar}
                    <div class="overflow-hidden">
                        <div class="d-flex align-items-center gap-2">
                            ${renderedName}
                            ${isAdm ? '<span class="badge bg-warning text-dark rounded-pill" style="font-size:0.65rem;">ADMIN</span>' : ''}
                        </div>
                    </div>
                </div>
                <button type="button" class="btn btn-sm btn-light rounded-pill px-3 fw-semibold flex-shrink-0" onclick="openMemberDetailModal('${m.id}')">Xem hồ sơ</button>
            </div>
        `;
        if (cardItem && typeof renderProfileCardWrapStart === 'function' && typeof renderProfileCardWrapEnd === 'function') {
            return `${renderProfileCardWrapStart(cardItem.config)}<div class="p-3">${cardInner}</div>${renderProfileCardWrapEnd(cardItem.config)}`;
        }
        return isAdm
            ? `<div class="admin-rainbow-card"><div class="member-card-inner">${cardInner}</div></div>`
            : `<div class="member-card">${cardInner}</div>`;
    }).join('');
}

function renderNotifications() {
    const list = document.getElementById('notifications-list');
    const dot = document.getElementById('notif-dot');
    if (!list) return;
    const u = state.currentUser;
    const member = u ? (state.members.find(m => m.id === u.id) || u) : null;
    const notifEnabled = member ? member.notifEnabled !== false : true;
    const unread = state.notifications.some(n => !n.read);
    if (dot) dot.classList.toggle('d-none', !notifEnabled || !unread);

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

window.addEventListener('DOMContentLoaded', () => {
    startFirebaseSync();
    if (state.currentUser) {
        navigate('home.html');
    } else {
        navigate('login.html');
    }
});