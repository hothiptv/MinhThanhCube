// ==================== FIREBASE CONFIG ====================
const firebaseConfig = {
    apiKey: "AIzaSyDWqOJY4l7dQLHWBJ_bIl80T5ti3OLWjxY",
    authDomain: "game-3a032.firebaseapp.com",
    projectId: "game-3a032",
    storageBucket: "game-3a032.firebasestorage.app",
    messagingSenderId: "270199533204",
    appId: "1:270199533204:web:9ca8174f3b6de485af4e81",
    measurementId: "G-71R8L04KN4"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
try { firebase.analytics(); } catch (e) {}
const appDataRef = db.collection('mtc_app').doc('shared_state');

// ==================== CONSTANTS & DEFAULTS ====================
const DEFAULT_LOGO_URL = 'https://raw.githubusercontent.com/hothiptv/Ancall/refs/heads/main/img/The%CC%82m%20tie%CC%82u%20%C4%91e%CC%82%CC%80.png';
const DEFAULT_LOGO_SVG = `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" rx="16" fill="#e8f0fe"/><path d="M18 46L32 18L46 46H18Z" stroke="#1a73e8" stroke-width="4" stroke-linejoin="round"/><circle cx="32" cy="36" r="5" fill="#f9ab00"/></svg>`;
const AUTH_STORAGE_KEY = 'mtc_auth_session_v2';

let isSyncingFromCloud = false;

function getDefaultData() {
    return {
        settings: {
            description: 'Hệ thống giải đấu Rubik chính thức của cộng đồng Minh Thành Cube (MTC).',
            news: 'Chào mừng bạn đến với giải đấu Rubik Minh Thành Cube (MTC). Theo dõi trận đấu, bình chọn địa điểm và cập nhật thành tích trực tiếp từ Firebase.',
            logoUrl: DEFAULT_LOGO_URL
        },
        members: [
            {
                id: 'u-admin-mtc',
                name: 'Admin MTC',
                username: 'admin_mtc',
                password: '123',
                role: 'admin',
                points: 100,
                wins: 1,
                losses: 0,
                bio: 'Quản trị viên Giải Đấu Minh Thành Cube.',
                socials: ['', '', '']
            }
        ],
        tournaments: [
            {
                id: 't-mtc-2026',
                name: 'MTC Open 2026',
                date: '2026-12-30',
                endDate: '2026-12-31',
                events: '3x3, 2x2',
                status: 'upcoming',
                participants: ['u-admin-mtc'],
                referees: ['u-admin-mtc'],
                locations: [
                    { id: 'loc-1', name: 'Minh Thành Cube Cafe', votes: ['u-admin-mtc'] },
                    { id: 'loc-2', name: 'Nhà Văn Hóa Trung Tâm', votes: [] }
                ]
            }
        ],
        notifications: [
            {
                id: 'n-welcome',
                text: 'Chào mừng bạn đến với Giải Đấu Minh Thành Cube (MTC)!',
                time: 'Hôm nay',
                read: false
            }
        ]
    };
}

function loadSession() {
    try {
        const raw = localStorage.getItem(AUTH_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function saveSession(user) {
    try {
        if (!user) {
            localStorage.removeItem(AUTH_STORAGE_KEY);
            return;
        }
        const safeUser = { ...user };
        delete safeUser.password;
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(safeUser));
    } catch (e) {}
}

const defaults = getDefaultData();
const state = {
    currentUser: loadSession(),
    settings: defaults.settings,
    members: defaults.members,
    tournaments: defaults.tournaments,
    notifications: defaults.notifications
};

function getCurrentLogoUrl() {
    return (state.settings && state.settings.logoUrl) ? state.settings.logoUrl : DEFAULT_LOGO_URL;
}

function applyAllLogos(root = document) {
    const url = getCurrentLogoUrl();
    root.querySelectorAll('img[data-mtc-logo]').forEach(img => {
        img.src = url;
        img.onerror = () => { img.outerHTML = DEFAULT_LOGO_SVG; };
    });
}

function saveToFirebase() {
    if (state.currentUser) {
        const latest = state.members.find(m => m.id === state.currentUser.id);
        if (latest) {
            state.currentUser = { ...latest };
            saveSession(state.currentUser);
        }
    }
    if (isSyncingFromCloud) return;
    appDataRef.set({
        settings: state.settings,
        members: state.members,
        tournaments: state.tournaments,
        notifications: state.notifications,
        updatedAt: Date.now()
    }, { merge: true }).catch(err => console.warn('Firebase save error:', err));
}

function startFirebaseSync() {
    appDataRef.onSnapshot((doc) => {
        isSyncingFromCloud = true;
        try {
            if (!doc.exists) {
                appDataRef.set(getDefaultData()).catch(() => {});
                return;
            }
            const data = doc.data() || {};
            if (data.settings) state.settings = { ...getDefaultData().settings, ...data.settings };
            if (Array.isArray(data.members) && data.members.length > 0) state.members = data.members;
            if (Array.isArray(data.tournaments)) state.tournaments = data.tournaments;
            if (Array.isArray(data.notifications)) state.notifications = data.notifications;

            if (state.currentUser) {
                const matched = state.members.find(m => m.id === state.currentUser.id);
                if (matched) {
                    state.currentUser = { ...matched };
                    saveSession(state.currentUser);
                }
            }
            applyAllLogos();
            if (typeof currentPage !== 'undefined' && currentPage === 'home.html' && typeof renderHome === 'function') {
                renderHome();
            }
        } finally {
            isSyncingFromCloud = false;
        }
    }, err => console.warn('Firebase listen error:', err));
}