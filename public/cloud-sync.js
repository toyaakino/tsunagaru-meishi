import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  terminate, clearIndexedDbPersistence,
  collection, doc, setDoc, addDoc, updateDoc, deleteDoc,
  query, where, onSnapshot, getDoc
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';

const OperationType = {
  CREATE: 'create', UPDATE: 'update', DELETE: 'delete',
  LIST: 'list', GET: 'get', WRITE: 'write'
};

let auth = null;
let db = null;

const cloud = {
  user: null,
  profile: null,
  connections: [],
  matchedUsers: [],
  introIncoming: [],
  introOutgoing: [],
  teams: [],
  selectedFriendUid: null,
  friendMapData: null,
  selectedTeamId: null,
  teamMapData: null,
  pendingIntroTarget: null,
  shareTab: 'friends',
  unsubs: []
};

const DEMO_PUBLIC_MAPS = {
  c_sato: {
    demoId: 'demo_c_sato',
    cardId: 'c_sato',
    email: 'k.sato@mirai-arch.jp',
    profile: {
      uid: 'demo_c_sato',
      displayName: '佐藤 健一',
      company: 'みらい一級建築士事務所',
      title: '代表取締役',
      mapVisibility: 'cards_auto',
      isDemo: true
    },
    nodes: [
      {
        id: 'demo_sato_1',
        ownerId: 'demo_c_sato',
        ownerName: '佐藤 健一',
        shareLevel: 'public_ok',
        roleLabel: '商業施設デベロッパー',
        relationLabel: '取引先',
        event: '渋谷経営者交流会',
        displayName: '中村 拓也',
        company: 'メトロポリタン開発株式会社',
        title: '開発事業部長',
        memoPublic: '都内の商業施設リニューアル案件を多数担当。紹介歓迎とのこと！'
      },
      {
        id: 'demo_sato_2',
        ownerId: 'demo_c_sato',
        ownerName: '佐藤 健一',
        shareLevel: 'silhouette',
        roleLabel: 'メガバンク法人融資担当',
        relationLabel: '銀行担当',
        event: '',
        displayName: '',
        company: '',
        title: '',
        memoPublic: '建設・不動産向けの設備投資融資に強い担当者です。'
      },
      {
        id: 'demo_sato_3',
        ownerId: 'demo_c_sato',
        ownerName: '佐藤 健一',
        shareLevel: 'public_ok',
        roleLabel: '空間デザイナー',
        relationLabel: '紹介',
        event: '建築デザインフォーラム',
        displayName: '小林 凛',
        company: 'アトリエ・リンク合同会社',
        title: 'クリエイティブディレクター',
        memoPublic: 'カフェ・オフィス内装が得意。予算感の相談もしやすい方です。'
      },
      {
        id: 'demo_sato_4',
        ownerId: 'demo_c_sato',
        ownerName: '佐藤 健一',
        shareLevel: 'silhouette',
        roleLabel: '不動産専門の税理士',
        relationLabel: '士業',
        event: '',
        displayName: '',
        company: '',
        title: '',
        memoPublic: '事業承継や資産管理法人の相談に定評があります。'
      }
    ]
  },
  c_takahashi: {
    demoId: 'demo_c_takahashi',
    cardId: 'c_takahashi',
    email: 'm.takahashi@k-interior.co.jp',
    profile: {
      uid: 'demo_c_takahashi',
      displayName: '高橋 美咲',
      company: '株式会社クリエイト内装',
      title: '営業部 課長',
      mapVisibility: 'cards_auto',
      isDemo: true
    },
    nodes: [
      {
        id: 'demo_takahashi_1',
        ownerId: 'demo_c_takahashi',
        ownerName: '高橋 美咲',
        shareLevel: 'public_ok',
        roleLabel: '飲食店オーナー',
        relationLabel: '取引先',
        event: '表参道ビジネス会',
        displayName: '藤田 亮太',
        company: '株式会社ルミエールダイニング',
        title: '代表',
        memoPublic: '都内でビストロを4店舗展開中。新規出店のコラボ先を探しています。'
      },
      {
        id: 'demo_takahashi_2',
        ownerId: 'demo_c_takahashi',
        ownerName: '高橋 美咲',
        shareLevel: 'silhouette',
        roleLabel: '補助金申請に強い行政書士',
        relationLabel: '士業',
        event: '',
        displayName: '',
        company: '',
        title: '',
        memoPublic: '店舗改装・IT導入系の補助金採択実績が豊富です。'
      },
      {
        id: 'demo_takahashi_3',
        ownerId: 'demo_c_takahashi',
        ownerName: '高橋 美咲',
        shareLevel: 'silhouette',
        roleLabel: 'SNS集客コンサルタント',
        relationLabel: '紹介',
        event: '',
        displayName: '',
        company: '',
        title: '',
        memoPublic: 'Instagram・TikTokの店舗集客が得意なパートナー。'
      }
    ]
  }
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => new Date().toISOString().slice(0, 10);
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const genInviteCode = (prefix = 'LC') => {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let body = '';
  for (let i = 0; i < 10; i++) body += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  return `${prefix}-${body}`;
};
const toast = (msg) => window.LinkCardApp?.showToast?.(msg);

let quotaToastShown = false;
function isQuotaError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return code === 'resource-exhausted' || msg.includes('quota') || msg.includes('resource_exhausted') || msg.includes('resource-exhausted');
}

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  if (isQuotaError(error)) {
    cloud.quotaExceeded = true;
    if (!quotaToastShown) {
      quotaToastShown = true;
      toast('本日のクラウド同期上限に達しています（端末保存・AI読取はそのまま使えます）');
    }
    return;
  }
  toast('クラウド同期でエラーが発生しました');
}

function checkLocalhostGuard() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return false;
  }
  const link = document.getElementById('auth-fallback-link');
  if (link) link.href = standaloneUrl.toString();
  if (window.self !== window.top) {
    document.getElementById('auth-fallback-banner')?.classList.remove('hidden');
  }
  return true;
}

async function signInWithGoogle() {
  if (!checkLocalhostGuard() || !auth) return null;
  try {
    const res = await signInWithPopup(auth, new GoogleAuthProvider());
    document.getElementById('auth-fallback-banner')?.classList.add('hidden');
    toast(`${res.user.displayName || 'ユーザー'}としてログインしました`);
    return res.user;
  } catch (err) {
    console.error('Google Sign-In error:', err);
    const code = err?.code || '';
    const isMobileUA = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    if (code === 'auth/popup-blocked' && isMobileUA) {
      try {
        toast('ログイン画面へ移動します...');
        await signInWithRedirect(auth, new GoogleAuthProvider());
        return null;
      } catch (redirErr) {
        console.error('Google Redirect Sign-In error:', redirErr);
      }
    }
    if (['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/unauthorized-domain'].includes(code)) {
      const msg = document.getElementById('auth-fallback-msg');
      if (msg) {
        msg.textContent = code === 'auth/unauthorized-domain'
          ? 'ドメイン反映中（最大60秒）の可能性があります。少し待って再読み込みするか、ブラウザで開いてログインしてください。'
          : 'ポップアップがブロックされました。下のボタンからブラウザの新しいタブで開いてログインしてください。';
      }
      document.getElementById('auth-fallback-banner')?.classList.remove('hidden');
    }
    toast('ログインを完了できませんでした');
    return null;
  }
}

async function ensureSignedIn() {
  if (auth?.currentUser) return auth.currentUser;
  return await signInWithGoogle();
}

async function apiFetch(url, options = {}) {
  const user = await ensureSignedIn();
  if (!user) throw new Error('ログインが必要です');
  const token = await user.getIdToken();
  const resp = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || `HTTP ${resp.status}`);
    err.status = resp.status;
    err.retryAfterSec = Number(data.retryAfterSec || resp.headers.get('retry-after') || 0) || 0;
    throw err;
  }
  return data;
}

function clearSubscriptions() {
  cloud.unsubs.forEach((u) => { try { u(); } catch (_) {} });
  cloud.unsubs = [];
}

const CLOUD_PHOTO_MAX_CHARS = 140000;
const CLOUD_AVATAR_MAX_CHARS = 45000;
const backfilledPhotoIds = new Set();

// Differential sync metadata cache (cuts redundant getDoc / deleteDoc / unchanged writes)
const syncMeta = {
  uid: '',
  knownCloudCardIds: new Set(),
  knownSharedCardIds: new Set(),
  knownTeamCardKeys: new Set(),
  cardDigests: new Map(),
  knownCloudRelIds: new Set(),
  relDigests: new Map()
};
let syncMetaSaveTimer = null;

function syncMetaStorageKey(uid) {
  return `linkcard_sync_meta_${uid}`;
}

function loadSyncMeta(uid) {
  syncMeta.uid = uid || '';
  syncMeta.knownCloudCardIds.clear();
  syncMeta.knownSharedCardIds.clear();
  syncMeta.knownTeamCardKeys.clear();
  syncMeta.cardDigests.clear();
  syncMeta.knownCloudRelIds.clear();
  syncMeta.relDigests.clear();
  if (!uid) return;
  try {
    const raw = localStorage.getItem(syncMetaStorageKey(uid));
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.cards)) parsed.cards.forEach((id) => syncMeta.knownCloudCardIds.add(id));
    if (Array.isArray(parsed.shared)) parsed.shared.forEach((id) => syncMeta.knownSharedCardIds.add(id));
    if (Array.isArray(parsed.teams)) parsed.teams.forEach((k) => syncMeta.knownTeamCardKeys.add(k));
    if (parsed.cardDigests && typeof parsed.cardDigests === 'object') {
      Object.entries(parsed.cardDigests).forEach(([k, v]) => syncMeta.cardDigests.set(k, v));
    }
    if (Array.isArray(parsed.rels)) parsed.rels.forEach((id) => syncMeta.knownCloudRelIds.add(id));
    if (parsed.relDigests && typeof parsed.relDigests === 'object') {
      Object.entries(parsed.relDigests).forEach(([k, v]) => syncMeta.relDigests.set(k, v));
    }
  } catch (_) {}
}

function persistSyncMeta(uid = syncMeta.uid) {
  if (!uid) return;
  clearTimeout(syncMetaSaveTimer);
  syncMetaSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(syncMetaStorageKey(uid), JSON.stringify({
        cards: [...syncMeta.knownCloudCardIds],
        shared: [...syncMeta.knownSharedCardIds],
        teams: [...syncMeta.knownTeamCardKeys],
        cardDigests: Object.fromEntries(syncMeta.cardDigests),
        rels: [...syncMeta.knownCloudRelIds],
        relDigests: Object.fromEntries(syncMeta.relDigests)
      }));
    } catch (_) {}
  }, 400);
}

function resetSyncCache(uid = syncMeta.uid) {
  const prevUid = uid || syncMeta.uid;
  try {
    if (prevUid) localStorage.removeItem(syncMetaStorageKey(prevUid));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('linkcard_sync_meta_')) localStorage.removeItem(k);
    }
  } catch (_) {}
  loadSyncMeta('');
}

async function wipeFirestoreLocalCache() {
  clearSubscriptions();
  if (!db) return;
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch (_) {}
}

function strHashFast(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function imgSig(val) {
  const s = String(val || '');
  if (!s) return '0';
  return `${s.length}:${strHashFast(s.slice(0, 64) + s.slice(-64))}`;
}

function computeCardDigest(c) {
  if (!c) return '';
  const subs = (Array.isArray(c.subCards) ? c.subCards : []).slice(0, 10).map((sc) => [
    sc?.id || '', sc?.company || '', sc?.companyKana || '', sc?.branch || '',
    sc?.department || '', sc?.department2 || '', sc?.title || '', sc?.industry || '',
    sc?.qualifications || '', sc?.phone || '', sc?.mobile || '', sc?.fax || '',
    sc?.email || '', sc?.zip || '', sc?.address || '', sc?.url || '',
    sc?.event || '', sc?.memo || '', sc?.createdAt || '',
    imgSig(sc?.photo), imgSig(sc?.photoBack)
  ].join('^')).join('~');
  const cts = (Array.isArray(c.contacts) ? c.contacts : []).slice(0, 50)
    .map((ct) => `${ct?.id || ''}|${ct?.date || ''}|${ct?.type || ''}|${ct?.note || ''}|${ct?.place || ''}`).join('~');
  const crs = (Array.isArray(c.careers) ? c.careers : []).slice(0, 20)
    .map((cr) => `${cr?.id || ''}|${cr?.date || ''}|${cr?.company || ''}|${cr?.title || ''}`).join('~');
  return strHashFast([
    c.name || '', c.kana || '', (c.aliases || []).join(','),
    c.company || '', c.companyKana || '', c.branch || '', c.department || '', c.department2 || '',
    c.title || '', c.qualifications || '', c.industry || '',
    c.phone || '', c.mobile || '', c.fax || '', c.email || '', c.zip || '', c.address || '', c.url || '',
    c.event || '', c.memo || '', c.memoPublic || '',
    (c.roleTags || []).join(','), (c.traits || []).join(','), (c.specialties || []).join(','),
    c.warmth || '', c.authority || '', (c.myRels || []).join(','), c.myRelNote || '',
    c.favorite ? '1' : '0', c.shareLevel || 'private', (c.teamIds || []).join(','),
    c.createdAt || '', c.lastContactAt || '',
    imgSig(c.photo), imgSig(c.photoBack), imgSig(c.avatarPhoto),
    c.sns?.x || '', c.sns?.instagram || '', c.sns?.facebook || '', c.sns?.linkedin || '',
    c.conversation?.hobby || '', c.conversation?.hometown || '', c.conversation?.food || '', c.conversation?.gift || '',
    cts, crs, subs,
    (cloud.profile?.displayName || cloud.user?.displayName || '')
  ].join('\u0001'));
}

function computeRelDigest(r) {
  if (!r) return '';
  return strHashFast([
    r.fromId || '', r.toId || '', r.type || '', r.customLabel || r.label || '', r.note || '', r.isPlanned ? '1' : '0'
  ].join('\u0001'));
}

function isSafeImageDataUrl(val) {
  return typeof val === 'string' && (
    (val.startsWith('data:image/jpeg;base64,') && val.length > 23) ||
    (val.startsWith('data:image/png;base64,') && val.length > 22) ||
    (val.startsWith('data:image/webp;base64,') && val.length > 23)
  );
}

function compressDataUrlForCloud(dataUrl, maxDim = 800, maxChars = CLOUD_PHOTO_MAX_CHARS) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve('');
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const dims = [maxDim, Math.round(maxDim * 0.75), Math.round(maxDim * 0.55)];
        const qualities = [0.68, 0.54, 0.42, 0.30];
        let best = '';
        for (const dim of dims) {
          const scale = Math.min(1, dim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * scale));
          const h = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          for (const q of qualities) {
            const out = canvas.toDataURL('image/jpeg', q);
            best = out;
            if (out.length <= maxChars && isSafeImageDataUrl(out)) {
              resolve(out);
              return;
            }
          }
        }
        resolve(best.length <= maxChars && isSafeImageDataUrl(best) ? best : '');
      } catch (_) {
        resolve(dataUrl.length <= maxChars && isSafeImageDataUrl(dataUrl) ? dataUrl : '');
      }
    };
    img.onerror = () => {
      resolve(dataUrl.length <= maxChars && isSafeImageDataUrl(dataUrl) ? dataUrl : '');
    };
    img.src = dataUrl;
  });
}

