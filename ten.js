// ==================== MODULE: CHỮ TÊN (ten.js) ====================
const loadedSkinFonts = new Set();

function ensureSkinFontLoaded(fontUrl) {
    if (!fontUrl || !fontUrl.startsWith('http') || loadedSkinFonts.has(fontUrl)) return;
    loadedSkinFonts.add(fontUrl);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = fontUrl;
    document.head.appendChild(link);
}

function extractFontFamilyFromUrl(url) {
    if (!url) return '';
    try {
        const m = url.match(/family=([^:&]+)/i);
        if (m && m[1]) return decodeURIComponent(m[1]).replace(/\+/g, ' ');
    } catch (e) {}
    return '';
}

function renderStyledNameHtml(nameText, cfg) {
    const safeName = String(nameText || 'MTC');
    if (!cfg) return `<span class="fw-bold text-truncate">${safeName}</span>`;

    if (cfg.fontUrl) ensureSkinFontLoaded(cfg.fontUrl);
    const family = cfg.fontFamily || extractFontFamilyFromUrl(cfg.fontUrl);
    const fontWeight = Number(cfg.fontWeight) || 800;
    const isItalic = cfg.italic ? 'italic' : 'normal';
    const strokeW = Math.max(0, Math.min(4, Number(cfg.strokeWidth) || 0));
    const strokeColor = (Array.isArray(cfg.strokeColors) && cfg.strokeColors[0]) || '#000000';
    const fillBg = buildGradientCss({
        colorType: cfg.colorType,
        gradientMode: cfg.gradientMode,
        angle: cfg.angle,
        colors: cfg.colors
    });
    const { classStr, styleStr } = getAnimClassesAndStyle(cfg, 'text');

    const textStyles = [
        family ? `font-family:'${family}', sans-serif;` : '',
        `font-weight:${fontWeight};`,
        `font-style:${isItalic};`,
        'background-color:transparent;',
        strokeW > 0 ? `-webkit-text-stroke:${strokeW}px ${strokeColor};` : '',
        cfg.colorType === 'solid'
            ? `color:${(cfg.colors && cfg.colors[0]) || '#1f2937'};`
            : `background:${fillBg};-webkit-background-clip:text;background-clip:text;color:transparent;background-size:280% 280%;`,
        styleStr
    ].join('');

    return `<span class="mtc-skin-name ${classStr}" style="${textStyles}">${safeName}</span>`;
}

function getDefaultTenConfig() {
    return {
        colorType: 'gradient',
        gradientMode: 'linear',
        angle: 90,
        colors: ['#ff3b30', '#ff9500', '#007aff'],
        animType: 'slide',
        animSpeed: 3,
        effects: ['glow'],
        fontUrl: '',
        fontFamily: '',
        fontWeight: 800,
        italic: false,
        strokeWidth: 0,
        strokeColors: ['#000000']
    };
}