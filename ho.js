// ==================== MODULE: THẺ HỒ SƠ (ho.js) ====================

function renderProfileCardWrapStart(cfg) {
    if (!cfg) return `<div class="member-card">`;
    const borderW = Math.max(0, Math.min(10, Number(cfg.borderWidth) || 3));
    const bg = buildGradientCss(cfg);
    const opacity = Math.max(0.45, Math.min(1, Number(cfg.opacity !== undefined ? cfg.opacity : 0.96)));
    const blur = Math.max(0, Math.min(24, Number(cfg.blur) || 0));
    const { classStr, styleStr } = getAnimClassesAndStyle(cfg, 'card');

    return `
        <div class="mtc-skin-card-outer ${classStr}" style="padding:${borderW}px;border-radius:20px;${styleStr}">
            <div class="mtc-skin-card-ring" style="background:${bg};"></div>
            <div class="mtc-skin-card-inner" style="border-radius:${Math.max(8, 20 - borderW)}px;background:rgba(255,255,255,${opacity});backdrop-filter:blur(${blur}px);-webkit-backdrop-filter:blur(${blur}px);">
    `;
}

function renderProfileCardWrapEnd(cfg) {
    if (!cfg) return `</div>`;
    return `</div></div>`;
}

function getDefaultHoConfig() {
    return {
        borderWidth: 3,
        colorType: 'gradient',
        gradientMode: 'linear',
        angle: 135,
        colors: ['#38bdf8', '#6366f1', '#ec4899'],
        animType: 'slide',
        animSpeed: 4,
        effects: ['glow', 'sparkle'],
        opacity: 0.96,
        blur: 8
    };
}