async function buildFirestoreCardPayload(uid, c) {
  const TOTAL_PHOTO_BUDGET = 760000; // Keep total Firestore doc comfortably below 1 MiB limit
  const [photo, photoBack, avatarPhoto] = await Promise.all([
    compressDataUrlForCloud(c.photo, 800, CLOUD_PHOTO_MAX_CHARS),
    compressDataUrlForCloud(c.photoBack, 800, CLOUD_PHOTO_MAX_CHARS),
    compressDataUrlForCloud(c.avatarPhoto, 240, CLOUD_AVATAR_MAX_CHARS)
  ]);
  const safeContacts = (Array.isArray(c.contacts) ? c.contacts : []).slice(0, 50).map((ct) => ({
    id: String(ct?.id || '').slice(0, 64),
    date: String(ct?.date || todayStr()).slice(0, 20),
    type: String(ct?.type || '対面').slice(0, 30),
    note: String(ct?.note || '').slice(0, 300),
    place: String(ct?.place || '').slice(0, 80),
    auto: !!ct?.auto
  }));
  const safeCareers = (Array.isArray(c.careers) ? c.careers : []).slice(0, 20).map((cr) => ({
    id: String(cr?.id || '').slice(0, 64),
    date: String(cr?.date || todayStr()).slice(0, 20),
    company: String(cr?.company || '').slice(0, 120),
    title: String(cr?.title || '').slice(0, 80)
  }));
  const rawSubs = (Array.isArray(c.subCards) ? c.subCards : []).slice(0, 10);
  let usedPhotoChars = photo.length + photoBack.length + avatarPhoto.length;
  const subPhotoSlots = rawSubs.reduce((acc, sc) => acc + (sc?.photo ? 1 : 0) + (sc?.photoBack ? 1 : 0), 0);
  const remainingForSubs = Math.max(0, TOTAL_PHOTO_BUDGET - usedPhotoChars);
  const perSubBudget = subPhotoSlots > 0
    ? Math.max(16000, Math.min(55000, Math.floor(remainingForSubs / subPhotoSlots)))
    : 55000;
  const subPhotoMaxDim = perSubBudget < 26000 ? 440 : (perSubBudget < 40000 ? 520 : 600);
  const safeSubCards = [];
  for (const sc of rawSubs) {
    let sp = '';
    let spb = '';
    if (sc?.photo && usedPhotoChars + 8000 < TOTAL_PHOTO_BUDGET) {
      const lim = Math.min(perSubBudget, TOTAL_PHOTO_BUDGET - usedPhotoChars);
      sp = await compressDataUrlForCloud(sc.photo, subPhotoMaxDim, lim);
      usedPhotoChars += sp.length;
    }
    if (sc?.photoBack && usedPhotoChars + 8000 < TOTAL_PHOTO_BUDGET) {
      const lim = Math.min(perSubBudget, TOTAL_PHOTO_BUDGET - usedPhotoChars);
      spb = await compressDataUrlForCloud(sc.photoBack, subPhotoMaxDim, lim);
      usedPhotoChars += spb.length;
    }
    safeSubCards.push({
      id: String(sc?.id || '').slice(0, 64),
      company: String(sc?.company || '').slice(0, 120),
      companyKana: String(sc?.companyKana || '').slice(0, 120),
      branch: String(sc?.branch || '').slice(0, 80),
      department: String(sc?.department || '').slice(0, 80),
      department2: String(sc?.department2 || '').slice(0, 80),
      title: String(sc?.title || '').slice(0, 80),
      industry: String(sc?.industry || '').slice(0, 60),
      qualifications: String(sc?.qualifications || '').slice(0, 120),
      phone: String(sc?.phone || '').slice(0, 40),
      mobile: String(sc?.mobile || '').slice(0, 40),
      fax: String(sc?.fax || '').slice(0, 40),
      email: String(sc?.email || '').slice(0, 120),
      zip: String(sc?.zip || '').slice(0, 20),
      address: String(sc?.address || '').slice(0, 200),
      url: String(sc?.url || '').slice(0, 240),
      event: String(sc?.event || '').slice(0, 80),
      memo: String(sc?.memo || '').slice(0, 500),
      photo: sp,
      photoBack: spb,
      createdAt: String(sc?.createdAt || todayStr()).slice(0, 40)
    });
  }
  const safeSns = {
    x: String(c.sns?.x || '').slice(0, 240),
    instagram: String(c.sns?.instagram || '').slice(0, 240),
    facebook: String(c.sns?.facebook || '').slice(0, 240),
    linkedin: String(c.sns?.linkedin || '').slice(0, 240)
  };
  const safeConv = {
    hobby: String(c.conversation?.hobby || '').slice(0, 120),
    hometown: String(c.conversation?.hometown || '').slice(0, 120),
    food: String(c.conversation?.food || '').slice(0, 120),
    gift: String(c.conversation?.gift || '').slice(0, 120)
  };
  return {
    ownerId: uid,
    cardId: String(c.id || '').slice(0, 128),
    name: String(c.name || '名称未設定').slice(0, 80),
    kana: String(c.kana || '').slice(0, 80),
    aliases: (Array.isArray(c.aliases) ? c.aliases : []).slice(0, 10).map((s) => String(s).slice(0, 60)),
    company: String(c.company || '').slice(0, 120),
    companyKana: String(c.companyKana || '').slice(0, 120),
    branch: String(c.branch || '').slice(0, 80),
    department: String(c.department || '').slice(0, 80),
    department2: String(c.department2 || '').slice(0, 80),
    title: String(c.title || '').slice(0, 80),
    qualifications: String(c.qualifications || '').slice(0, 120),
    industry: String(c.industry || '').slice(0, 60),
    phone: String(c.phone || '').slice(0, 40),
    mobile: String(c.mobile || '').slice(0, 40),
    fax: String(c.fax || '').slice(0, 40),
    email: String(c.email || '').slice(0, 120),
    zip: String(c.zip || '').slice(0, 20),
    address: String(c.address || '').slice(0, 200),
    url: String(c.url || '').slice(0, 240),
    event: String(c.event || '').slice(0, 80),
    memo: String(c.memo || '').slice(0, 1000),
    memoPublic: String(c.memoPublic || '').slice(0, 240),
    roleTags: (Array.isArray(c.roleTags) ? c.roleTags : []).slice(0, 10).map((s) => String(s).slice(0, 40)),
    traits: (Array.isArray(c.traits) ? c.traits : []).slice(0, 15).map((s) => String(s).slice(0, 40)),
    specialties: (Array.isArray(c.specialties) ? c.specialties : []).slice(0, 8).map((s) => String(s).slice(0, 40)),
    warmth: ['hot', 'warm', 'cold'].includes(c.warmth) ? c.warmth : '',
    authority: ['exec', 'manager', 'staff'].includes(c.authority) ? c.authority : '',
    myRels: (Array.isArray(c.myRels) ? c.myRels : []).slice(0, 10).map((s) => String(s).slice(0, 40)),
    myRelNote: String(c.myRelNote || '').slice(0, 200),
    favorite: !!c.favorite,
    shareLevel: (c.shareLevel === 'silhouette' || c.shareLevel === 'public_ok') ? c.shareLevel : 'private',
    teamIds: (Array.isArray(c.teamIds) ? c.teamIds : []).slice(0, 20),
    photo,
    photoBack,
    avatarPhoto,
    contacts: safeContacts,
    careers: safeCareers,
    subCards: safeSubCards,
    sns: safeSns,
    conversation: safeConv,
    createdAt: String(c.createdAt || todayStr()).slice(0, 40),
    lastContactAt: String(c.lastContactAt || todayStr()).slice(0, 40)
  };
}

function cardDocIdFor(uid, localId) {
  return `${uid}_${localId}`;
}

function relDocIdFor(uid, localId) {
  return `${uid}_${localId}`;
}

function extractLocalId(docId, uid, explicitField) {
  if (explicitField) return explicitField;
  const prefix = `${uid}_`;
  return docId.startsWith(prefix) ? docId.slice(prefix.length) : docId;
}

async function syncCardToCloud(c, opts = {}) {
  if (!cloud.user || !db || !c?.id) return false;
  if (cloud.quotaExceeded) return false;
  const uid = cloud.user.uid;
  const digest = computeCardDigest(c);
  if (!opts.force && syncMeta.knownCloudCardIds.has(c.id) && syncMeta.cardDigests.get(c.id) === digest) {
    return 'skipped';
  }
  const docId = cardDocIdFor(uid, c.id);
  const cardRef = doc(db, 'cards', docId);
  const payload = await buildFirestoreCardPayload(uid, c);
  try {
    if (syncMeta.knownCloudCardIds.has(c.id)) {
      try {
        const { ownerId: _o, createdAt: _c, ...upd } = payload;
        await updateDoc(cardRef, upd);
      } catch (updErr) {
        if (updErr?.code === 'not-found') {
          await setDoc(cardRef, payload);
        } else {
          throw updErr;
        }
      }
    } else {
      try {
        await setDoc(cardRef, payload);
      } catch (setErr) {
        if (setErr?.code === 'permission-denied') {
          const { ownerId: _o, createdAt: _c, ...upd } = payload;
          await updateDoc(cardRef, upd);
        } else {
          throw setErr;
        }
      }
    }

    // Sync ① Silhouette / ② Public OK projection (delete ONLY if previously known to exist)
    const sharedRef = doc(db, 'sharedNodes', `${uid}_${c.id}`);
    if (payload.shareLevel === 'silhouette' || payload.shareLevel === 'public_ok') {
      const isSil = payload.shareLevel === 'silhouette';
      await setDoc(sharedRef, {
        ownerId: uid,
        ownerName: (cloud.profile?.displayName || cloud.user.displayName || 'ユーザー').slice(0, 80),
        cardId: c.id,
        shareLevel: payload.shareLevel,
        roleLabel: (() => {
          const base = payload.industry || payload.roleTags[0] || payload.title || 'ビジネスパートナー';
          const authLbl = payload.authority === 'exec' ? '社長・役員' : (payload.authority === 'manager' ? '責任者' : '');
          const spec = (payload.specialties || [])[0] || '';
          const extras = [authLbl, spec].filter(Boolean).join('・');
          return (extras ? `${base}（${extras}）` : base).slice(0, 60);
        })(),
        relationLabel: (payload.warmth === 'hot' ? '紹介できる' : (payload.myRels[0] || '繋がり')).slice(0, 40),
        event: payload.event.slice(0, 80),
        displayName: isSil ? '' : payload.name.slice(0, 80),
        company: isSil ? '' : payload.company.slice(0, 120),
        title: isSil ? '' : payload.title.slice(0, 80),
        memoPublic: payload.memoPublic.slice(0, 240),
        updatedAt: todayStr()
      });
      syncMeta.knownSharedCardIds.add(c.id);
    } else if (syncMeta.knownSharedCardIds.has(c.id)) {
      await deleteDoc(sharedRef).catch(() => {});
      syncMeta.knownSharedCardIds.delete(c.id);
    }

    // Sync ③ Team Merged Map cards (delete ONLY if previously known to exist)
    const selectedTeams = new Set(payload.teamIds || []);
    for (const t of cloud.teams) {
      const tcRef = doc(db, 'teamCards', `${t.id}_${uid}_${c.id}`);
      const tk = `${t.id}_${c.id}`;
      if (selectedTeams.has(t.id)) {
        await setDoc(tcRef, {
          teamId: t.id,
          ownerId: uid,
          ownerName: (cloud.profile?.displayName || cloud.user.displayName || 'メンバー').slice(0, 80),
          cardId: c.id,
          name: payload.name.slice(0, 80),
          company: payload.company.slice(0, 120),
          title: payload.title.slice(0, 80),
          roleLabel: (payload.industry || payload.roleTags[0] || '').slice(0, 60),
          relationLabel: (payload.myRels[0] || '繋がり').slice(0, 40),
          event: payload.event.slice(0, 80),
          memoPublic: payload.memoPublic.slice(0, 240),
          updatedAt: todayStr()
        });
        syncMeta.knownTeamCardKeys.add(tk);
      } else if (syncMeta.knownTeamCardKeys.has(tk)) {
        await deleteDoc(tcRef).catch(() => {});
        syncMeta.knownTeamCardKeys.delete(tk);
      }
    }
    syncMeta.knownCloudCardIds.add(c.id);
    syncMeta.cardDigests.set(c.id, digest);
    persistSyncMeta(uid);
    return true;
  } catch (err) {
    if (!opts.silent) handleFirestoreError(err, OperationType.WRITE, `cards/${docId}`);
    else console.error('syncCardToCloud error:', docId, err);
    return false;
  }
}

