// ==================== TẠO & ĐĂNG SKIN LÊN SHOP (creates.js) ====================
let draftSkinCategory = 'khung';
let draftSkinConfig = null;

function getDefaultConfigByCategory(cat) {
    if (cat === 'ho' && typeof getDefaultHoConfig === 'function') return getDefaultHoConfig();
    if (cat === 'ten' && typeof getDefaultTenConfig === 'function') return getDefaultTenConfig();
    if (typeof getDefaultKhungConfig === 'function') return getDefaultKhungConfig();
    return {
        shape: 'circle',
        borderWidth: 4,
        colorType: 'gradient',
        gradientMode: 'linear',
        angle: 90,
        colors: ['#ff3b30', '#ffcc00', '#007aff', '#af52de'],
        animType: 'slide',
        animSpeed: 3,
        effects: ['glow']
    };
}

function initCreateSkinPage() {
    if (!state.currentUser || state.currentUser.role !== 'admin') {
        showToast('Chỉ Admin mới có quyền đăng sản phẩm!', true);
        switchHomeTab('shop');
        return;
    }

    const editId = window.editingSkinItemId || null;
    const existingItem = editId ? (state.shopItems || []).find(x => x.id === editId) : null;

    const titleEl = document.querySelector('#tab-content h2');
    const submitBtn = document.querySelector('#create-skin-form button[type="submit"]');
    if (titleEl) titleEl.textContent = existingItem ? `Sửa Skin: ${existingItem.name}` : 'Đăng Skin mới lên Shop';
    if (submitBtn) submitBtn.textContent = existingItem ? 'Lưu thay đổi Skin' : 'Đăng lên Shop MTC';

    const dateEl = document.getElementById('cs-release-date');
    const catEl = document.getElementById('cs-category');
    const condEl = document.getElementById('cs-condition');
    const priceEl = document.getElementById('cs-price');
    const nameEl = document.getElementById('cs-name');

    if (existingItem) {
        draftSkinCategory = existingItem.category || 'khung';
        draftSkinConfig = JSON.parse(JSON.stringify(existingItem.config || getDefaultConfigByCategory(draftSkinCategory)));
        if (catEl) catEl.value = draftSkinCategory;
        if (condEl) condEl.value = existingItem.condition || 'points';
        if (priceEl) priceEl.value = existingItem.price ?? 15;
        if (nameEl) nameEl.value = existingItem.name || '';
        if (dateEl) dateEl.value = existingItem.releaseDate || new Date().toISOString().slice(0, 10);
    } else {
        if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);
        draftSkinCategory = (catEl && catEl.value) || 'khung';
        draftSkinConfig = getDefaultConfigByCategory(draftSkinCategory);
    }

    toggleSkinPriceInput(condEl ? condEl.value : 'points');
    renderCreateSkinControls();
    renderCreateSkinPreview();

    const form = document.getElementById('create-skin-form');
    if (form && !form.dataset.bound) {
        form.dataset.bound = '1';
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (!state.currentUser || state.currentUser.role !== 'admin') {
                showToast('Chỉ Admin mới có quyền đăng/sửa sản phẩm!', true);
                return;
            }
            const name = document.getElementById('cs-name').value.trim();
            if (!name) return;

            const condition = (document.getElementById('cs-condition') || {}).value || 'points';
            const price = condition === 'admin' ? 0 : Math.max(0, parseInt((document.getElementById('cs-price') || {}).value, 10) || 0);
            const releaseDate = (document.getElementById('cs-release-date') || {}).value || new Date().toISOString().slice(0, 10);
            const cfgCopy = JSON.parse(JSON.stringify(draftSkinConfig));

            state.shopItems = Array.isArray(state.shopItems) ? state.shopItems : [];
            const currentEditId = window.editingSkinItemId || null;
            const targetIdx = currentEditId ? state.shopItems.findIndex(x => x.id === currentEditId) : -1;

            if (targetIdx !== -1) {
                state.shopItems[targetIdx] = {
                    ...state.shopItems[targetIdx],
                    category: draftSkinCategory,
                    name,
                    condition,
                    price,
                    releaseDate,
                    config: cfgCopy
                };
                window.editingSkinItemId = null;
                saveToFirebase();
                renderHome();
                showToast(`Đã cập nhật "${name}"!`);
            } else {
                state.shopItems.unshift({
                    id: 'skin-' + Date.now(),
                    category: draftSkinCategory,
                    name,
                    condition,
                    price,
                    releaseDate,
                    config: cfgCopy
                });
                state.notifications.unshift({
                    id: 'n-skin-' + Date.now(),
                    text: `Skin mới "${name}" đã được đăng lên Shop MTC!`,
                    time: 'Vừa xong',
                    read: false
                });
                saveToFirebase();
                showToast(`Đã đăng "${name}" lên Shop!`);
            }
            switchHomeTab('shop');
        });
    }
}

