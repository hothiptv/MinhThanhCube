// ==================== MODULE: KHUNG ĐẠI DIỆN (khung.js) ====================

function buildGradientCss(cfg) {
    const colors = Array.isArray(cfg.colors) && cfg.colors.length > 0 ? cfg.colors : ['#1a73e8', '#af52de'];
    if (cfg.colorType === 'solid' || colors.length === 1) {
        return colors[0];
    }
    const mode = cfg.gradientMode || 'linear';
    const angle = Number(cfg.angle) || 90;
    const stops = colors.join(', ');
    if (mode === 'radial') return `radial-gradient(circle, ${stops})`;
    if (mode === 'conic') return `conic-gradient(from ${angle}deg, ${stops}, ${colors[0]})`;
    return `linear-gradient(${angle}deg, ${stops})`;
}

function getAnimClassesAndStyle(cfg, prefix = 'skin') {
    const classes = [];
    const styles = [];
    const speed = Math.max(0.5, Number(cfg.animSpeed) || 3);

    if (cfg.animType === 'spin') classes.push(`${prefix}-anim-spin`);
    else if (cfg.animType === 'slide') classes.push(`${prefix}-anim-slide`);
    else if (cfg.animType === 'blink') classes.push(`${prefix}-anim-blink`);

    styles.push(`--skin-speed:${speed}s;`);

    const fx = Array.isArray(cfg.effects) ? cfg.effects : [];
    if (fx.includes('fire')) classes.push('skin-fx-fire');
    if (fx.includes('smoke')) classes.push('skin-fx-smoke');
    if (fx.includes('sparkle')) classes.push('skin-fx-sparkle');
    if (fx.includes('glow')) classes.push('skin-fx-glow');

    return { classStr: classes.join(' '), styleStr: styles.join('') };
}

function renderAvatarFrameHtml(avatarContent, cfg, sizePx = 56) {
    if (!cfg) {
        return `<div class="member-avatar-sm overflow-hidden" style="width:${sizePx}px;height:${sizePx}px;">${avatarContent}</div>`;
    }
    const radius = cfg.shape === 'square' ? '14px' : '50%';
    const borderW = Math.max(2, Math.min(8, Number(cfg.borderWidth) || 3));
    const bg = buildGradientCss(cfg);
    const { classStr, styleStr } = getAnimClassesAndStyle(cfg, 'frame');
    const innerRadius = cfg.shape === 'square' ? `${Math.max(6, 14 - borderW)}px` : '50%';

    return `
        <div class="mtc-skin-frame-shell ${classStr}" style="width:${sizePx}px;height:${sizePx}px;border-radius:${radius};${styleStr}">
            <div class="mtc-skin-frame" style="border-radius:${radius};padding:${borderW}px;">
                <div class="mtc-skin-frame-ring" style="background:${bg};"></div>
                <div class="mtc-skin-frame-inner" style="border-radius:${innerRadius};">
                    ${avatarContent}
                </div>
            </div>
        </div>
    `;
}

function getDefaultKhungConfig() {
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