async function deleteCardFromCloud(c) {
  if (!cloud.user || !db || !c?.id) return;
  const uid = cloud.user.uid;
  try {
    await deleteDoc(doc(db, 'cards', cardDocIdFor(uid, c.id))).catch(() => {});
    if (syncMeta.knownSharedCardIds.has(c.id)) {
      await deleteDoc(doc(db, 'sharedNodes', `${uid}_${c.id}`)).catch(() => {});
    }
    for (const t of cloud.teams) {
      const tk = `${t.id}_${c.id}`;
      if (syncMeta.knownTeamCardKeys.has(tk)) {
        await deleteDoc(doc(db, 'teamCards', `${t.id}_${uid}_${c.id}`)).catch(() => {});
        syncMeta.knownTeamCardKeys.delete(tk);
      }
    }
    syncMeta.knownCloudCardIds.delete(c.id);
    syncMeta.cardDigests.delete(c.id);
    syncMeta.knownSharedCardIds.delete(c.id);
    persistSyncMeta(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cards/${c.id}`);
  }
}

async function syncRelationToCloud(r, opts = {}) {
  if (!cloud.user || !db || !r?.id || r.fromId === r.toId) return true;
  if (cloud.quotaExceeded) return false;
  const uid = cloud.user.uid;
  const digest = computeRelDigest(r);
  if (!opts.force && syncMeta.knownCloudRelIds.has(r.id) && syncMeta.relDigests.get(r.id) === digest) {
    return 'skipped';
  }
  const docId = relDocIdFor(uid, r.id);
  const relRef = doc(db, 'relations', docId);
  const payload = {
    ownerId: uid,
    relId: String(r.id).slice(0, 128),
    fromId: String(r.fromId).slice(0, 128),
    toId: String(r.toId).slice(0, 128),
    type: String(r.type || 'other').slice(0, 40),
    label: String(r.customLabel || r.type || '').slice(0, 40),
    note: String(r.note || '').slice(0, 240),
    isPlanned: !!r.isPlanned,
    createdAt: todayStr()
  };
  try {
    if (syncMeta.knownCloudRelIds.has(r.id)) {
      try {
        const { ownerId: _o, createdAt: _c, ...upd } = payload;
        await updateDoc(relRef, upd);
      } catch (updErr) {
        if (updErr?.code === 'not-found') await setDoc(relRef, payload);
        else throw updErr;
      }
    } else {
      try {
        await setDoc(relRef, payload);
      } catch (setErr) {
        if (setErr?.code === 'permission-denied') {
          const { ownerId: _o, createdAt: _c, ...upd } = payload;
          await updateDoc(relRef, upd);
        } else {
          throw setErr;
        }
      }
    }
    syncMeta.knownCloudRelIds.add(r.id);
    syncMeta.relDigests.set(r.id, digest);
    persistSyncMeta(uid);
    return true;
  } catch (err) {
    if (!opts.silent) handleFirestoreError(err, OperationType.WRITE, `relations/${docId}`);
    else console.error('syncRelationToCloud error:', docId, err);
    return false;
  }
}

async function deleteRelationFromCloud(relId) {
  if (!cloud.user || !db || !relId) return;
  const uid = cloud.user.uid;
  try {
    await deleteDoc(doc(db, 'relations', relDocIdFor(uid, relId))).catch(() => {});
    syncMeta.knownCloudRelIds.delete(relId);
    syncMeta.relDigests.delete(relId);
    persistSyncMeta(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `relations/${relId}`);
  }
}

function updateSyncStatus(stateStr) {
  const el = document.getElementById('cloud-sync-status');
  const menuEl = document.getElementById('menu-cloud-sync-status');
  if (!cloud.user) {
    el?.classList.add('hidden');
    if (menuEl) menuEl.textContent = '未ログイン（端末保存）';
    return;
  }
  el?.classList.remove('hidden');
  let txt = '';
  if (stateStr === 'syncing') {
    txt = '同期中…';
  } else if (stateStr === 'error') {
    txt = '一部未同期';
  } else {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    txt = `同期済 ${hh}:${mm}`;
  }
  if (el) el.textContent = txt;
  if (menuEl) menuEl.textContent = `クラウド${txt}`;
}

const DEMO_CARD_IDS = new Set(['c_sato', 'c_takahashi', 'c_suzuki', 'c_tanaka', 'c_yamamoto']);
const DEMO_REL_IDS = new Set(['r_1', 'r_2', 'r_3', 'r_4', 'r_5', 'r_6']);

async function runInChunks(items, chunkSize, fn) {
  let ok = 0, written = 0, skipped = 0, fail = 0;
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const res = await Promise.all(slice.map((item) => fn(item)));
    res.forEach((r) => {
      if (r === 'skipped') { ok++; skipped++; }
      else if (r) { ok++; written++; }
      else fail++;
    });
  }
  return { ok, written, skipped, fail };
}

async function syncAllLocalCardsToCloud() {
  const user = await ensureSignedIn();
  if (!user) return;
  cloud.quotaExceeded = false;
  quotaToastShown = false;
  const appState = window.LinkCardApp?.getState?.();
  if (!appState) return;
  updateSyncStatus('syncing');
  toast(`☁ ${appState.cards.length}枚の名刺を差分チェック＆高速同期中...`);
  const cardRes = await runInChunks(appState.cards, 5, (c) => syncCardToCloud(c, { silent: true }));
  const relRes = await runInChunks(appState.relations, 5, (r) => syncRelationToCloud(r, { silent: true }));
  if (cardRes.fail === 0 && relRes.fail === 0) {
    updateSyncStatus('synced');
    if (cardRes.written === 0 && relRes.written === 0) {
      toast(`☁ 全${cardRes.ok}枚の名刺はクラウドと最新状態です（変更なし）`);
    } else {
      toast(`☁ 名刺 ${cardRes.written}枚を更新同期しました（変更なし ${cardRes.skipped}枚スキップ）`);
    }
  } else {
    updateSyncStatus('error');
    toast(`☁ ${cardRes.written}枚を同期しました（一部エラー: 名刺${cardRes.fail}件 / 繋がり${relRes.fail}件）`);
  }
  await matchRegisteredCardsWithCloud();
}

async function ensureUserProfile(user) {
  const ref = doc(db, 'users', user.uid);
  const authEmail = String(user.email || '').trim().toLowerCase();
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const existingEmails = Array.isArray(data.emails) ? data.emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean) : [];
      const needEmailInit = authEmail && !existingEmails.includes(authEmail) && existingEmails.length < 5;
      const needVisInit = !data.mapVisibility;
      if (needEmailInit || needVisInit) {
        const nextEmails = needEmailInit ? [authEmail, ...existingEmails].slice(0, 5) : existingEmails;
        const nextVis = data.mapVisibility || 'cards_auto';
        await updateDoc(ref, { emails: nextEmails, mapVisibility: nextVis, updatedAt: todayStr() });
        cloud.profile = { id: snap.id, ...data, emails: nextEmails, mapVisibility: nextVis };
      } else {
        cloud.profile = { id: snap.id, ...data };
      }
    } else {
      const profile = {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'ユーザー').slice(0, 80),
        company: '',
        department: '',
        title: '',
        roleTags: [],
        inviteCode: genInviteCode('LC'),
        avatarUrl: (user.photoURL || '').slice(0, 500),
        bio: '',
        emails: authEmail ? [authEmail] : [],
        mapVisibility: 'friends_only',
        updatedAt: todayStr()
      };
      await setDoc(ref, profile);
      cloud.profile = { id: user.uid, ...profile };
    }
    renderCloudAuthUI();
  } catch (err) {
    if (!cloud.profile) {
      cloud.profile = {
        id: user.uid,
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'ユーザー').slice(0, 80),
        company: '',
        department: '',
        title: '',
        roleTags: [],
        inviteCode: '',
        avatarUrl: (user.photoURL || '').slice(0, 500),
        bio: '',
        emails: authEmail ? [authEmail] : [],
        mapVisibility: 'friends_only'
      };
    }
    renderCloudAuthUI();
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

let snapshotRefreshTimer = null;
function scheduleAppRefresh(app) {
  clearTimeout(snapshotRefreshTimer);
  snapshotRefreshTimer = setTimeout(() => {
    snapshotRefreshTimer = null;
    try {
      app.save(false);
      app.refreshAll();
    } catch (_) {}
  }, 180);
}

function attachListeners(user) {
  clearSubscriptions();
  const uid = user.uid;
  let cardsServerSyncedOnce = false;
  let relsServerSyncedOnce = false;

  // Merge cloud cards into Link×Card state (keep local high-res photos when present, otherwise use cloud compressed photos)
  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'cards'), where('ownerId', '==', uid)),
    (snap) => {
      const app = window.LinkCardApp;
      if (!app) return;
      const fromCache = !!snap.metadata?.fromCache;
      if (cardsServerSyncedOnce && !fromCache && snap.docChanges().length === 0) return;
      if (!fromCache) cardsServerSyncedOnce = true;
      const st = app.getState();
      const prevKnownCards = new Set(syncMeta.knownCloudCardIds);
      if (snap.empty) {
        if (!fromCache && prevKnownCards.size > 0) {
          st.cards = st.cards.filter((c) => !prevKnownCards.has(c.id));
          syncMeta.knownCloudCardIds.clear();
          syncMeta.knownSharedCardIds.clear();
          syncMeta.knownTeamCardKeys.clear();
          syncMeta.cardDigests.clear();
          persistSyncMeta(uid);
          scheduleAppRefresh(app);
        }
        return;
      }
      const localById = new Map(st.cards.map((c) => [c.id, c]));
      const needsPhotoBackfill = [];
      const mergedMap = new Map();
      snap.docs.forEach((d) => {
        const raw = d.data();
        const localId = extractLocalId(d.id, uid, raw.cardId);
        const remote = { ...raw, id: localId };
        const local = localById.get(localId);
        if (local && !backfilledPhotoIds.has(localId)) {
          const missingPhoto = (local.photo && !remote.photo)
            || (local.photoBack && !remote.photoBack)
            || (local.avatarPhoto && !remote.avatarPhoto);
          if (missingPhoto) {
            backfilledPhotoIds.add(localId);
            needsPhotoBackfill.push(local);
          }
        }
        const mergedCard = app.migrateCard({
          ...(local || {}),
          ...remote,
          aliases: Array.isArray(remote.aliases) ? remote.aliases : (local?.aliases || []),
          photo: local?.photo || remote.photo || '',
          photoBack: local?.photoBack || remote.photoBack || '',
          avatarPhoto: local?.avatarPhoto || remote.avatarPhoto || '',
          contacts: Array.isArray(remote.contacts) && remote.contacts.length ? remote.contacts : (local?.contacts || []),
          careers: Array.isArray(remote.careers) && remote.careers.length ? remote.careers : (local?.careers || []),
          subCards: Array.isArray(remote.subCards) && remote.subCards.length
            ? remote.subCards.map((rs) => {
                const ls = (local?.subCards || []).find((x) => x.id === rs.id);
                return { ...rs, photo: ls?.photo || rs.photo || '', photoBack: ls?.photoBack || rs.photoBack || '' };
              })
            : (local?.subCards || []),
          sns: { ...(local?.sns || {}), ...(remote.sns || {}) },
          conversation: { ...(local?.conversation || {}), ...(remote.conversation || {}) }
        });
        mergedMap.set(localId, mergedCard);
        syncMeta.knownCloudCardIds.add(localId);
        syncMeta.cardDigests.set(localId, computeCardDigest(mergedCard));
        if (mergedCard.shareLevel === 'silhouette' || mergedCard.shareLevel === 'public_ok') {
          syncMeta.knownSharedCardIds.add(localId);
        } else {
          syncMeta.knownSharedCardIds.delete(localId);
        }
        if (Array.isArray(mergedCard.teamIds)) {
          mergedCard.teamIds.forEach((tid) => syncMeta.knownTeamCardKeys.add(`${tid}_${localId}`));
        }
      });
      const merged = [...mergedMap.values()];
      const remoteIds = new Set(merged.map((c) => c.id));
      // When reading live server state, drop cards that were previously synced but removed on another device (prevents zombie resurrection)
      if (!fromCache) {
        for (const oldId of prevKnownCards) {
          if (!remoteIds.has(oldId)) {
            syncMeta.knownCloudCardIds.delete(oldId);
            syncMeta.cardDigests.delete(oldId);
            syncMeta.knownSharedCardIds.delete(oldId);
          }
        }
      }
      // On a fresh device signing into an existing cloud account, never merge placeholder demo cards/relations into real cloud cards
      const hasRealCloudCards = merged.some((c) => !DEMO_CARD_IDS.has(c.id));
      const localOnly = st.cards.filter((c) => {
        if (remoteIds.has(c.id)) return false;
        if (hasRealCloudCards && DEMO_CARD_IDS.has(c.id)) return false;
        if (!fromCache && prevKnownCards.has(c.id)) return false;
        return true;
      });
      st.cards = [...merged, ...localOnly];
      if (hasRealCloudCards && Array.isArray(st.relations) && st.relations.length) {
        st.relations = st.relations.filter((r) => {
          if (DEMO_REL_IDS.has(r.id) && !syncMeta.knownCloudRelIds.has(r.id)) return false;
          if ((DEMO_CARD_IDS.has(r.fromId) && !remoteIds.has(r.fromId)) || (DEMO_CARD_IDS.has(r.toId) && !remoteIds.has(r.toId))) return false;
          return true;
        });
      }
      persistSyncMeta(uid);
      scheduleAppRefresh(app);
      if (st.view === 'share') {
        scheduleMatchRegisteredCards();
      }
      if (needsPhotoBackfill.length && !cloud.quotaExceeded) {
        (async () => {
          await runInChunks(needsPhotoBackfill, 3, (card) => syncCardToCloud(card, { silent: true, force: true }));
        })();
      }
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'cards')
  ));

  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'relations'), where('ownerId', '==', uid)),
    (snap) => {
      const app = window.LinkCardApp;
      if (!app) return;
      const fromCache = !!snap.metadata?.fromCache;
      if (relsServerSyncedOnce && !fromCache && snap.docChanges().length === 0) return;
      if (!fromCache) relsServerSyncedOnce = true;
      const st = app.getState();
      const prevKnownRels = new Set(syncMeta.knownCloudRelIds);
      const hasRealCards = st.cards.some((c) => !DEMO_CARD_IDS.has(c.id));
      if (snap.empty) {
        let changed = false;
        if (!fromCache && prevKnownRels.size > 0) {
          st.relations = st.relations.filter((r) => !prevKnownRels.has(r.id));
          syncMeta.knownCloudRelIds.clear();
          syncMeta.relDigests.clear();
          changed = true;
        }
        if (hasRealCards && st.relations.some((r) => DEMO_REL_IDS.has(r.id))) {
          st.relations = st.relations.filter((r) => !DEMO_REL_IDS.has(r.id));
          changed = true;
        }
        if (changed) {
          persistSyncMeta(uid);
          scheduleAppRefresh(app);
        }
        return;
      }
      const relMap = new Map();
      snap.docs.forEach((d) => {
        const raw = d.data();
        const localId = extractLocalId(d.id, uid, raw.relId);
        const relObj = { ...raw, id: localId, customLabel: raw.label || '' };
        relMap.set(localId, relObj);
        syncMeta.knownCloudRelIds.add(localId);
        syncMeta.relDigests.set(localId, computeRelDigest(relObj));
      });
      const remoteRels = [...relMap.values()];
      const remoteIds = new Set(remoteRels.map((r) => r.id));
      if (!fromCache) {
        for (const oldId of prevKnownRels) {
          if (!remoteIds.has(oldId)) {
            syncMeta.knownCloudRelIds.delete(oldId);
            syncMeta.relDigests.delete(oldId);
          }
        }
      }
      const localOnly = st.relations.filter((r) => {
        if (remoteIds.has(r.id)) return false;
        if (hasRealCards && DEMO_REL_IDS.has(r.id)) return false;
        if (!fromCache && prevKnownRels.has(r.id)) return false;
        return true;
      });
      st.relations = [...remoteRels, ...localOnly];
      persistSyncMeta(uid);
      scheduleAppRefresh(app);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'relations')
  ));

  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'connections'), where('members', 'array-contains', user.uid)),
    (snap) => {
      cloud.connections = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderFriendsPanel();
      renderCloudBadges();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'connections')
  ));

  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'introRequests'), where('toUid', '==', user.uid)),
    (snap) => {
      cloud.introIncoming = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderFriendsPanel();
      renderCloudBadges();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'introRequests')
  ));

  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'introRequests'), where('fromUid', '==', user.uid)),
    (snap) => {
      cloud.introOutgoing = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderFriendsPanel();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'introRequests')
  ));

  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'teams'), where('memberIds', 'array-contains', user.uid)),
    (snap) => {
      cloud.teams = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderTeamsPanel();
      renderTeamCheckboxes();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'teams')
  ));
}

function renderCloudAuthUI() {
  const signedIn = !!cloud.user;
  document.getElementById('btn-cloud-signin')?.classList.toggle('hidden', signedIn);
  document.getElementById('btn-cloud-profile')?.classList.toggle('hidden', !signedIn);
  document.getElementById('share-guest-card')?.classList.toggle('hidden', signedIn);
  document.getElementById('btn-cloud-sync-all')?.classList.toggle('hidden', !signedIn);
  if (signedIn) {
    const nameEl = document.getElementById('cloud-hdr-name');
    const avEl = document.getElementById('cloud-hdr-avatar');
    const codeEl = document.getElementById('cloud-my-invite-code');
    if (nameEl) nameEl.textContent = cloud.profile?.displayName || cloud.user.displayName || 'マイページ';
    if (avEl && cloud.user.photoURL) { avEl.src = cloud.user.photoURL; avEl.classList.remove('hidden'); }
    if (codeEl) codeEl.textContent = cloud.profile?.inviteCode || '------';
  }
}

function renderCloudBadges() {
  const uid = cloud.user?.uid;
  const pendConns = cloud.connections.filter((c) => c.status === 'pending' && c.targetId === uid).length;
  const pendIntros = cloud.introIncoming.filter((r) => r.status === 'pending').length;
  const total = pendConns + pendIntros;
  ['badge-cloud-desk', 'badge-cloud-mob'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = String(total);
    el.classList.toggle('hidden', total === 0);
  });
}

function renderTeamCheckboxes(selectedIds = null) {
  const wrap = document.getElementById('f-teams-checkboxes');
  if (!wrap) return;
  const currentChecked = selectedIds || [...document.querySelectorAll('input[name="f-team-ids"]:checked')].map((el) => el.value);
  if (!cloud.user) {
    wrap.innerHTML = '<span>ログインしてチームに参加すると選択できます</span>';
    return;
  }
  if (!cloud.teams.length) {
    wrap.innerHTML = '<span>参加中のチームがありません（「共有」タブで作成・参加できます）</span>';
    return;
  }
  wrap.innerHTML = cloud.teams.map((t) => `
    <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] cursor-pointer">
      <input type="checkbox" name="f-team-ids" value="${esc(t.id)}" ${currentChecked.includes(t.id) ? 'checked' : ''} class="accent-[var(--primary)]" />
      <span class="font-medium text-[var(--foreground)]">${esc(t.name)}</span>
    </label>
  `).join('');
}

let matchUsersTimer = null;
let lastMatchUsersAt = 0;
let lastMatchEmailKey = '';
const CLIENT_MATCH_TTL_MS = 5 * 60 * 1000;

function scheduleMatchRegisteredCards(delayMs = 3000) {
  if (matchUsersTimer) clearTimeout(matchUsersTimer);
  matchUsersTimer = setTimeout(() => {
    matchUsersTimer = null;
    matchRegisteredCardsWithCloud();
  }, delayMs);
}

async function matchRegisteredCardsWithCloud({ force = false } = {}) {
  if (!cloud.user) {
    cloud.matchedUsers = [];
    renderFriendsPanel();
    return;
  }
  if (cloud.quotaExceeded && !force) {
    renderFriendsPanel();
    return;
  }
  const appState = window.LinkCardApp?.getState?.();
  if (!appState) return;
  const emailKey = [...new Set(
    (appState.cards || [])
      .map((c) => String(c.email || '').trim().toLowerCase())
      .filter((e) => e.includes('@'))
  )].sort().join('|');
  const now = Date.now();
  if (!force && emailKey === lastMatchEmailKey && (now - lastMatchUsersAt) < CLIENT_MATCH_TTL_MS) {
    renderFriendsPanel();
    return;
  }
  if (!emailKey) {
    lastMatchEmailKey = '';
    lastMatchUsersAt = now;
    cloud.matchedUsers = [];
    renderFriendsPanel();
    return;
  }
  lastMatchEmailKey = emailKey;
  lastMatchUsersAt = now;
  try {
    const res = await apiFetch('/api/cards/match-users', {
      method: 'POST',
      body: JSON.stringify(force ? { force: true } : {})
    });
    cloud.matchedUsers = Array.isArray(res.matches) ? res.matches : [];
  } catch (err) {
    if (err?.status === 503) cloud.quotaExceeded = true;
    console.warn('matchRegisteredCardsWithCloud skipped:', err.message);
  }
  renderFriendsPanel();
}

function getDemoMapForCard(card) {
  if (!card) return null;
  if (DEMO_PUBLIC_MAPS[card.id]) return DEMO_PUBLIC_MAPS[card.id];
  const em = String(card.email || '').trim().toLowerCase();
  if (!em) return null;
  return Object.values(DEMO_PUBLIC_MAPS).find((d) => d.email === em) || null;
}

function getPublicMapInfoForCard(card) {
  if (!card) return null;
  const em = String(card.email || '').trim().toLowerCase();
  if (em) {
    const matched = cloud.matchedUsers.find((m) => m.matchedEmail === em);
    if (matched) {
      return {
        kind: 'real',
        uid: matched.uid,
        canView: !!matched.canViewMap,
        sharedCount: matched.sharedCount || 0,
        mapVisibility: matched.mapVisibility,
        label: matched.canViewMap ? `人脈マップを見る（公開中 ${matched.sharedCount || 0}名）` : '人脈マップ（承認リクエストが必要）'
      };
    }
  }
  const demo = getDemoMapForCard(card);
  if (demo) {
    return {
      kind: 'demo',
      demoId: demo.demoId,
      cardId: demo.cardId,
      canView: true,
      sharedCount: demo.nodes.length,
      label: `人脈マップを見る（体験・${demo.nodes.length}名）`
    };
  }
  return null;
}

function openDemoPublicMap(cardId) {
  const demo = DEMO_PUBLIC_MAPS[cardId] || Object.values(DEMO_PUBLIC_MAPS).find((d) => d.demoId === cardId);
  if (!demo) return;
  cloud.selectedFriendUid = demo.demoId;
  cloud.friendMapData = { profile: demo.profile, nodes: demo.nodes, accessReason: 'demo' };
  renderFriendsPanel();
  renderFriendMapSvg();
  document.getElementById('cloud-friend-svg')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function openCardPublicMap(card) {
  const info = getPublicMapInfoForCard(card);
  if (!info) {
    toast('この方はまだ人脈マップを公開していません');
    return;
  }
  window.LinkCardApp?.setView?.('share');
  document.getElementById('share-tab-friends')?.click();
  if (info.kind === 'demo') {
    openDemoPublicMap(info.cardId);
    return;
  }
  if (!info.canView) {
    toast('相手が「承認制」に設定しています。招待コードで繋がり申請を送ってみましょう！');
    return;
  }
  await loadFriendMap(info.uid);
  document.getElementById('cloud-friend-svg')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderFriendsPanel() {
  const uid = cloud.user?.uid;
  const incomingPending = cloud.connections.filter((c) => c.status === 'pending' && c.targetId === uid);
  const accepted = cloud.connections.filter((c) => c.status === 'accepted');

  // 登録済み名刺から見つかった公開マップ（リアルユーザー一致 ＋ 体験用サンプル）
  const appCards = window.LinkCardApp?.getState?.()?.cards || [];
  const cardMapEntries = [];
  const seenUids = new Set();
  const hasDemoCards = appCards.some((c) => DEMO_CARD_IDS.has(c.id));
  const rawDemoPref = (() => { try { return localStorage.getItem('linkcard_hide_demo_maps'); } catch (_) { return null; } })();
  const showDemos = rawDemoPref === '0' ? true : (rawDemoPref === '1' ? false : hasDemoCards);
  const demoChk = document.getElementById('chk-cloud-show-demos');
  if (demoChk) demoChk.checked = showDemos;
  for (const m of cloud.matchedUsers) {
    if (seenUids.has(m.uid)) continue;
    seenUids.add(m.uid);
    cardMapEntries.push({
      key: m.uid,
      kind: 'real',
      name: m.displayName,
      company: m.company || m.matchedEmail,
      canView: !!m.canViewMap,
      badge: m.canViewMap ? `公開中・${m.sharedCount}名` : '承認制',
      isDemo: false
    });
  }
  if (showDemos) {
    for (const demo of Object.values(DEMO_PUBLIC_MAPS)) {
      if (seenUids.has(demo.demoId)) continue;
      seenUids.add(demo.demoId);
      const localCard = appCards.find((c) => c.id === demo.cardId);
      cardMapEntries.push({
        key: demo.cardId,
        kind: 'demo',
        name: `${localCard?.name || demo.profile.displayName}（体験見本）`,
        company: localCard?.company || demo.profile.company,
        canView: true,
        badge: `体験・${demo.nodes.length}名`,
        isDemo: true
      });
    }
  }

  const autoCntEl = document.getElementById('cloud-card-maps-count');
  if (autoCntEl) autoCntEl.textContent = `${cardMapEntries.length}名`;
  const autoListEl = document.getElementById('cloud-card-maps-list');
  if (autoListEl) {
    if (!cardMapEntries.length) {
      autoListEl.innerHTML = '<div class="text-xs text-[var(--muted-foreground)] py-1">名刺を登録すると、マップを公開している相手がここに自動で表示されます。</div>';
    } else {
      autoListEl.innerHTML = cardMapEntries.map((item) => {
        const active = cloud.selectedFriendUid === (item.isDemo ? `demo_${item.key}` : item.key);
        return `<button type="button" data-open-cardmap-kind="${item.kind}" data-open-cardmap-key="${esc(item.key)}" class="w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${active ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--background)]/60 hover:border-[var(--primary)]'}">
          <div class="min-w-0">
            <div class="text-xs font-bold truncate">${esc(item.name)}</div>
            <div class="text-[11px] text-[var(--muted-foreground)] truncate">${esc(item.company)}</div>
          </div>
          <span class="text-[10px] px-2 py-0.5 rounded-full ${item.canView ? 'bg-emerald-500/15 text-emerald-700 font-semibold' : 'bg-[var(--card)] text-[var(--muted-foreground)] border border-[var(--border)]'} shrink-0">${esc(item.badge)}</span>
        </button>`;
      }).join('');
      autoListEl.querySelectorAll('[data-open-cardmap-key]').forEach((b) => {
        b.onclick = () => {
          if (b.dataset.openCardmapKind === 'demo') openDemoPublicMap(b.dataset.openCardmapKey);
          else loadFriendMap(b.dataset.openCardmapKey);
        };
      });
    }
  }

  const pendBox = document.getElementById('cloud-pending-box');
  if (pendBox) pendBox.classList.toggle('hidden', incomingPending.length === 0);
  const pendList = document.getElementById('cloud-pending-list');
  if (pendList) {
    pendList.innerHTML = incomingPending.map((c) => `
      <div class="p-2 rounded-xl bg-[var(--card)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
        <div class="min-w-0">
          <div class="font-bold truncate">${esc(c.requesterName)}</div>
          <div class="text-[11px] text-[var(--muted-foreground)] truncate">${esc(c.requesterCompany || 'Link×Cardユーザー')}</div>
        </div>
        <div class="flex gap-1 shrink-0">
          <button type="button" data-accept-conn="${esc(c.id)}" class="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold">承認</button>
          <button type="button" data-decline-conn="${esc(c.id)}" class="px-2 py-1 rounded-lg border border-[var(--border)] text-[var(--muted-foreground)]">削除</button>
        </div>
      </div>
    `).join('');
    pendList.querySelectorAll('[data-accept-conn]').forEach((b) => {
      b.onclick = async () => {
        try {
          await updateDoc(doc(db, 'connections', b.dataset.acceptConn), { status: 'accepted' });
          toast('繋がりを承認しました！相手の共有マップが見られます');
        } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `connections/${b.dataset.acceptConn}`); }
      };
    });
    pendList.querySelectorAll('[data-decline-conn]').forEach((b) => {
      b.onclick = async () => {
        try {
          await deleteDoc(doc(db, 'connections', b.dataset.declineConn));
          toast('申請を削除しました');
        } catch (err) { handleFirestoreError(err, OperationType.DELETE, `connections/${b.dataset.declineConn}`); }
      };
    });
  }

  const cntEl = document.getElementById('cloud-friends-count');
  if (cntEl) cntEl.textContent = `${accepted.length}名`;
  const listEl = document.getElementById('cloud-friends-list');
  if (listEl) {
    if (!accepted.length) {
      listEl.innerHTML = '<div class="text-xs text-[var(--muted-foreground)] py-1">まだ招待コードで繋がったユーザーはいません</div>';
    } else {
      listEl.innerHTML = accepted.map((c) => {
        const otherUid = c.requesterId === uid ? c.targetId : c.requesterId;
        const otherName = c.requesterId === uid ? c.targetName : c.requesterName;
        const otherCo = c.requesterId === uid ? c.targetCompany : c.requesterCompany;
        const active = cloud.selectedFriendUid === otherUid;
        return `<button type="button" data-open-friend="${esc(otherUid)}" class="w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${active ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--background)]/60 hover:border-[var(--primary)]'}">
          <div class="min-w-0">
            <div class="text-xs font-bold truncate">${esc(otherName)}</div>
            <div class="text-[11px] text-[var(--muted-foreground)] truncate">${esc(otherCo || 'Link×Cardメンバー')}</div>
          </div>
          <span class="text-[11px] text-[var(--primary)] font-semibold shrink-0">マップ →</span>
        </button>`;
      }).join('');
      listEl.querySelectorAll('[data-open-friend]').forEach((b) => {
        b.onclick = () => loadFriendMap(b.dataset.openFriend);
      });
    }
  }

  const allReqs = [
    ...cloud.introIncoming.map((r) => ({ ...r, dir: 'in' })),
    ...cloud.introOutgoing.map((r) => ({ ...r, dir: 'out' }))
  ].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const reqCnt = document.getElementById('cloud-intro-count');
  if (reqCnt) reqCnt.textContent = `${allReqs.length}件`;
  const reqEl = document.getElementById('cloud-intro-list');
  if (reqEl) {
    if (!allReqs.length) {
      reqEl.innerHTML = '<div class="text-xs text-[var(--muted-foreground)]">紹介リクエストはまだありません</div>';
    } else {
      reqEl.innerHTML = allReqs.map((r) => {
        const badge = r.status === 'approved'
          ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 font-semibold">承認済</span>'
          : (r.status === 'declined' ? '<span class="px-1.5 py-0.5 rounded bg-[var(--background)] text-[var(--muted-foreground)]">見送り</span>'
            : '<span class="px-1.5 py-0.5 rounded bg-[var(--warning)]/15 text-[var(--warning)] font-semibold">返答待ち</span>');
        return `<div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)]/50 text-xs space-y-1.5">
          <div class="flex items-center justify-between gap-1">
            <span class="font-bold">${r.dir === 'in' ? `📩 ${esc(r.fromName)}さんから` : `📤 ${esc(r.toName)}さんへ`}</span>
            ${badge}
          </div>
          <div class="text-[11px] text-[var(--primary)] font-semibold">対象：【${esc(r.roleLabel)}】</div>
          <div class="text-[11px]">${esc(r.message)}</div>
          ${r.replyNote ? `<div class="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px]">返信：${esc(r.replyNote)}</div>` : ''}
          ${r.dir === 'in' && r.status === 'pending' ? `
            <div class="flex gap-1.5 pt-1">
              <button type="button" data-approve-intro="${esc(r.id)}" class="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">承認して返信</button>
              <button type="button" data-decline-intro="${esc(r.id)}" class="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[var(--muted-foreground)]">見送る</button>
            </div>` : ''}
          ${r.status === 'approved' ? `
            <div class="pt-1">
              <button type="button" data-intro-register="${esc(r.id)}" class="w-full py-1.5 px-2 rounded-lg border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-[var(--primary)] font-semibold hover:bg-[var(--primary)]/20 transition">＋ 名刺登録＆紹介エッジを作成</button>
            </div>` : ''}
        </div>`;
      }).join('');
      reqEl.querySelectorAll('[data-approve-intro]').forEach((b) => {
        b.onclick = () => {
          const reqObj = allReqs.find((x) => x.id === b.dataset.approveIntro);
          cloud.pendingApproveIntroId = b.dataset.approveIntro;
          const sum = document.getElementById('cloud-intro-approve-summary');
          if (sum && reqObj) {
            sum.innerHTML = `<div class="font-bold">${esc(reqObj.fromName)}さんからの紹介リクエスト</div><div class="text-[11px] text-[var(--muted-foreground)]">対象：【${esc(reqObj.roleLabel)}】 / ${esc(reqObj.message)}</div>`;
          }
          const replyEl = document.getElementById('cloud-intro-approve-reply');
          if (replyEl) replyEl.value = 'ぜひお繋ぎします！都合の良い日程を教えてください。';
          document.getElementById('modal-cloud-intro-approve')?.classList.remove('hidden');
        };
      });
      reqEl.querySelectorAll('[data-intro-register]').forEach((b) => {
        b.onclick = () => {
          const reqObj = allReqs.find((x) => x.id === b.dataset.introRegister);
          if (!reqObj) return;
          window.LinkCardApp?.openPrefilledIntroCard?.({
            introducerName: reqObj.dir === 'in' ? reqObj.fromName : reqObj.toName,
            roleLabel: reqObj.roleLabel || '',
            memo: [reqObj.message, reqObj.replyNote].filter(Boolean).join(' / 返信: ')
          });
        };
      });
      reqEl.querySelectorAll('[data-decline-intro]').forEach((b) => {
        b.onclick = async () => {
          try {
            await updateDoc(doc(db, 'introRequests', b.dataset.declineIntro), { status: 'declined', replyNote: '今回は見送らせてください' });
            toast('リクエストを見送りました');
          } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `introRequests/${b.dataset.declineIntro}`); }
        };
      });
    }
  }
}

async function loadFriendMap(targetUid) {
  cloud.selectedFriendUid = targetUid;
  renderFriendsPanel();
  try {
    cloud.friendMapData = await apiFetch(`/api/friend-map/${encodeURIComponent(targetUid)}`);
    renderFriendMapSvg();
  } catch (err) { toast(err.message); }
}

const sharedMapView = {
  friend: { zoom: 1, pan: { x: 0, y: 0 }, query: '', bound: false },
  team: { zoom: 1, pan: { x: 0, y: 0 }, query: '', bound: false }
};

function applySharedSvgTransform(svgId, viewObj, labelId) {
  const svg = document.getElementById(svgId);
  const vp = svg?.querySelector('[data-shared-vp]');
  if (!vp) return;
  const z = viewObj.zoom || 1;
  const p = viewObj.pan || { x: 0, y: 0 };
  vp.setAttribute('transform', `translate(${460 * (1 - z) + p.x}, ${280 * (1 - z) + p.y}) scale(${z})`);
  const lbl = document.getElementById(labelId);
  if (lbl) lbl.textContent = `${Math.round(z * 100)}%`;
}

function attachSharedSvgPanZoom(svgId, viewObj, labelId) {
  if (viewObj.bound) return;
  const svg = document.getElementById(svgId);
  if (!svg) return;
  viewObj.bound = true;
  const ptrs = new Map();
  let panning = false, panStart = null, panOrig = null, pinchStart = null;
  svg.dataset.pinching = '0';

  const getTwo = () => {
    const vals = [...ptrs.values()];
    if (vals.length < 2) return null;
    const [a, b] = vals;
    return { dist: Math.hypot(b.x - a.x, b.y - a.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  };

  svg.addEventListener('pointerdown', (evt) => {
    ptrs.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
    const rect = svg.getBoundingClientRect();
    const scaleX = 920 / Math.max(1, rect.width);
    const scaleY = 560 / Math.max(1, rect.height);
    if (ptrs.size === 2) {
      panning = false;
      svg.dataset.pinching = '1';
      const two = getTwo();
      pinchStart = { dist: Math.max(10, two.dist), cx: two.cx, cy: two.cy, zoom: viewObj.zoom || 1, pan: { ...viewObj.pan }, scaleX, scaleY };
      return;
    }
    if (ptrs.size === 1) {
      panning = true;
      panStart = { x: evt.clientX, y: evt.clientY, scaleX, scaleY };
      panOrig = { ...viewObj.pan };
      svg.style.cursor = 'grabbing';
    }
  });
  window.addEventListener('pointermove', (evt) => {
    if (ptrs.has(evt.pointerId)) ptrs.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
    if (ptrs.size >= 2 && pinchStart) {
      const two = getTwo();
      if (!two) return;
      viewObj.zoom = Math.max(0.4, Math.min(2.5, +(pinchStart.zoom * (two.dist / pinchStart.dist)).toFixed(2)));
      viewObj.pan = {
        x: pinchStart.pan.x + (two.cx - pinchStart.cx) * pinchStart.scaleX,
        y: pinchStart.pan.y + (two.cy - pinchStart.cy) * pinchStart.scaleY
      };
      applySharedSvgTransform(svgId, viewObj, labelId);
      return;
    }
    if (!panning || !panStart) return;
    viewObj.pan = {
      x: panOrig.x + (evt.clientX - panStart.x) * panStart.scaleX,
      y: panOrig.y + (evt.clientY - panStart.y) * panStart.scaleY
    };
    applySharedSvgTransform(svgId, viewObj, labelId);
  });
  const endPtr = (evt) => {
    ptrs.delete(evt.pointerId);
    if (ptrs.size < 2) {
      pinchStart = null;
      if (svg.dataset.pinching === '1') setTimeout(() => { svg.dataset.pinching = '0'; }, 120);
    }
    if (ptrs.size === 0) {
      panning = false; panStart = null; svg.style.cursor = '';
    }
  };
  window.addEventListener('pointerup', endPtr);
  window.addEventListener('pointercancel', endPtr);
  svg.addEventListener('touchmove', (evt) => { if (evt.touches.length >= 2) evt.preventDefault(); }, { passive: false });
  svg.addEventListener('wheel', (evt) => {
    evt.preventDefault();
    const delta = evt.deltaY < 0 ? 0.14 : -0.14;
    viewObj.zoom = Math.max(0.4, Math.min(2.5, +((viewObj.zoom || 1) + delta).toFixed(2)));
    applySharedSvgTransform(svgId, viewObj, labelId);
  }, { passive: false });
}

function renderFriendMapSvg() {
  const data = cloud.friendMapData;
  const svg = document.getElementById('cloud-friend-svg');
  const empty = document.getElementById('cloud-friend-empty');
  if (!svg) return;
  if (!data) {
    svg.innerHTML = '';
    empty?.classList.remove('hidden');
    const tEl = document.getElementById('cloud-friend-map-title');
    const sEl = document.getElementById('cloud-friend-map-sub');
    if (tEl) tEl.textContent = '相手の人脈マップ';
    if (sEl) sEl.textContent = '左の一覧から相手を選ぶと、公開中の人脈マップが表示されます';
    return;
  }
  attachSharedSvgPanZoom('cloud-friend-svg', sharedMapView.friend, 'cloud-friend-zoom-label');
  empty?.classList.add('hidden');

  const q = (sharedMapView.friend.query || '').trim().toLowerCase();
  const nodes = q ? data.nodes.filter((n) => {
    const hay = [n.displayName, n.company, n.title, n.roleLabel, n.relationLabel, n.event, n.memoPublic].join(' ').toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  }) : data.nodes;

  document.getElementById('cloud-friend-map-title').textContent = `${data.profile.displayName}さんの共有マップ`;
  document.getElementById('cloud-friend-map-sub').textContent = `シルエット ${nodes.filter((n) => n.shareLevel === 'silhouette').length}名 / 実名公開 ${nodes.filter((n) => n.shareLevel === 'public_ok').length}名${q ? `（絞り込み中: 全${data.nodes.length}名）` : '（タップで紹介リクエスト）'}`;

  const cx = 460, cy = 280;
  let inner = '';
  const perRing = 12;
  nodes.forEach((n, i) => {
    const ring = Math.floor(i / perRing);
    const inRingIdx = i % perRing;
    const inRingTotal = Math.min(perRing, nodes.length - ring * perRing);
    const angle = (inRingIdx / Math.max(1, inRingTotal)) * Math.PI * 2 - Math.PI / 2 + (ring * 0.28);
    const rx = 250 + ring * 145;
    const ry = 175 + ring * 105;
    const x = Math.round(cx + Math.cos(angle) * rx);
    const y = Math.round(cy + Math.sin(angle) * ry);
    const isSil = n.shareLevel === 'silhouette';
    inner += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${isSil ? '#6366f1' : '#10b981'}" stroke-width="2" ${isSil ? 'stroke-dasharray="5,4"' : ''} />`;
    inner += `
      <g class="graph-node" data-friend-node="${esc(n.id)}" transform="translate(${x}, ${y})">
        <circle r="27" fill="${isSil ? '#eef2ff' : '#ecfdf5'}" stroke="${isSil ? '#4f46e5' : '#16a34a'}" stroke-width="2.5" ${isSil ? 'stroke-dasharray="4,3"' : ''} />
        <text text-anchor="middle" y="4" fill="${isSil ? '#3730a3' : '#065f46'}" font-size="11" font-weight="700">${isSil ? esc(n.roleLabel.slice(0, 2)) : esc(n.displayName.slice(0, 2))}</text>
        <rect x="-68" y="32" width="136" height="34" rx="8" fill="#ffffff" stroke="${isSil ? '#c7d2fe' : '#a7f3d0'}" />
        <text text-anchor="middle" y="47" fill="#1d1d1f" font-size="11" font-weight="700">${isSil ? `【${esc(n.roleLabel.slice(0, 9))}】` : esc(n.displayName.slice(0, 10))}</text>
        <text text-anchor="middle" y="60" fill="#6e6e73" font-size="10">${isSil ? 'タップで紹介依頼' : esc((n.company || n.roleLabel).slice(0, 11))}</text>
      </g>`;
  });
  inner += `
    <g transform="translate(${cx}, ${cy})">
      <circle r="34" fill="#0071e3" stroke="#ffffff" stroke-width="3" />
      <text text-anchor="middle" y="4" fill="#ffffff" font-size="12" font-weight="700">${esc(data.profile.displayName.slice(0, 4))}</text>
    </g>`;
  if (!nodes.length) {
    inner += `<text x="${cx}" y="${cy + 75}" text-anchor="middle" fill="#6e6e73" font-size="13">${q ? '検索条件に一致する人脈がありません' : 'まだシルエット・実名公開に設定された名刺がありません'}</text>`;
  }
  svg.innerHTML = `<g data-shared-vp="1">${inner}</g>`;
  applySharedSvgTransform('cloud-friend-svg', sharedMapView.friend, 'cloud-friend-zoom-label');

  svg.querySelectorAll('[data-friend-node]').forEach((g) => {
    let downPt = null;
    g.addEventListener('pointerdown', (e) => { downPt = { x: e.clientX, y: e.clientY }; });
    g.addEventListener('pointerup', (e) => {
      if (!downPt || svg.dataset.pinching === '1') return;
      if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 10) return;
      const node = data.nodes.find((x) => x.id === g.dataset.friendNode);
      if (!node) return;
      cloud.pendingIntroTarget = { node, owner: data.profile };
      const isSil = node.shareLevel === 'silhouette';
      document.getElementById('cloud-intro-summary').innerHTML = isSil
        ? `<div class="font-bold">シルエット人脈：【${esc(node.roleLabel)}】</div>
           <div class="text-[var(--muted-foreground)]">${esc(data.profile.displayName)}さんの「${esc(node.relationLabel)}」</div>
           ${node.memoPublic ? `<div class="pt-1">“${esc(node.memoPublic)}”</div>` : ''}`
        : `<div class="font-bold">実名公開人脈：${esc(node.displayName)}</div>
           <div class="text-[var(--muted-foreground)]">${esc([node.company, node.title].filter(Boolean).join(' '))}（${esc(node.roleLabel)}）</div>
           ${node.memoPublic ? `<div class="pt-1">“${esc(node.memoPublic)}”</div>` : ''}`;
      document.getElementById('cloud-intro-message').value = `${data.profile.displayName}さん、ぜひこの「${node.roleLabel}」の方をご紹介いただけないでしょうか？`;
      document.getElementById('modal-cloud-intro').classList.remove('hidden');
    });
  });
}

