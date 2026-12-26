let currentShopCategory = 'khung';

function switchShopCategory(cat) {
    currentShopCategory = cat;
    document.querySelectorAll('[data-shop-cat]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.shopCat === cat);
    });
    renderShop();
}

function claimDailyPoints() {
    const u = state.currentUser;
    if (!u) return;
    const member = state.members.find(m => m.id === u.id);
    if (!member) return;

    const today = new Date().toISOString().slice(0, 10);
    if (member.lastDailyCheckin === today) {
        showToast('Hôm nay bạn đã nhận 5 điểm rồi! Quay lại ngày mai nhé.', true);
        return;
    }

    member.lastDailyCheckin = today;
    member.points = (member.points || 0) + 5;
    state.currentUser = { ...member };
    saveSession(state.currentUser);
    saveToFirebase();
    renderShop();
    renderHome();
    showToast('Đã nhận +5 điểm MTC hôm nay!');
}
function openCreateSkinPage(editItemId = null) {
    if (!state.currentUser || state.currentUser.role !== 'admin') {
        showToast('Chỉ Admin mới có quyền đăng/sửa sản phẩm!', true);
        return;
    }
    window.editingSkinItemId = editItemId || null;
    switchHomeTab('creates');
}

function buyOrEquipSkin(itemId) {
    const u = state.currentUser;
    if (!u) return;
    const member = state.members.find(m => m.id === u.id);
    const item = (state.shopItems || []).find(x => x.id === itemId);
    if (!member || !item) return;

    member.ownedSkins = Array.isArray(member.ownedSkins) ? member.ownedSkins : [];
    member.equippedSkins = member.equippedSkins || { khung: null, ho: null, ten: null };

    const isOwned = member.ownedSkins.includes(item.id);
    if (!isOwned) {
        if (item.condition === 'admin' && member.role !== 'admin') {
            showToast('Sản phẩm này chỉ dành cho Admin!', true);
            return;
        }
        const price = item.condition === 'admin' ? 0 : (Number(item.price) || 0);
        if ((member.points || 0) < price) {
            showToast(`Bạn chưa đủ điểm MTC! Cần ${price} điểm.`, true);
            return;
        }
        member.points = (member.points || 0) - price;
        if (price > 0) {
            const adminAcc = state.members.find(m => m.role === 'admin' && m.id !== member.id);
            if (adminAcc) adminAcc.points = (adminAcc.points || 0) + price;
        }
        member.ownedSkins.push(item.id);
        member.equippedSkins[item.category] = item.id;
        state.notifications.unshift({
            id: 'n-buy-' + Date.now(),
            text: `${member.name} đã mua "${item.name}" (${price} điểm MTC) và thêm vào Kho đồ!`,
            time: 'Vừa xong',
            read: false
        });
        showToast(`Đã mua "${item.name}" và thêm vào Kho đồ!`);
    } else {
        if (member.equippedSkins[item.category] === item.id) {
            member.equippedSkins[item.category] = null;
            showToast(`Đã gỡ "${item.name}"`);
        } else {
            member.equippedSkins[item.category] = item.id;
            showToast(`Đã trang bị "${item.name}"`);
        }
    }

    state.currentUser = { ...member };
    saveSession(state.currentUser);
    saveToFirebase();
    renderShop();
    renderHome();
}

function deleteShopItem(itemId) {
    if (!state.currentUser || state.currentUser.role !== 'admin') return;
    state.shopItems = (state.shopItems || []).filter(x => x.id !== itemId);
    saveToFirebase();
    renderShop();
    showToast('Đã xóa sản phẩm khỏi Shop');
}

function renderShop() {
    const listEl = document.getElementById('shop-items-list');
    const ptsEl = document.getElementById('shop-user-points');
    const adminBtn = document.getElementById('btn-admin-create-skin');
    const checkinBtn = document.getElementById('btn-daily-checkin');
    if (!listEl) return;

    const u = state.currentUser;
    const member = u ? (state.members.find(m => m.id === u.id) || u) : null;
    if (ptsEl && member) ptsEl.textContent = member.points || 0;
    if (adminBtn && member) adminBtn.classList.toggle('d-none', member.role !== 'admin');

    const today = new Date().toISOString().slice(0, 10);
    if (checkinBtn && member) {
        const claimed = member.lastDailyCheckin === today;
        checkinBtn.disabled = claimed;
        checkinBtn.textContent = claimed ? 'Đã nhận hôm nay' : 'Nhận +5 điểm';
        checkinBtn.classList.toggle('btn-secondary', claimed);
    }

    const items = (state.shopItems || [])
        .filter(x => x.category === currentShopCategory)
        .sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));

    if (items.length === 0) {
        listEl.innerHTML = `<div class="mtc-card-flat p-4 text-center text-secondary small">Chưa có sản phẩm nào trong mục này.</div>`;
        return;
    }

    const owned = (member && Array.isArray(member.ownedSkins)) ? member.ownedSkins : [];
    const equipped = (member && member.equippedSkins) ? member.equippedSkins : {};
    const isAdmin = member && member.role === 'admin';

    listEl.innerHTML = items.map(item => {
        const isOwned = owned.includes(item.id);
        const isEquipped = equipped[item.category] === item.id;

        let previewHtml = '';
        if (item.category === 'khung') {
            const avContent = (member && member.avatarUrl)
                ? `<img src="${member.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(member.name || 'M').charAt(0).toUpperCase()}'">`
                : (member ? (member.name || 'M').charAt(0).toUpperCase() : 'M');
            previewHtml = renderAvatarFrameHtml(avContent, item.config, 64);
        } else if (item.category === 'ho') {
            previewHtml = `${renderProfileCardWrapStart(item.config)}<div class="p-2 px-3 small fw-semibold text-center">Xem trước thẻ hồ sơ</div>${renderProfileCardWrapEnd(item.config)}`;
        } else {
            previewHtml = `<div class="p-2 px-3 rounded-3 bg-light border">${renderStyledNameHtml('Minh Thành Cube', item.config)}</div>`;
        }

        const btnLabel = !isOwned
            ? (item.condition === 'admin' ? (isAdmin ? 'Nhận (Admin)' : 'Chỉ Admin') : `Mua • ${item.price} điểm`)
            : (isEquipped ? 'Đang dùng (Gỡ)' : 'Trang bị');
        const btnClass = !isOwned ? 'btn-mtc-primary' : (isEquipped ? 'btn-outline-danger rounded-pill' : 'btn-success rounded-pill');

        const adminActionsHtml = isAdmin ? `
            <div class="d-flex gap-1">
                <button type="button" class="btn btn-sm btn-light text-primary rounded-circle" title="Sửa sản phẩm" onclick="openCreateSkinPage('${item.id}')">
                    <span class="material-symbols-rounded fs-6">edit</span>
                </button>
                <button type="button" class="btn btn-sm btn-light text-danger rounded-circle" title="Xóa sản phẩm" onclick="deleteShopItem('${item.id}')">
                    <span class="material-symbols-rounded fs-6">delete</span>
                </button>
            </div>
        ` : '';

        return `
            <div class="mtc-card p-3">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                    <div>
                        <div class="fw-bold">${item.name}</div>
                        <div class="text-secondary" style="font-size:0.74rem;">Ra mắt: ${item.releaseDate || '--'}</div>
                    </div>
                    ${adminActionsHtml}
                </div>
                <div class="mb-3 d-flex justify-content-center">${previewHtml}</div>
                <button type="button" class="btn btn-sm w-100 fw-semibold ${btnClass}" onclick="buyOrEquipSkin('${item.id}')">${btnLabel}</button>
            </div>
        `;
    }).join('');
}