function onCreateSkinCategoryChange(cat) {
    draftSkinCategory = cat;
    draftSkinConfig = getDefaultConfigByCategory(cat);
    renderCreateSkinControls();
    renderCreateSkinPreview();
}

function toggleSkinPriceInput(val) {
    const priceEl = document.getElementById('cs-price');
    if (!priceEl) return;
    priceEl.disabled = val === 'admin';
    if (val === 'admin') priceEl.value = 0;
}

function addDraftColor() {
    draftSkinConfig.colors = Array.isArray(draftSkinConfig.colors) ? draftSkinConfig.colors : ['#1a73e8'];
    draftSkinConfig.colors.push('#34c759');
    renderCreateSkinControls();
    renderCreateSkinPreview();
}

function removeDraftColor(idx) {
    if (!Array.isArray(draftSkinConfig.colors) || draftSkinConfig.colors.length <= 1) return;
    draftSkinConfig.colors.splice(idx, 1);
    renderCreateSkinControls();
    renderCreateSkinPreview();
}

function updateDraftColor(idx, val) {
    draftSkinConfig.colors[idx] = val;
    renderCreateSkinPreview();
}

function toggleDraftEffect(fxName) {
    draftSkinConfig.effects = Array.isArray(draftSkinConfig.effects) ? draftSkinConfig.effects : [];
    const i = draftSkinConfig.effects.indexOf(fxName);
    if (i === -1) draftSkinConfig.effects.push(fxName);
    else draftSkinConfig.effects.splice(i, 1);
    renderCreateSkinPreview();
}