function renderTeamsPanel() {
  const listEl = document.getElementById('cloud-teams-list');
  if (!listEl) return;
  if (!cloud.teams.length) {
    listEl.innerHTML = '<div class="text-xs text-[var(--muted-foreground)]">参加中のチームはまだありません</div>';
    return;
  }
  listEl.innerHTML = cloud.teams.map((t) => {
    const active = cloud.selectedTeamId === t.id;
    return `<button type="button" data-open-team="${esc(t.id)}" class="w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${active ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--background)]/60 hover:border-[var(--primary)]'}">
      <div class="min-w-0">
        <div class="text-xs font-bold truncate">${esc(t.name)}</div>
        <div class="text-[11px] text-[var(--muted-foreground)]">メンバー ${(t.memberIds || []).length}名・コード ${esc(t.inviteCode)}</div>
      </div>
      <span class="text-[11px] text-[var(--primary)] font-semibold shrink-0">合体マップ →</span>
    </button>`;
  }).join('');
  listEl.querySelectorAll('[data-open-team]').forEach((b) => {
    b.onclick = () => loadTeamMap(b.dataset.openTeam);
  });
}

async function loadTeamMap(teamId) {
  cloud.selectedTeamId = teamId;
  renderTeamsPanel();
  try {
    cloud.teamMapData = await apiFetch(`/api/teams/${encodeURIComponent(teamId)}/map`);
    sharedMapView.team.zoom = 1;
    sharedMapView.team.pan = { x: 0, y: 0 };
    renderTeamMapSvg();
  } catch (err) { toast(err.message); }
}

