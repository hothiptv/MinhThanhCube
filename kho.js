let currentKhoCategory = 'khung';

function switchKhoCategory(cat) {
    currentKhoCategory = cat;
    document.querySelectorAll('[data-kho-cat]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.khoCat === cat);
    });
    renderKho();
}

function toggleEquipFromKho(itemId) {
    const u = state.currentUser;
    if (!u) return;
    const member = state.members.find(m => m.id === u.id);
    const item = (state.shopItems || []).find(x => x.id === itemId);
    if (!member || !item) return;

    member.equippedSkins = member.equippedSkins || { khung: null, ho: null, ten: null };
    if (member.equippedSkins[item.category] === item.id) {
        member.equippedSkins[item.category] = null;
        showToast(`Đã tháo "${item.name}"`);
    } else {
        member.equippedSkins[item.category] = item.id;
        showToast(`Đã trang bị "${item.name}"!`);
    }

    state.currentUser = { ...member };
    saveSession(state.currentUser);
    saveToFirebase();
    renderKho();
    renderHome();
}

function renderKho() {
    const listEl = document.getElementById('kho-items-list');
    if (!listEl) return;

    const u = state.currentUser;
    const member = u ? (state.members.find(m => m.id === u.id) || u) : null;
    if (!member) return;

    const ownedIds = Array.isArray(member.ownedSkins) ? member.ownedSkins : [];
    const equipped = member.equippedSkins || { khung: null, ho: null, ten: null };
    const isAdmin = member.role === 'admin';

    const ownedItems = (state.shopItems || [])
        .filter(item => item.category === currentKhoCategory)
        .filter(item => ownedIds.includes(item.id) || (isAdmin && item.condition === 'admin'));

    if (ownedItems.length === 0) {
        listEl.innerHTML = `<div class="mtc-card-flat p-4 text-center text-secondary small">Bạn chưa có skin nào trong mục này. Hãy ghé <strong>Shop Skin</strong> để mua nhé!</div>`;
        return;
    }

    listEl.innerHTML = ownedItems.map(item => {
        const isEquipped = equipped[item.category] === item.id;
        let previewHtml = '';
        if (item.category === 'khung' && typeof renderAvatarFrameHtml === 'function') {
            previewHtml = renderAvatarFrameHtml((member.name || 'M').charAt(0).toUpperCase(), item.config, 56);
        } else if (item.category === 'ho' && typeof renderProfileCardWrapStart === 'function') {
            previewHtml = `<div class="w-100">${renderProfileCardWrapStart(item.config)}<div class="p-2 px-3 small fw-semibold text-center">${member.name}</div>${renderProfileCardWrapEnd(item.config)}</div>`;
        } else if (typeof renderStyledNameHtml === 'function') {
            previewHtml = `<div class="p-2 px-3 rounded-3 bg-light border">${renderStyledNameHtml(member.name, item.config)}</div>`;
        } else {
            previewHtml = `<div class="p-2 px-3 rounded-3 bg-light border fw-bold">${item.name}</div>`;
        }

        return `
            <div class="mtc-card p-3 ${isEquipped ? 'border-primary' : ''}">
                <div class="d-flex justify-content-between align-items-center mb-2">
                    <div>
                        <div class="fw-bold">${item.name} ${isEquipped ? '<span class="badge bg-primary rounded-pill ms-1">Đang dùng</span>' : ''}</div>
                        <div class="text-secondary" style="font-size:0.74rem;">${item.condition === 'admin' ? 'Điều kiện: Admin' : `Giá gốc: ${item.price || 0} điểm MTC`}</div>
                    </div>
                </div>
                <div class="mb-3 d-flex justify-content-center">${previewHtml}</div>
                <button type="button" class="btn btn-sm w-100 fw-semibold ${isEquipped ? 'btn-outline-danger rounded-pill' : 'btn-mtc-primary'}" onclick="toggleEquipFromKho('${item.id}')">
                    ${isEquipped ? 'Tháo trang bị' : 'Trang bị ngay'}
                </button>
            </div>
        `;
    }).join('');
}