function renderCreateSkinControls() {
    const box = document.getElementById('cs-dynamic-controls');
    if (!box || !draftSkinConfig) return;

    const colors = Array.isArray(draftSkinConfig.colors) ? draftSkinConfig.colors : ['#1a73e8'];
    const effects = Array.isArray(draftSkinConfig.effects) ? draftSkinConfig.effects : [];

    const colorControlsHtml = `
        <div class="p-2 rounded-3 bg-light border">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="small fw-semibold">Màu sắc / Gradient</span>
                <div class="d-flex gap-1">
                    <select class="form-select form-select-sm" style="width:auto;" onchange="draftSkinConfig.colorType=this.value;renderCreateSkinControls();renderCreateSkinPreview();">
                        <option value="gradient" ${draftSkinConfig.colorType !== 'solid' ? 'selected' : ''}>Gradient</option>
                        <option value="solid" ${draftSkinConfig.colorType === 'solid' ? 'selected' : ''}>Màu đơn</option>
                    </select>
                    <button type="button" class="btn btn-sm btn-outline-primary rounded-pill" onclick="addDraftColor()">+ Màu</button>
                </div>
            </div>
            <div class="d-flex flex-wrap gap-2 mb-2">
                ${colors.map((c, idx) => `
                    <div class="d-flex align-items-center gap-1 bg-white border rounded-pill px-2 py-1">
                        <input type="color" value="${c}" onchange="updateDraftColor(${idx}, this.value)" style="width:24px;height:24px;border:none;background:none;padding:0;">
                        ${colors.length > 1 ? `<button type="button" class="btn-close" style="width:10px;height:10px;" onclick="removeDraftColor(${idx})"></button>` : ''}
                    </div>
                `).join('')}
            </div>
            <div class="row g-2">
                <div class="col-6">
                    <label class="form-label" style="font-size:0.72rem;">Kiểu gradient</label>
                    <select class="form-select form-select-sm" onchange="draftSkinConfig.gradientMode=this.value;renderCreateSkinPreview();">
                        <option value="linear" ${draftSkinConfig.gradientMode === 'linear' ? 'selected' : ''}>Chéo / Thẳng (linear)</option>
                        <option value="radial" ${draftSkinConfig.gradientMode === 'radial' ? 'selected' : ''}>Tâm (radial)</option>
                        <option value="conic" ${draftSkinConfig.gradientMode === 'conic' ? 'selected' : ''}>Xoay vòng (conic)</option>
                    </select>
                </div>
                <div class="col-6">
                    <div class="d-flex justify-content-between align-items-center">
                        <label class="form-label mb-0" style="font-size:0.72rem;">Góc xoay</label>
                        <span id="cs-angle-val" class="badge bg-primary-subtle text-primary">${draftSkinConfig.angle || 90}°</span>
                    </div>
                    <input type="range" class="form-range mt-1" min="0" max="360" step="1" value="${draftSkinConfig.angle || 90}" oninput="draftSkinConfig.angle=Number(this.value)||0;document.getElementById('cs-angle-val').textContent=draftSkinConfig.angle+'°';renderCreateSkinPreview();">
                </div>
            </div>
        </div>
    `;

    const animControlsHtml = `
        <div class="p-2 rounded-3 bg-light border vstack gap-2">
            <div class="d-flex align-items-center justify-content-between flex-wrap gap-2">
                <div class="small fw-semibold">Hiệu ứng chuyển động</div>
                <div class="btn-group btn-group-sm" role="group">
                    <button type="button" class="btn ${draftSkinConfig.animType === 'slide' ? 'btn-primary' : 'btn-outline-primary'}" onclick="draftSkinConfig.animType='slide';renderCreateSkinControls();renderCreateSkinPreview();">Chạy ngang</button>
                    <button type="button" class="btn ${draftSkinConfig.animType === 'spin' ? 'btn-primary' : 'btn-outline-primary'}" onclick="draftSkinConfig.animType='spin';renderCreateSkinControls();renderCreateSkinPreview();">Xoay vòng</button>
                    <button type="button" class="btn ${draftSkinConfig.animType === 'blink' ? 'btn-primary' : 'btn-outline-primary'}" onclick="draftSkinConfig.animType='blink';renderCreateSkinControls();renderCreateSkinPreview();">Nhấp nháy</button>
                    <button type="button" class="btn ${draftSkinConfig.animType === 'none' ? 'btn-secondary' : 'btn-outline-secondary'}" onclick="draftSkinConfig.animType='none';renderCreateSkinControls();renderCreateSkinPreview();">Tĩnh</button>
                </div>
            </div>
            <div class="row g-2">
                <div class="col-6">
                    <label class="form-label small fw-semibold text-secondary mb-1">Tốc độ (giây)</label>
                    <input type="number" step="0.5" min="0.5" max="15" class="form-control form-control-sm" value="${draftSkinConfig.animSpeed || 3}" oninput="draftSkinConfig.animSpeed=Number(this.value)||3;renderCreateSkinPreview();">
                </div>
                <div class="col-6 d-flex flex-wrap align-items-center gap-2 pt-3">
                    ${['fire', 'smoke', 'sparkle', 'glow'].map(fx => {
                        const label = fx === 'fire' ? 'Lửa' : fx === 'smoke' ? 'Khói' : fx === 'sparkle' ? 'Lấp lánh' : 'Phát sáng';
                        const checked = effects.includes(fx) ? 'checked' : '';
                        return `<label class="form-check form-check-inline small m-0"><input type="checkbox" class="form-check-input" ${checked} onchange="toggleDraftEffect('${fx}')"> ${label}</label>`;
                    }).join('')}
                </div>
            </div>
        </div>
    `;

    let extraHtml = '';
    if (draftSkinCategory === 'khung') {
        extraHtml = `
            <div class="row g-2">
                <div class="col-6">
                    <label class="form-label small fw-semibold text-secondary mb-1">Dáng khung</label>
                    <select class="form-select form-select-sm" onchange="draftSkinConfig.shape=this.value;renderCreateSkinPreview();">
                        <option value="circle" ${draftSkinConfig.shape === 'circle' ? 'selected' : ''}>Tròn</option>
                        <option value="square" ${draftSkinConfig.shape === 'square' ? 'selected' : ''}>Vuông</option>
                    </select>
                </div>
                <div class="col-6">
                    <label class="form-label small fw-semibold text-secondary mb-1">Độ dày viền (px)</label>
                    <input type="number" min="1" max="10" class="form-control form-control-sm" value="${draftSkinConfig.borderWidth || 4}" oninput="draftSkinConfig.borderWidth=Number(this.value)||4;renderCreateSkinPreview();">
                </div>
            </div>
        `;
    } else if (draftSkinCategory === 'ho') {
        extraHtml = `
            <div class="row g-2">
                <div class="col-4">
                    <label class="form-label small fw-semibold text-secondary mb-1">Viền (px)</label>
                    <input type="number" min="0" max="10" class="form-control form-control-sm" value="${draftSkinConfig.borderWidth || 3}" oninput="draftSkinConfig.borderWidth=Number(this.value)||0;renderCreateSkinPreview();">
                </div>
                <div class="col-4">
                    <label class="form-label small fw-semibold text-secondary mb-1">Trong suốt</label>
                    <input type="number" step="0.05" min="0.45" max="1" class="form-control form-control-sm" value="${draftSkinConfig.opacity ?? 0.96}" oninput="draftSkinConfig.opacity=Number(this.value)||0.96;renderCreateSkinPreview();">
                </div>
                <div class="col-4">
                    <label class="form-label small fw-semibold text-secondary mb-1">Độ mờ (px)</label>
                    <input type="number" min="0" max="24" class="form-control form-control-sm" value="${draftSkinConfig.blur ?? 8}" oninput="draftSkinConfig.blur=Number(this.value)||0;renderCreateSkinPreview();">
                </div>
            </div>
        `;
    } else {
        extraHtml = `
            <div class="row g-2">
                <div class="col-12">
                    <label class="form-label small fw-semibold text-secondary mb-1">Link Google Font (tùy chọn)</label>
                    <input type="url" class="form-control form-control-sm" placeholder="https://fonts.googleapis.com/css2?family=..." value="${draftSkinConfig.fontUrl || ''}" oninput="draftSkinConfig.fontUrl=this.value.trim();renderCreateSkinPreview();">
                </div>
                <div class="col-4">
                    <label class="form-label small fw-semibold text-secondary mb-1">Độ dày chữ</label>
                    <input type="number" min="300" max="900" step="100" class="form-control form-control-sm" value="${draftSkinConfig.fontWeight || 800}" oninput="draftSkinConfig.fontWeight=Number(this.value)||800;renderCreateSkinPreview();">
                </div>
                <div class="col-4">
                    <label class="form-label small fw-semibold text-secondary mb-1">Viền chữ (px)</label>
                    <input type="number" min="0" max="4" step="0.5" class="form-control form-control-sm" value="${draftSkinConfig.strokeWidth || 0}" oninput="draftSkinConfig.strokeWidth=Number(this.value)||0;renderCreateSkinPreview();">
                </div>
                <div class="col-4 d-flex align-items-end">
                    <label class="form-check small mb-1"><input type="checkbox" class="form-check-input" ${draftSkinConfig.italic ? 'checked' : ''} onchange="draftSkinConfig.italic=this.checked;renderCreateSkinPreview();"> Nghiêng</label>
                </div>
            </div>
        `;
    }

    box.innerHTML = extraHtml + colorControlsHtml + animControlsHtml;
}

function renderCreateSkinPreview() {
    const el = document.getElementById('skin-live-preview');
    if (!el || !draftSkinConfig) return;

    if (draftSkinCategory === 'khung' && typeof renderAvatarFrameHtml === 'function') {
        el.innerHTML = renderAvatarFrameHtml('MTC', draftSkinConfig, 76);
    } else if (draftSkinCategory === 'ho' && typeof renderProfileCardWrapStart === 'function') {
        el.innerHTML = `<div class="w-100">${renderProfileCardWrapStart(draftSkinConfig)}<div class="p-3 fw-bold">Xem trước thẻ hồ sơ MTC</div>${renderProfileCardWrapEnd(draftSkinConfig)}</div>`;
    } else if (typeof renderStyledNameHtml === 'function') {
        el.innerHTML = renderStyledNameHtml('Minh Thành Cube', draftSkinConfig);
    }
}