function renderTeamMapSvg() {
  const data = cloud.teamMapData;
  const svg = document.getElementById('cloud-team-svg');
  const empty = document.getElementById('cloud-team-empty');
  const codePill = document.getElementById('cloud-team-code-pill');
  const detailBox = document.getElementById('cloud-team-node-detail');
  if (!svg || !data) return;
  attachSharedSvgPanZoom('cloud-team-svg', sharedMapView.team, 'cloud-team-zoom-label');
  empty?.classList.add('hidden');
  codePill?.classList.remove('hidden');
  detailBox?.classList.add('hidden');
  document.getElementById('cloud-team-active-code').textContent = data.team.inviteCode;

  // Deduplicate same person shared by multiple team members (name + company normalized key)
  const normKey = (s) => String(s || '').trim().toLowerCase().replace(/[\s　]/g, '');
  const mergedMap = new Map();
  for (const tc of (data.teamCards || [])) {
    const key = `${normKey(tc.name)}|${normKey(tc.company)}`;
    const existing = mergedMap.get(key);
    if (existing) {
      if (!existing.owners.some((o) => o.uid === tc.ownerId)) {
        existing.owners.push({ uid: tc.ownerId, name: tc.ownerName || 'メンバー', relationLabel: tc.relationLabel || '繋がり' });
      }
      if (!existing.title && tc.title) existing.title = tc.title;
      if (!existing.roleLabel && tc.roleLabel) existing.roleLabel = tc.roleLabel;
      if (tc.memoPublic && !existing.memos.includes(tc.memoPublic)) existing.memos.push(tc.memoPublic);
    } else {
      mergedMap.set(key, {
        key,
        name: tc.name || '名称未設定',
        company: tc.company || '',
        title: tc.title || '',
        roleLabel: tc.roleLabel || '',
        event: tc.event || '',
        memos: tc.memoPublic ? [tc.memoPublic] : [],
        owners: [{ uid: tc.ownerId, name: tc.ownerName || 'メンバー', relationLabel: tc.relationLabel || '繋がり' }]
      });
    }
  }
  const allMerged = [...mergedMap.values()];
  const q = (sharedMapView.team.query || '').trim().toLowerCase();
  const visibleNodes = q ? allMerged.filter((n) => {
    const hay = [n.name, n.company, n.title, n.roleLabel, n.event, ...n.memos, ...n.owners.map((o) => o.name)].join(' ').toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  }) : allMerged;

  document.getElementById('cloud-team-map-title').textContent = `${data.team.name} — 合体人脈マップ`;
  document.getElementById('cloud-team-map-sub').textContent = `メンバー ${(data.team.memberIds || []).length}名・統合人脈 ${visibleNodes.length}名（ノードをタップで詳細）`;

  const members = data.team.memberIds || [];
  const namesMap = data.team.memberNames || {};
  const cx = 460, cy = 280;
  const mPos = {};
  members.forEach((mUid, i) => {
    const angle = (i / Math.max(1, members.length)) * Math.PI * 2 - Math.PI / 2;
    const r = members.length === 1 ? 0 : 115;
    mPos[mUid] = { x: Math.round(cx + Math.cos(angle) * r), y: Math.round(cy + Math.sin(angle) * r) };
  });

  let inner = '';
  const perRing = 14;
  visibleNodes.forEach((n, i) => {
    const ring = Math.floor(i / perRing);
    const inRingIdx = i % perRing;
    const inRingTotal = Math.min(perRing, visibleNodes.length - ring * perRing);
    const angle = (inRingIdx / Math.max(1, inRingTotal)) * Math.PI * 2 - Math.PI / 2 + (ring * 0.25);
    const rx = 295 + ring * 135;
    const ry = 205 + ring * 95;
    const x = Math.round(cx + Math.cos(angle) * rx);
    const y = Math.round(cy + Math.sin(angle) * ry);
    const multi = n.owners.length > 1;
    n.owners.forEach((o) => {
      const mp = mPos[o.uid] || { x: cx, y: cy };
      inner += `<line x1="${mp.x}" y1="${mp.y}" x2="${x}" y2="${y}" stroke="${multi ? '#10b981' : '#f59e0b'}" stroke-width="${multi ? '2.4' : '1.7'}" />`;
    });
    inner += `
      <g class="graph-node" data-team-node="${i}" transform="translate(${x}, ${y})">
        <circle r="23" fill="${multi ? '#ecfdf5' : '#fffbeb'}" stroke="${multi ? '#059669' : '#d97706'}" stroke-width="2.4" />
        <text text-anchor="middle" y="4" fill="${multi ? '#065f46' : '#92400e'}" font-size="10" font-weight="700">${esc(n.name.slice(0, 2))}</text>
        ${multi ? `<circle cx="17" cy="-16" r="9" fill="#059669" /><text x="17" y="-13" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="700">${n.owners.length}</text>` : ''}
        <rect x="-64" y="28" width="128" height="33" rx="7" fill="#ffffff" stroke="${multi ? '#a7f3d0' : '#fde68a'}" />
        <text text-anchor="middle" y="42" fill="#1d1d1f" font-size="11" font-weight="700">${esc(n.name.slice(0, 9))}</text>
        <text text-anchor="middle" y="55" fill="#6e6e73" font-size="9.5">${esc((n.company || n.roleLabel || '共有名刺').slice(0, 12))}</text>
      </g>`;
  });
  members.forEach((mUid) => {
    const mp = mPos[mUid];
    const mName = namesMap[mUid] || 'メンバー';
    inner += `
      <g transform="translate(${mp.x}, ${mp.y})">
        <circle r="28" fill="#0071e3" stroke="#ffffff" stroke-width="3" />
        <text text-anchor="middle" y="4" fill="#ffffff" font-size="11" font-weight="700">${esc(mName.slice(0, 4))}</text>
      </g>`;
  });
  if (!visibleNodes.length) {
    inner += `<text x="${cx}" y="${cy + 95}" text-anchor="middle" fill="#6e6e73" font-size="13">${q ? '検索条件に一致する人脈がありません' : '名刺の編集画面で「チーム合体マップへ共有」にチェックを入れると表示されます'}</text>`;
  }
  svg.innerHTML = `<g data-shared-vp="1">${inner}</g>`;
  applySharedSvgTransform('cloud-team-svg', sharedMapView.team, 'cloud-team-zoom-label');

  svg.querySelectorAll('[data-team-node]').forEach((g) => {
    let downPt = null;
    g.addEventListener('pointerdown', (e) => { downPt = { x: e.clientX, y: e.clientY }; });
    g.addEventListener('pointerup', (e) => {
      if (!downPt || svg.dataset.pinching === '1') return;
      if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 10) return;
      const n = visibleNodes[Number(g.dataset.teamNode)];
      if (!n || !detailBox) return;
      detailBox.innerHTML = `
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-bold">${esc(n.name)} <span class="font-normal text-[var(--muted-foreground)]">${esc([n.company, n.title].filter(Boolean).join(' / '))}</span></div>
            <div class="text-[11px] text-emerald-700 font-medium mt-0.5">共有メンバー（${n.owners.length}名）：${n.owners.map((o) => `${esc(o.name)}（${esc(o.relationLabel)}）`).join('、')}</div>
            ${n.memos.length ? `<div class="text-[11px] text-[var(--muted-foreground)] mt-1">メモ：${esc(n.memos.join(' / '))}</div>` : ''}
          </div>
          <button type="button" id="btn-close-team-node-detail" class="p-1 text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0">✕</button>
        </div>`;
      detailBox.classList.remove('hidden');
      detailBox.querySelector('#btn-close-team-node-detail')?.addEventListener('click', () => detailBox.classList.add('hidden'));
    });
  });
}

