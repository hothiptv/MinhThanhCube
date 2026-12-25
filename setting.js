function bindSettingEvents() {
    const u = state.currentUser;
    if (!u) return;
    const member = state.members.find(m => m.id === u.id) || u;

    const nameEl = document.getElementById('set-display-name');
    const avatarEl = document.getElementById('set-avatar-url');
    const previewEl = document.getElementById('set-avatar-preview');
    const bioEl = document.getElementById('set-bio');
    const notifToggle = document.getElementById('set-notif-enabled');

    if (nameEl) nameEl.value = member.name || '';
    if (avatarEl) avatarEl.value = member.avatarUrl || '';
    if (bioEl) bioEl.value = member.bio || '';
    if (notifToggle) notifToggle.checked = member.notifEnabled !== false;

    const s1 = document.getElementById('set-social-1');
    const s2 = document.getElementById('set-social-2');
    const s3 = document.getElementById('set-social-3');
    if (s1) s1.value = (member.socials && member.socials[0]) || '';
    if (s2) s2.value = (member.socials && member.socials[1]) || '';
    if (s3) s3.value = (member.socials && member.socials[2]) || '';

    if (previewEl) {
        if (member.avatarUrl) {
            previewEl.innerHTML = `<img src="${member.avatarUrl}" class="avatar-img" onerror="this.parentElement.textContent='${(member.name || 'M').charAt(0).toUpperCase()}'">`;
        } else {
            previewEl.textContent = (member.name || 'M').charAt(0).toUpperCase();
        }
    }

    const form = document.getElementById('setting-profile-form');
    if (form && !form.dataset.bound) {
        form.dataset.bound = '1';
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const newName = document.getElementById('set-display-name').value.trim().replace(/\s+/g, ' ');
            const newAvatar = document.getElementById('set-avatar-url').value.trim();
            const newBio = document.getElementById('set-bio').value.trim();
            const socials = [
                document.getElementById('set-social-1').value.trim(),
                document.getElementById('set-social-2').value.trim(),
                document.getElementById('set-social-3').value.trim()
            ];

            if (typeof isValidFullName === 'function' && !isValidFullName(newName)) {
                showToast('Tên hiển thị phải chuẩn (ít nhất 2 từ, không lặp chữ)!', true);
                return;
            }
            if (state.members.some(m => m.id !== u.id && (m.name || '').trim().toLowerCase() === newName.toLowerCase())) {
                showToast('Tên hiển thị này đã trùng với thành viên khác!', true);
                return;
            }

            const target = state.members.find(m => m.id === u.id);
            if (target) {
                target.name = newName;
                target.avatarUrl = newAvatar;
                target.bio = newBio;
                target.socials = socials;
            }
            state.currentUser.name = newName;
            state.currentUser.avatarUrl = newAvatar;
            state.currentUser.bio = newBio;
            state.currentUser.socials = socials;

            saveSession(state.currentUser);
            saveToFirebase();
            renderHome();
            bindSettingEvents();
            showToast('Đã lưu cài đặt hồ sơ!');
        });
    }
}

function toggleNotificationSetting(enabled) {
    const u = state.currentUser;
    if (!u) return;
    const target = state.members.find(m => m.id === u.id);
    if (target) target.notifEnabled = enabled;
    state.currentUser.notifEnabled = enabled;
    saveSession(state.currentUser);
    saveToFirebase();

    const dot = document.getElementById('notif-dot');
    if (dot) {
        if (!enabled) dot.classList.add('d-none');
        else dot.classList.toggle('d-none', !state.notifications.some(n => !n.read));
    }
    showToast(enabled ? 'Đã bật thông báo' : 'Đã tắt thông báo');
}

function openReportDialog(contextText = 'Báo cáo sai sót') {
    const desc = prompt(`${contextText}\nNhập mô tả chi tiết gửi cho Admin:`);
    if (!desc || !desc.trim()) return;
    const u = state.currentUser;
    state.notifications.unshift({
        id: 'n-rep-' + Date.now(),
        text: `🚩 [BÁO CÁO] Từ ${u ? u.name : 'Thành viên'} (${contextText}): ${desc.trim()}`,
        time: new Date().toLocaleString('vi-VN'),
        read: false,
        type: 'report'
    });
    saveToFirebase();
    showToast('Đã gửi báo cáo tới Admin!');
}