function bindCloudEvents() {
  document.getElementById('btn-cloud-signin')?.addEventListener('click', signInWithGoogle);
  document.getElementById('btn-share-signin')?.addEventListener('click', signInWithGoogle);
  document.getElementById('btn-cloud-sync-all')?.addEventListener('click', syncAllLocalCardsToCloud);

  // Share subtab toggle
  const setShareTab = (tab) => {
    cloud.shareTab = tab;
    const isFriends = tab === 'friends';
    document.getElementById('share-panel-friends')?.classList.toggle('hidden', !isFriends);
    document.getElementById('share-panel-teams')?.classList.toggle('hidden', isFriends);
    const bf = document.getElementById('share-tab-friends');
    const bt = document.getElementById('share-tab-teams');
    if (bf) bf.className = `px-3.5 py-1.5 rounded-lg transition ${isFriends ? 'bg-[var(--card)] text-[var(--primary)] shadow-sm' : 'text-[var(--muted-foreground)]'}`;
    if (bt) bt.className = `px-3.5 py-1.5 rounded-lg transition ${!isFriends ? 'bg-[var(--card)] text-[var(--primary)] shadow-sm' : 'text-[var(--muted-foreground)]'}`;
  };
  document.getElementById('share-tab-friends')?.addEventListener('click', () => setShareTab('friends'));
  document.getElementById('share-tab-teams')?.addEventListener('click', () => setShareTab('teams'));

  // Profile modal
  document.getElementById('btn-cloud-profile')?.addEventListener('click', () => {
    const p = cloud.profile || {};
    document.getElementById('cp-name').value = p.displayName || '';
    document.getElementById('cp-company').value = p.company || '';
    document.getElementById('cp-title').value = p.title || '';
    document.getElementById('cp-bio').value = p.bio || '';
    const visEl = document.getElementById('cp-map-visibility');
    if (visEl) visEl.value = p.mapVisibility || 'cards_auto';
    const emailsEl = document.getElementById('cp-emails');
    if (emailsEl) emailsEl.value = (Array.isArray(p.emails) ? p.emails : (cloud.user?.email ? [cloud.user.email] : [])).join(', ');
    document.getElementById('modal-cloud-profile')?.classList.remove('hidden');
  });
  document.getElementById('btn-cloud-profile-close')?.addEventListener('click', () => document.getElementById('modal-cloud-profile')?.classList.add('hidden'));
  document.getElementById('btn-cloud-signout')?.addEventListener('click', async () => {
    const choice = await (window.LinkCardApp?.confirm ? window.LinkCardApp.confirm(
      'ログアウトします。\nこの端末内に保存されている名刺データも消去しますか？（共有PC・他人の端末の場合は「消去してログアウト」をおすすめします）',
      { title: 'ログアウト', okLabel: '消去してログアウト', altLabel: '残してログアウト', cancelLabel: '中止', danger: true }
    ) : true);
    if (choice === null) return;
    const prevUid = cloud.user?.uid || syncMeta.uid;
    document.getElementById('modal-cloud-profile')?.classList.add('hidden');
    if (choice === true) {
      resetSyncCache(prevUid);
      await signOut(auth);
      await window.LinkCardApp?.clearLocalData?.(prevUid);
      await wipeFirestoreLocalCache();
      toast('ログアウトし、この端末内の名刺データとキャッシュを消去しました');
      setTimeout(() => { try { window.location.reload(); } catch (_) {} }, 900);
    } else {
      await signOut(auth);
      toast('ログアウトしました');
    }
  });
  document.getElementById('cloud-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!cloud.user) return;
    const rawEmails = (document.getElementById('cp-emails')?.value || '')
      .split(/[,、\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@') && s.length <= 120);
    const authEmail = String(cloud.user.email || '').trim().toLowerCase();
    const emails = [...new Set(authEmail ? [authEmail, ...rawEmails] : rawEmails)].slice(0, 5);
    const visRaw = document.getElementById('cp-map-visibility')?.value || 'cards_auto';
    const mapVisibility = (visRaw === 'cards_auto' || visRaw === 'friends_only' || visRaw === 'private') ? visRaw : 'cards_auto';
    const upd = {
      displayName: document.getElementById('cp-name').value.trim().slice(0, 80),
      company: document.getElementById('cp-company').value.trim().slice(0, 120),
      title: document.getElementById('cp-title').value.trim().slice(0, 80),
      bio: document.getElementById('cp-bio').value.trim().slice(0, 300),
      emails,
      mapVisibility,
      updatedAt: todayStr()
    };
    try {
      await updateDoc(doc(db, 'users', cloud.user.uid), upd);
      cloud.profile = { ...cloud.profile, ...upd };
      renderCloudAuthUI();
      window.dispatchEvent(new CustomEvent('linkcard:cloudstate'));
      document.getElementById('modal-cloud-profile')?.classList.add('hidden');
      toast('プロフィールと公開設定を保存しました');
    } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `users/${cloud.user.uid}`); }
  });

  // Demo maps toggle
  document.getElementById('chk-cloud-show-demos')?.addEventListener('change', (e) => {
    const on = !!e.target.checked;
    try { localStorage.setItem('linkcard_hide_demo_maps', on ? '0' : '1'); } catch (_) {}
    if (!on && String(cloud.selectedFriendUid || '').startsWith('demo_')) {
      cloud.selectedFriendUid = '';
      cloud.friendMapData = null;
      renderFriendMapSvg();
    }
    renderFriendsPanel();
  });

  // Intro request approve modal
  document.getElementById('btn-cloud-intro-approve-close')?.addEventListener('click', () => document.getElementById('modal-cloud-intro-approve')?.classList.add('hidden'));
  document.getElementById('cloud-intro-approve-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = cloud.pendingApproveIntroId;
    if (!id) return;
    const reply = (document.getElementById('cloud-intro-approve-reply')?.value || '').trim().slice(0, 500);
    try {
      await updateDoc(doc(db, 'introRequests', id), { status: 'approved', replyNote: reply });
      document.getElementById('modal-cloud-intro-approve')?.classList.add('hidden');
      cloud.pendingApproveIntroId = null;
      toast('紹介リクエストを承認しました！');
    } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `introRequests/${id}`); }
  });

  // Invite code & URL copy
  document.getElementById('btn-cloud-copy-invite')?.addEventListener('click', () => {
    const code = cloud.profile?.inviteCode;
    if (!code) { toast('先にGoogleでログインしてください'); return; }
    navigator.clipboard?.writeText(code);
    toast(`招待コード「${code}」をコピーしました`);
  });
  document.getElementById('btn-cloud-copy-invite-url')?.addEventListener('click', () => {
    const code = cloud.profile?.inviteCode;
    if (!code) { toast('先にGoogleでログインしてください'); return; }
    const url = `${window.location.origin}/?invite=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(url);
    toast('招待URLをコピーしました（LINEなどでそのまま送れます）');
  });
  document.getElementById('cloud-form-connect')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('cloud-input-friend-code').value.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await apiFetch('/api/connections/connect-by-code', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: code })
      });
      document.getElementById('cloud-input-friend-code').value = '';
      if (res.alreadyConnected) toast('すでに繋がっています！');
      else if (res.accepted) toast('相互承認が完了しました！相手のマップが見られます');
      else if (res.alreadyPending) toast('すでに申請済みです（相手の承認待ち）');
      else toast('繋がり申請を送りました！相手が承認するとマップが見られます');
    } catch (err) { toast(err.message); }
  });

  // Intro request modal
  document.getElementById('btn-cloud-intro-close')?.addEventListener('click', () => document.getElementById('modal-cloud-intro')?.classList.add('hidden'));
  document.getElementById('cloud-intro-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!cloud.pendingIntroTarget) return;
    const { node, owner } = cloud.pendingIntroTarget;
    const message = document.getElementById('cloud-intro-message').value.trim().slice(0, 500);
    if (!message) return;
    if (owner?.isDemo) {
      document.getElementById('modal-cloud-intro')?.classList.add('hidden');
      toast(`✨（サンプル体験）${owner.displayName}さんへ「${node.roleLabel}」の紹介リクエストを送信しました！`);
      return;
    }
    const user = await ensureSignedIn();
    if (!user) return;
    try {
      await apiFetch('/api/intro-requests', {
        method: 'POST',
        body: JSON.stringify({
          toUid: owner.uid,
          sharedNodeId: node.id,
          message
        })
      });
      document.getElementById('modal-cloud-intro')?.classList.add('hidden');
      toast(`${owner.displayName}さんへ紹介リクエストを送りました！`);
    } catch (err) { toast(err.message || '紹介リクエストの送信に失敗しました'); }
  });

  // Team create & join
  document.getElementById('cloud-form-create-team')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn();
    if (!user) return;
    const name = document.getElementById('cloud-input-team-name').value.trim();
    const description = document.getElementById('cloud-input-team-desc').value.trim();
    if (!name) return;
    const inviteCode = genInviteCode('TM');
    try {
      const ref = await addDoc(collection(db, 'teams'), {
        name: name.slice(0, 80),
        description: description.slice(0, 240),
        ownerId: user.uid,
        inviteCode,
        memberIds: [user.uid],
        memberNames: { [user.uid]: (cloud.profile?.displayName || user.displayName || 'オーナー').slice(0, 80) },
        createdAt: todayStr()
      });
      document.getElementById('cloud-form-create-team').reset();
      toast(`チーム「${name}」を作成しました！（招待コード: ${inviteCode}）`);
      loadTeamMap(ref.id);
    } catch (err) { handleFirestoreError(err, OperationType.CREATE, 'teams'); }
  });

  document.getElementById('cloud-form-join-team')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('cloud-input-team-code').value.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await apiFetch('/api/teams/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: code })
      });
      document.getElementById('cloud-input-team-code').value = '';
      toast(`チーム「${res.team.name}」に参加しました！`);
      loadTeamMap(res.team.id);
    } catch (err) { toast(err.message); }
  });

  document.getElementById('btn-cloud-copy-team')?.addEventListener('click', () => {
    const code = document.getElementById('cloud-team-active-code')?.textContent;
    if (!code) return;
    navigator.clipboard?.writeText(code);
    toast(`チーム招待コード「${code}」をコピーしました`);
  });
  document.getElementById('btn-cloud-copy-team-url')?.addEventListener('click', () => {
    const code = document.getElementById('cloud-team-active-code')?.textContent;
    if (!code) return;
    const url = `${window.location.origin}/?team=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(url);
    toast('チーム招待URLをコピーしました（LINEなどでそのまま送れます）');
  });

  const renderTeamManageModal = () => {
    const team = cloud.teamMapData?.team;
    if (!team || !cloud.user) return;
    const isOwner = team.ownerId === cloud.user.uid;
    document.getElementById('cloud-tm-name').textContent = team.name || 'チーム';
    document.getElementById('cloud-tm-code').textContent = team.inviteCode || '';
    const membersEl = document.getElementById('cloud-tm-members');
    const members = Array.isArray(team.memberIds) ? team.memberIds : [];
    const namesMap = team.memberNames || {};
    membersEl.innerHTML = members.map((mUid) => {
      const mName = namesMap[mUid] || 'メンバー';
      const isRowOwner = mUid === team.ownerId;
      return `<div class="p-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 flex items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="font-bold truncate">${esc(mName)}</span>
          ${isRowOwner ? '<span class="px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] text-[10px] font-semibold">オーナー</span>' : ''}
          ${mUid === cloud.user.uid ? '<span class="text-[10px] text-[var(--muted-foreground)]">(あなた)</span>' : ''}
        </div>
        ${isOwner && !isRowOwner ? `<button type="button" data-tm-kick="${esc(mUid)}" class="px-2 py-0.5 rounded border border-[var(--error)]/40 text-[var(--error)] hover:bg-[var(--error)]/10 text-[11px]">除名</button>` : ''}
      </div>`;
    }).join('');
    membersEl.querySelectorAll('[data-tm-kick]').forEach((btn) => {
      btn.onclick = async () => {
        const mUid = btn.dataset.tmKick;
        const ok = await (window.LinkCardApp?.confirm ? window.LinkCardApp.confirm(`「${namesMap[mUid] || 'メンバー'}」さんをチームから除名しますか？（共有されていた名刺もチームから削除されます）`, { title: 'メンバー除名', okLabel: '除名する', danger: true }) : true);
        if (ok !== true) return;
        try {
          await apiFetch(`/api/teams/${encodeURIComponent(team.id)}/kick`, { method: 'POST', body: JSON.stringify({ memberUid: mUid }) });
          toast('メンバーを除名し、共有名刺を整理しました');
          await loadTeamMap(team.id);
          renderTeamManageModal();
        } catch (err) { toast(err.message); }
      };
    });
    document.getElementById('btn-cloud-tm-regen')?.classList.toggle('hidden', !isOwner);
    document.getElementById('btn-cloud-tm-disband')?.classList.toggle('hidden', !isOwner);
    document.getElementById('btn-cloud-tm-leave')?.classList.toggle('hidden', isOwner);
  };
  document.getElementById('btn-cloud-team-manage')?.addEventListener('click', () => {
    if (!cloud.teamMapData?.team) return;
    renderTeamManageModal();
    document.getElementById('modal-cloud-team-manage')?.classList.remove('hidden');
  });
  document.getElementById('btn-cloud-tm-close')?.addEventListener('click', () => document.getElementById('modal-cloud-team-manage')?.classList.add('hidden'));
  document.getElementById('btn-cloud-tm-regen')?.addEventListener('click', async () => {
    const team = cloud.teamMapData?.team;
    if (!team) return;
    const ok = await (window.LinkCardApp?.confirm ? window.LinkCardApp.confirm('招待コードを再発行しますか？以前のコードでは参加できなくなります。', { title: '招待コード再発行', okLabel: '再発行' }) : true);
    if (ok !== true) return;
    try {
      const res = await apiFetch(`/api/teams/${encodeURIComponent(team.id)}/regenerate-code`, { method: 'POST' });
      cloud.teamMapData.team.inviteCode = res.inviteCode;
      document.getElementById('cloud-team-active-code').textContent = res.inviteCode;
      renderTeamManageModal();
      toast(`新しい招待コード「${res.inviteCode}」を発行しました`);
    } catch (err) { toast(err.message); }
  });
  document.getElementById('btn-cloud-tm-disband')?.addEventListener('click', async () => {
    const team = cloud.teamMapData?.team;
    if (!team) return;
    const ok = await (window.LinkCardApp?.confirm ? window.LinkCardApp.confirm(`チーム「${team.name}」を解散しますか？\nチームに共有された名刺データもすべて削除されます（各自の個人名刺は残ります）。`, { title: 'チーム解散', okLabel: '解散する', danger: true }) : true);
    if (ok !== true) return;
    try {
      await apiFetch(`/api/teams/${encodeURIComponent(team.id)}/disband`, { method: 'POST' });
      cloud.teamMapData = null;
      cloud.selectedTeamId = null;
      document.getElementById('modal-cloud-team-manage')?.classList.add('hidden');
      document.getElementById('cloud-team-code-pill')?.classList.add('hidden');
      document.getElementById('cloud-team-empty')?.classList.remove('hidden');
      const svg = document.getElementById('cloud-team-svg');
      if (svg) svg.innerHTML = '';
      toast('チームを解散しました');
    } catch (err) { toast(err.message); }
  });
  document.getElementById('btn-cloud-tm-leave')?.addEventListener('click', async () => {
    const team = cloud.teamMapData?.team;
    if (!team) return;
    const ok = await (window.LinkCardApp?.confirm ? window.LinkCardApp.confirm(`チーム「${team.name}」から退会しますか？\nあなたがチームに共有した名刺は削除されます。`, { title: 'チーム退会', okLabel: '退会する', danger: true }) : true);
    if (ok !== true) return;
    try {
      await apiFetch(`/api/teams/${encodeURIComponent(team.id)}/leave`, { method: 'POST' });
      cloud.teamMapData = null;
      cloud.selectedTeamId = null;
      document.getElementById('modal-cloud-team-manage')?.classList.add('hidden');
      document.getElementById('cloud-team-code-pill')?.classList.add('hidden');
      document.getElementById('cloud-team-empty')?.classList.remove('hidden');
      const svg = document.getElementById('cloud-team-svg');
      if (svg) svg.innerHTML = '';
      toast('チームから退会しました');
    } catch (err) { toast(err.message); }
  });

  // Shared Friend Map & Team Map search + zoom buttons
  document.getElementById('cloud-friend-search')?.addEventListener('input', (e) => {
    sharedMapView.friend.query = e.target.value || '';
    renderFriendMapSvg();
  });
  document.getElementById('btn-friend-zoom-in')?.addEventListener('click', () => {
    sharedMapView.friend.zoom = Math.min(2.5, +((sharedMapView.friend.zoom || 1) + 0.2).toFixed(2));
    applySharedSvgTransform('cloud-friend-svg', sharedMapView.friend, 'cloud-friend-zoom-label');
  });
  document.getElementById('btn-friend-zoom-out')?.addEventListener('click', () => {
    sharedMapView.friend.zoom = Math.max(0.4, +((sharedMapView.friend.zoom || 1) - 0.2).toFixed(2));
    applySharedSvgTransform('cloud-friend-svg', sharedMapView.friend, 'cloud-friend-zoom-label');
  });
  document.getElementById('btn-friend-zoom-fit')?.addEventListener('click', () => {
    sharedMapView.friend.zoom = 1; sharedMapView.friend.pan = { x: 0, y: 0 };
    applySharedSvgTransform('cloud-friend-svg', sharedMapView.friend, 'cloud-friend-zoom-label');
  });

  document.getElementById('cloud-team-search')?.addEventListener('input', (e) => {
    sharedMapView.team.query = e.target.value || '';
    renderTeamMapSvg();
  });
  document.getElementById('btn-team-zoom-in')?.addEventListener('click', () => {
    sharedMapView.team.zoom = Math.min(2.5, +((sharedMapView.team.zoom || 1) + 0.2).toFixed(2));
    applySharedSvgTransform('cloud-team-svg', sharedMapView.team, 'cloud-team-zoom-label');
  });
  document.getElementById('btn-team-zoom-out')?.addEventListener('click', () => {
    sharedMapView.team.zoom = Math.max(0.4, +((sharedMapView.team.zoom || 1) - 0.2).toFixed(2));
    applySharedSvgTransform('cloud-team-svg', sharedMapView.team, 'cloud-team-zoom-label');
  });
  document.getElementById('btn-team-zoom-fit')?.addEventListener('click', () => {
    sharedMapView.team.zoom = 1; sharedMapView.team.pan = { x: 0, y: 0 };
    applySharedSvgTransform('cloud-team-svg', sharedMapView.team, 'cloud-team-zoom-label');
  });
}

async function syncCardsBatch(cards = [], relations = [], opts = {}) {
  if (!cloud.user || !db) return { synced: 0, failed: 0, quotaExceeded: false };
  if (cloud.quotaExceeded) {
    updateSyncStatus('error');
    return { synced: 0, failed: cards.length, quotaExceeded: true };
  }
  updateSyncStatus('syncing');
  const cardRes = await runInChunks(cards, 5, (c) => syncCardToCloud(c, { silent: true }));
  const relRes = await runInChunks(relations, 5, (r) => syncRelationToCloud(r, { silent: true }));
  updateSyncStatus(cardRes.fail === 0 && relRes.fail === 0 ? 'synced' : 'error');
  if (!opts.skipMatch && window.LinkCardApp?.getState?.()?.view === 'share') {
    await matchRegisteredCardsWithCloud();
  }
  return { synced: cardRes.written || 0, failed: cardRes.fail || 0, quotaExceeded: !!cloud.quotaExceeded };
}

async function setMapVisibility(nextVis) {
  const validVis = (nextVis === 'cards_auto' || nextVis === 'friends_only' || nextVis === 'private') ? nextVis : 'friends_only';
  if (!cloud.user || !db) return { ok: false, error: 'not_signed_in' };
  if (cloud.quotaExceeded) return { ok: false, quotaExceeded: true, error: 'quota_exceeded' };
  try {
    await Promise.race([
      updateDoc(doc(db, 'users', cloud.user.uid), { mapVisibility: validVis, updatedAt: todayStr() }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))
    ]);
    cloud.profile = { ...(cloud.profile || {}), mapVisibility: validVis };
    const visEl = document.getElementById('cp-map-visibility');
    if (visEl) visEl.value = validVis;
    renderCloudAuthUI();
    return { ok: true, mapVisibility: validVis };
  } catch (err) {
    const quota = isQuotaError(err);
    if (err?.message !== 'timeout') handleFirestoreError(err, OperationType.UPDATE, `users/${cloud.user.uid}`);
    return { ok: false, quotaExceeded: quota, timeout: err?.message === 'timeout', error: err?.message || 'failed' };
  }
}

async function deleteAllFromCloud(cards = [], relations = []) {
  if (!cloud.user || !db) return;
  updateSyncStatus('syncing');
  await runInChunks(cards, 5, async (c) => { await deleteCardFromCloud(c); return true; });
  await runInChunks(relations, 5, async (r) => { await deleteRelationFromCloud(r.id); return true; });
  updateSyncStatus('synced');
}

let gcalAccessToken = '';
let gcalTokenExpiresAt = 0;

async function fetchGoogleCalendarEvents(daysBack = 30) {
  if (!auth) return { ok: false, reason: 'not_initialized', message: 'クラウド認証の準備中です。数秒後にお試しください。' };
  if (!cloud.user) return { ok: false, reason: 'not_signed_in', message: '先にGoogleでログインしてください。' };
  let token = (gcalAccessToken && Date.now() < gcalTokenExpiresAt) ? gcalAccessToken : '';
  if (!token) {
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/calendar.readonly');
      if (cloud.user.email) provider.setCustomParameters({ login_hint: cloud.user.email });
      const res = await signInWithPopup(auth, provider);
      const cred = GoogleAuthProvider.credentialFromResult(res);
      token = cred?.accessToken || '';
      if (!token) return { ok: false, reason: 'no_token', message: 'Googleカレンダーのアクセス許可を取得できませんでした。' };
      gcalAccessToken = token;
      gcalTokenExpiresAt = Date.now() + 45 * 60 * 1000;
    } catch (err) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, reason: 'cancelled', message: 'Googleカレンダーの許可画面がキャンセルされました。' };
      }
      if (code === 'auth/popup-blocked') {
        return { ok: false, reason: 'popup_blocked', message: 'ポップアップがブロックされました。ブラウザのポップアップ許可をONにして再度お試しください。' };
      }
      return { ok: false, reason: 'auth_failed', message: `Googleカレンダーの許可に失敗しました（${code || err?.message || '不明なエラー'}）。` };
    }
  }
  const days = Math.max(7, Math.min(180, Number(daysBack) || 30));
  const now = new Date();
  const timeMin = new Date(now.getTime() - days * 86400000).toISOString();
  const timeMax = new Date(now.getTime() + 7 * 86400000).toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`;
  try {
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (resp.status === 401) {
      gcalAccessToken = '';
      gcalTokenExpiresAt = 0;
      return { ok: false, reason: 'token_expired', message: 'カレンダー認証の有効期限が切れました。もう一度ボタンを押して再許可してください。' };
    }
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = String(data?.error?.message || '');
      if (resp.status === 403 && /disabled|not been used|accessNotConfigured/i.test(errMsg)) {
        return {
          ok: false,
          reason: 'api_disabled',
          message: 'Google Cloudプロジェクト側で「Google Calendar API」がまだ有効化されていません。管理画面で有効化するとすぐ使えるようになります。'
        };
      }
      return { ok: false, reason: 'api_error', message: `Googleカレンダー取得エラー (HTTP ${resp.status})` };
    }
    const events = (Array.isArray(data.items) ? data.items : [])
      .filter((ev) => ev && ev.status !== 'cancelled')
      .map((ev) => {
        const startRaw = ev.start?.dateTime || ev.start?.date || '';
        const date = startRaw.slice(0, 10);
        const attendees = (Array.isArray(ev.attendees) ? ev.attendees : [])
          .filter((a) => a && !a.self)
          .map((a) => ({
            email: String(a.email || '').trim().toLowerCase(),
            displayName: String(a.displayName || '').trim()
          }));
        const videoUrl = ev.hangoutLink
          || (Array.isArray(ev.conferenceData?.entryPoints) ? (ev.conferenceData.entryPoints.find((e) => e.uri)?.uri || '') : '');
        return {
          id: String(ev.id || ''),
          date,
          summary: String(ev.summary || '').trim(),
          location: String(ev.location || '').trim(),
          description: String(ev.description || '').trim().slice(0, 400),
          videoUrl: String(videoUrl || '').trim(),
          attendees
        };
      })
      .filter((ev) => /^\d{4}-\d{2}-\d{2}$/.test(ev.date));
    return { ok: true, events };
  } catch (_) {
    return { ok: false, reason: 'network', message: 'Googleカレンダーへの通信に失敗しました。通信環境を確認してください。' };
  }
}

window.LinkCardCloud = {
  syncCard: syncCardToCloud,
  syncCardsBatch,
  deleteCard: deleteCardFromCloud,
  deleteAllFromCloud,
  syncRelation: syncRelationToCloud,
  deleteRelation: deleteRelationFromCloud,
  renderTeamCheckboxes,
  getProfile: () => cloud.profile,
  setMapVisibility,
  isQuotaExceeded: () => !!cloud.quotaExceeded,
  isSignedIn: () => !!cloud.user,
  hasServerOcr: () => !!cloud.hasServerOcr,
  callServerOcr: async (front, back) => apiFetch('/api/ocr', {
    method: 'POST',
    body: JSON.stringify({ front: front || '', back: back || '' })
  }),
  callAiTagCards: async (items) => apiFetch('/api/ai-tag-cards', {
    method: 'POST',
    body: JSON.stringify({ items: Array.isArray(items) ? items : [] })
  }),
  callAiBriefing: async (ctx) => apiFetch('/api/ai-briefing', {
    method: 'POST',
    body: JSON.stringify(ctx || {})
  }),
  callAiFollowup: async (ctx) => apiFetch('/api/ai-followup', {
    method: 'POST',
    body: JSON.stringify(ctx || {})
  }),
  callAiVoiceLog: async (payload) => apiFetch('/api/ai-voice-log', {
    method: 'POST',
    body: JSON.stringify(payload || {})
  }),
  fetchGoogleCalendarEvents,
  getMyCatalogStats: async () => apiFetch('/api/my-catalog-stats', { method: 'GET' }),
  deleteAccountAndAllData: async () => {
    const prevUid = cloud.user?.uid || syncMeta.uid;
    await apiFetch('/api/account/delete', { method: 'POST', body: JSON.stringify({}) });
    resetSyncCache(prevUid);
    try { await signOut(auth); } catch (_) {}
    await window.LinkCardApp?.clearLocalData?.(prevUid);
    await wipeFirestoreLocalCache();
    setTimeout(() => { try { window.location.reload(); } catch (_) {} }, 900);
    return true;
  },
  resetSyncCache,
  getTeams: () => cloud.teams || [],
  getPublicMapInfoForCard,
  openCardPublicMap,
  matchRegisteredCards: matchRegisteredCardsWithCloud,
  onViewChange: (view) => {
    if (view === 'share') {
      renderCloudAuthUI();
      matchRegisteredCardsWithCloud();
      renderFriendsPanel();
      renderTeamsPanel();
    }
  }
};

async function bootCloud() {
  if (!checkLocalhostGuard()) return;
  bindCloudEvents();
  try {
    const sp = new URLSearchParams(window.location.search);
    const inv = (sp.get('invite') || '').trim().toUpperCase();
    const tm = (sp.get('team') || '').trim().toUpperCase();
    if (inv || tm) {
      window.LinkCardApp?.setView?.('share');
      if (tm) {
        document.getElementById('share-tab-teams')?.click();
        const inp = document.getElementById('cloud-input-team-code');
        if (inp) inp.value = tm;
        setTimeout(() => toast(`チーム招待コード「${tm}」を入力しました。「参加」を押してください`), 300);
      } else if (inv) {
        const inp = document.getElementById('cloud-input-friend-code');
        if (inp) inp.value = inv;
        setTimeout(() => toast(`招待コード「${inv}」を入力しました。「繋がる」を押してください`), 300);
      }
      sp.delete('invite'); sp.delete('team');
      const nextQs = sp.toString();
      history.replaceState(null, '', window.location.pathname + (nextQs ? '?' + nextQs : '') + window.location.hash);
    }
  } catch (_) {}
  try {
    const cfgResp = await fetch('/api/config');
    const firebaseConfig = await cfgResp.json();
    cloud.hasServerOcr = !!firebaseConfig.hasServerOcr;
    window.dispatchEvent(new CustomEvent('linkcard:cloudstate'));
    const fbApp = initializeApp(firebaseConfig);
    auth = getAuth(fbApp);
    try {
      const redirRes = await getRedirectResult(auth);
      if (redirRes?.user) {
        toast(`${redirRes.user.displayName || 'ユーザー'}としてログインしました`);
      }
    } catch (redirErr) {
      console.warn('Redirect sign-in result warning:', redirErr?.code || redirErr?.message);
    }
    try {
      db = initializeFirestore(fbApp, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
      }, firebaseConfig.firestoreDatabaseId);
    } catch (_) {
      db = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
    }

    onAuthStateChanged(auth, async (user) => {
      cloud.user = user;
      window.dispatchEvent(new CustomEvent('linkcard:cloudstate'));
      if (!user) {
        clearSubscriptions();
        loadSyncMeta('');
        cloud.profile = null;
        cloud.quotaExceeded = false;
        quotaToastShown = false;
        cloud.connections = [];
        cloud.introIncoming = [];
        cloud.introOutgoing = [];
        cloud.teams = [];
        cloud.friendMapData = null;
        cloud.teamMapData = null;
        renderCloudAuthUI();
        renderCloudBadges();
        renderTeamCheckboxes([]);
        updateSyncStatus('');
        return;
      }
      loadSyncMeta(user.uid);
      renderCloudAuthUI();
      await ensureUserProfile(user);
      attachListeners(user);
    });
  } catch (err) {
    console.error('Cloud init error:', err);
  }
}

bootCloud();
