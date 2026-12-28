import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import {
  getFirestore, collection, doc, setDoc, addDoc, updateDoc, deleteDoc,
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
const genInviteCode = (prefix = 'LC') => `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
const toast = (msg) => window.LinkCardApp?.showToast?.(msg);

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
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
  if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
  return data;
}

function clearSubscriptions() {
  cloud.unsubs.forEach((u) => { try { u(); } catch (_) {} });
  cloud.unsubs = [];
}

const CLOUD_PHOTO_MAX_CHARS = 140000;
const CLOUD_AVATAR_MAX_CHARS = 45000;
const backfilledPhotoIds = new Set();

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
    auto: !!ct?.auto
  }));
  const safeCareers = (Array.isArray(c.careers) ? c.careers : []).slice(0, 20).map((cr) => ({
    id: String(cr?.id || '').slice(0, 64),
    date: String(cr?.date || todayStr()).slice(0, 20),
    company: String(cr?.company || '').slice(0, 120),
    title: String(cr?.title || '').slice(0, 80)
  }));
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
    email: String(c.email || '').slice(0, 120),
    zip: String(c.zip || '').slice(0, 20),
    address: String(c.address || '').slice(0, 200),
    url: String(c.url || '').slice(0, 240),
    event: String(c.event || '').slice(0, 80),
    memo: String(c.memo || '').slice(0, 1000),
    memoPublic: String(c.memoPublic || '').slice(0, 240),
    roleTags: (Array.isArray(c.roleTags) ? c.roleTags : []).slice(0, 10).map((s) => String(s).slice(0, 40)),
    traits: (Array.isArray(c.traits) ? c.traits : []).slice(0, 15).map((s) => String(s).slice(0, 40)),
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
  const uid = cloud.user.uid;
  const docId = cardDocIdFor(uid, c.id);
  const cardRef = doc(db, 'cards', docId);
  const payload = await buildFirestoreCardPayload(uid, c);
  try {
    const existing = await getDoc(cardRef);
    if (existing.exists()) {
      const { ownerId: _o, createdAt: _c, ...upd } = payload;
      await updateDoc(cardRef, upd);
    } else {
      await setDoc(cardRef, payload);
    }

    // Sync ① Silhouette / ② Public OK projection
    const sharedRef = doc(db, 'sharedNodes', `${uid}_${c.id}`);
    if (payload.shareLevel === 'silhouette' || payload.shareLevel === 'public_ok') {
      const isSil = payload.shareLevel === 'silhouette';
      await setDoc(sharedRef, {
        ownerId: uid,
        ownerName: (cloud.profile?.displayName || cloud.user.displayName || 'ユーザー').slice(0, 80),
        cardId: c.id,
        shareLevel: payload.shareLevel,
        roleLabel: (payload.industry || payload.roleTags[0] || payload.title || 'ビジネスパートナー').slice(0, 60),
        relationLabel: (payload.myRels[0] || '繋がり').slice(0, 40),
        event: payload.event.slice(0, 80),
        displayName: isSil ? '' : payload.name.slice(0, 80),
        company: isSil ? '' : payload.company.slice(0, 120),
        title: isSil ? '' : payload.title.slice(0, 80),
        memoPublic: payload.memoPublic.slice(0, 240),
        updatedAt: todayStr()
      });
    } else {
      await deleteDoc(sharedRef).catch(() => {});
    }

    // Sync ③ Team Merged Map cards
    const selectedTeams = new Set(payload.teamIds || []);
    for (const t of cloud.teams) {
      const tcRef = doc(db, 'teamCards', `${t.id}_${uid}_${c.id}`);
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
      } else {
        await deleteDoc(tcRef).catch(() => {});
      }
    }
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
    await deleteDoc(doc(db, 'cards', c.id)).catch(() => {});
    await deleteDoc(doc(db, 'sharedNodes', `${uid}_${c.id}`)).catch(() => {});
    for (const t of cloud.teams) {
      await deleteDoc(doc(db, 'teamCards', `${t.id}_${uid}_${c.id}`)).catch(() => {});
      await deleteDoc(doc(db, 'teamCards', `${t.id}_${c.id}`)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cards/${c.id}`);
  }
}

async function syncRelationToCloud(r, opts = {}) {
  if (!cloud.user || !db || !r?.id || r.fromId === r.toId) return true;
  const uid = cloud.user.uid;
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
    const existing = await getDoc(relRef);
    if (existing.exists()) {
      const { ownerId: _o, createdAt: _c, ...upd } = payload;
      await updateDoc(relRef, upd);
    } else {
      await setDoc(relRef, payload);
    }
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
    await deleteDoc(doc(db, 'relations', relId)).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `relations/${relId}`);
  }
}

async function syncAllLocalCardsToCloud() {
  const user = await ensureSignedIn();
  if (!user) return;
  const appState = window.LinkCardApp?.getState?.();
  if (!appState) return;
  toast('名刺と繋がりをクラウドへ同期中...');
  let okCards = 0, failCards = 0, failRels = 0;
  for (const c of appState.cards) {
    const ok = await syncCardToCloud(c, { silent: true });
    if (ok) okCards++; else failCards++;
  }
  for (const r of appState.relations) {
    const ok = await syncRelationToCloud(r, { silent: true });
    if (!ok) failRels++;
  }
  if (failCards === 0 && failRels === 0) {
    toast(`☁ ${okCards}枚の名刺と繋がりをクラウド同期しました！`);
  } else {
    toast(`☁ ${okCards}枚を同期しました（一部エラー: 名刺${failCards}件 / 繋がり${failRels}件）`);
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
        mapVisibility: 'cards_auto',
        updatedAt: todayStr()
      };
      await setDoc(ref, profile);
      cloud.profile = { id: user.uid, ...profile };
    }
    renderCloudAuthUI();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

function attachListeners(user) {
  clearSubscriptions();
  const uid = user.uid;

  // Merge cloud cards into Link×Card state (keep local high-res photos when present, otherwise use cloud compressed photos)
  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'cards'), where('ownerId', '==', uid)),
    (snap) => {
      if (snap.empty) {
        matchRegisteredCardsWithCloud();
        return;
      }
      const app = window.LinkCardApp;
      if (!app) return;
      const st = app.getState();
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
        mergedMap.set(localId, app.migrateCard({
          ...(local || {}),
          ...remote,
          aliases: Array.isArray(remote.aliases) ? remote.aliases : (local?.aliases || []),
          photo: local?.photo || remote.photo || '',
          photoBack: local?.photoBack || remote.photoBack || '',
          avatarPhoto: local?.avatarPhoto || remote.avatarPhoto || '',
          contacts: Array.isArray(remote.contacts) && remote.contacts.length ? remote.contacts : (local?.contacts || []),
          careers: Array.isArray(remote.careers) && remote.careers.length ? remote.careers : (local?.careers || []),
          sns: { ...(local?.sns || {}), ...(remote.sns || {}) },
          conversation: { ...(local?.conversation || {}), ...(remote.conversation || {}) }
        }));
      });
      const merged = [...mergedMap.values()];
      const remoteIds = new Set(merged.map((c) => c.id));
      const localOnly = st.cards.filter((c) => !remoteIds.has(c.id));
      st.cards = [...merged, ...localOnly];
      app.save(false);
      app.refreshAll();
      matchRegisteredCardsWithCloud();
      if (needsPhotoBackfill.length) {
        (async () => {
          for (const card of needsPhotoBackfill) {
            await syncCardToCloud(card, { silent: true });
          }
        })();
      }
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'cards')
  ));

  cloud.unsubs.push(onSnapshot(
    query(collection(db, 'relations'), where('ownerId', '==', uid)),
    (snap) => {
      if (snap.empty) return;
      const app = window.LinkCardApp;
      if (!app) return;
      const st = app.getState();
      const relMap = new Map();
      snap.docs.forEach((d) => {
        const raw = d.data();
        const localId = extractLocalId(d.id, uid, raw.relId);
        relMap.set(localId, { ...raw, id: localId, customLabel: raw.label || '' });
      });
      const remoteRels = [...relMap.values()];
      const remoteIds = new Set(remoteRels.map((r) => r.id));
      const localOnly = st.relations.filter((r) => !remoteIds.has(r.id));
      st.relations = [...remoteRels, ...localOnly];
      app.save(false);
      app.refreshAll();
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

async function matchRegisteredCardsWithCloud() {
  if (!cloud.user) {
    cloud.matchedUsers = [];
    renderFriendsPanel();
    return;
  }
  const appState = window.LinkCardApp?.getState?.();
  if (!appState) return;
  const emails = [...new Set(
    (appState.cards || [])
      .map((c) => String(c.email || '').trim().toLowerCase())
      .filter((e) => e.includes('@'))
  )];
  if (!emails.length) {
    cloud.matchedUsers = [];
    renderFriendsPanel();
    return;
  }
  try {
    const res = await apiFetch('/api/cards/match-users', {
      method: 'POST',
      body: JSON.stringify({ emails })
    });
    cloud.matchedUsers = Array.isArray(res.matches) ? res.matches : [];
  } catch (err) {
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

  // 登録済み名刺から見つかった公開マップ（リアルユーザー一致 ＋ サンプル体験）
  const appCards = window.LinkCardApp?.getState?.()?.cards || [];
  const cardMapEntries = [];
  const seenUids = new Set();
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
  for (const c of appCards) {
    const demo = getDemoMapForCard(c);
    if (demo && !seenUids.has(demo.demoId)) {
      seenUids.add(demo.demoId);
      cardMapEntries.push({
        key: demo.cardId,
        kind: 'demo',
        name: c.name || demo.profile.displayName,
        company: c.company || demo.profile.company,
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
        </div>`;
      }).join('');
      reqEl.querySelectorAll('[data-approve-intro]').forEach((b) => {
        b.onclick = async () => {
          const reply = prompt('相手に伝える紹介メッセージや連絡方法を入力してください', 'ぜひお繋ぎします！都合の良い日程を教えてください。');
          if (reply === null) return;
          try {
            await updateDoc(doc(db, 'introRequests', b.dataset.approveIntro), { status: 'approved', replyNote: reply.slice(0, 500) });
            toast('紹介リクエストを承認しました！');
          } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `introRequests/${b.dataset.approveIntro}`); }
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

function renderFriendMapSvg() {
  const data = cloud.friendMapData;
  const svg = document.getElementById('cloud-friend-svg');
  const empty = document.getElementById('cloud-friend-empty');
  if (!svg || !data) return;
  empty?.classList.add('hidden');
  document.getElementById('cloud-friend-map-title').textContent = `${data.profile.displayName}さんの共有マップ`;
  document.getElementById('cloud-friend-map-sub').textContent = `シルエット ${data.nodes.filter((n) => n.shareLevel === 'silhouette').length}名 / 公開OK ${data.nodes.filter((n) => n.shareLevel === 'public_ok').length}名（ノードをタップで紹介リクエスト）`;

  const cx = 460, cy = 280;
  let html = '';
  data.nodes.forEach((n, i) => {
    const angle = (i / Math.max(1, data.nodes.length)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.round(cx + Math.cos(angle) * 265);
    const y = Math.round(cy + Math.sin(angle) * 180);
    const isSil = n.shareLevel === 'silhouette';
    html += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${isSil ? '#6366f1' : '#10b981'}" stroke-width="2" ${isSil ? 'stroke-dasharray="5,4"' : ''} />`;
    html += `
      <g class="graph-node" data-friend-node="${esc(n.id)}" transform="translate(${x}, ${y})">
        <circle r="28" fill="${isSil ? '#eef2ff' : '#ecfdf5'}" stroke="${isSil ? '#4f46e5' : '#16a34a'}" stroke-width="2.5" ${isSil ? 'stroke-dasharray="4,3"' : ''} />
        <text text-anchor="middle" y="4" fill="${isSil ? '#3730a3' : '#065f46'}" font-size="11" font-weight="700">${isSil ? '👤' : esc(n.displayName.slice(0, 2))}</text>
        <rect x="-68" y="33" width="136" height="34" rx="8" fill="#ffffff" stroke="${isSil ? '#c7d2fe' : '#a7f3d0'}" />
        <text text-anchor="middle" y="48" fill="#1d1d1f" font-size="11" font-weight="700">${isSil ? `【${esc(n.roleLabel.slice(0, 9))}】` : esc(n.displayName.slice(0, 10))}</text>
        <text text-anchor="middle" y="61" fill="#6e6e73" font-size="10">${isSil ? 'タップで紹介依頼' : esc((n.company || n.roleLabel).slice(0, 11))}</text>
      </g>`;
  });
  html += `
    <g transform="translate(${cx}, ${cy})">
      <circle r="34" fill="#0071e3" stroke="#ffffff" stroke-width="3" />
      <text text-anchor="middle" y="4" fill="#ffffff" font-size="12" font-weight="700">${esc(data.profile.displayName.slice(0, 4))}</text>
    </g>`;
  if (!data.nodes.length) {
    html += `<text x="${cx}" y="${cy + 75}" text-anchor="middle" fill="#6e6e73" font-size="13">まだシルエット・公開OKに設定された名刺がありません</text>`;
  }
  svg.innerHTML = html;
  svg.querySelectorAll('[data-friend-node]').forEach((g) => {
    g.onclick = () => {
      const node = data.nodes.find((x) => x.id === g.dataset.friendNode);
      if (!node) return;
      cloud.pendingIntroTarget = { node, owner: data.profile };
      const isSil = node.shareLevel === 'silhouette';
      document.getElementById('cloud-intro-summary').innerHTML = isSil
        ? `<div class="font-bold">👤 シルエット人脈：【${esc(node.roleLabel)}】</div>
           <div class="text-[var(--muted-foreground)]">${esc(data.profile.displayName)}さんの「${esc(node.relationLabel)}」</div>
           ${node.memoPublic ? `<div class="pt-1">“${esc(node.memoPublic)}”</div>` : ''}`
        : `<div class="font-bold">🌐 公開OK人脈：${esc(node.displayName)}</div>
           <div class="text-[var(--muted-foreground)]">${esc([node.company, node.title].filter(Boolean).join(' '))}（${esc(node.roleLabel)}）</div>
           ${node.memoPublic ? `<div class="pt-1">“${esc(node.memoPublic)}”</div>` : ''}`;
      document.getElementById('cloud-intro-message').value = `${data.profile.displayName}さん、ぜひこの「${node.roleLabel}」の方をご紹介いただけないでしょうか？`;
      document.getElementById('modal-cloud-intro').classList.remove('hidden');
    };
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
    renderTeamMapSvg();
  } catch (err) { toast(err.message); }
}

function renderTeamMapSvg() {
  const data = cloud.teamMapData;
  const svg = document.getElementById('cloud-team-svg');
  const empty = document.getElementById('cloud-team-empty');
  const codeWrap = document.getElementById('cloud-team-code-wrap');
  if (!svg || !data) return;
  empty?.classList.add('hidden');
  codeWrap?.classList.remove('hidden');
  document.getElementById('cloud-team-active-code').textContent = data.team.inviteCode;
  document.getElementById('cloud-team-map-title').textContent = `${data.team.name} — 合体人脈マップ`;
  document.getElementById('cloud-team-map-sub').textContent = `メンバー ${(data.team.memberIds || []).length}名・共有名刺 ${data.teamCards.length}枚`;

  const members = data.team.memberIds || [];
  const namesMap = data.team.memberNames || {};
  const cx = 460, cy = 280;
  const mPos = {};
  members.forEach((mUid, i) => {
    const angle = (i / Math.max(1, members.length)) * Math.PI * 2 - Math.PI / 2;
    const r = members.length === 1 ? 0 : 120;
    mPos[mUid] = { x: Math.round(cx + Math.cos(angle) * r), y: Math.round(cy + Math.sin(angle) * r) };
  });

  let html = '';
  data.teamCards.forEach((tc, i) => {
    const mp = mPos[tc.ownerId] || { x: cx, y: cy };
    const angle = (i / Math.max(1, data.teamCards.length)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.round(cx + Math.cos(angle) * 320);
    const y = Math.round(cy + Math.sin(angle) * 215);
    html += `<line x1="${mp.x}" y1="${mp.y}" x2="${x}" y2="${y}" stroke="#f59e0b" stroke-width="1.8" />`;
    html += `
      <g transform="translate(${x}, ${y})">
        <circle r="22" fill="#fffbeb" stroke="#d97706" stroke-width="2.2" />
        <text text-anchor="middle" y="4" fill="#92400e" font-size="10" font-weight="700">${esc(tc.name.slice(0, 2))}</text>
        <rect x="-60" y="27" width="120" height="32" rx="7" fill="#ffffff" stroke="#fde68a" />
        <text text-anchor="middle" y="41" fill="#1d1d1f" font-size="11" font-weight="700">${esc(tc.name.slice(0, 9))}</text>
        <text text-anchor="middle" y="54" fill="#6e6e73" font-size="10">${esc((tc.company || tc.roleLabel || '').slice(0, 11))}</text>
      </g>`;
  });
  members.forEach((mUid) => {
    const mp = mPos[mUid];
    const mName = namesMap[mUid] || 'メンバー';
    html += `
      <g transform="translate(${mp.x}, ${mp.y})">
        <circle r="28" fill="#0071e3" stroke="#ffffff" stroke-width="3" />
        <text text-anchor="middle" y="4" fill="#ffffff" font-size="11" font-weight="700">${esc(mName.slice(0, 4))}</text>
      </g>`;
  });
  if (!data.teamCards.length) {
    html += `<text x="${cx}" y="${cy + 95}" text-anchor="middle" fill="#6e6e73" font-size="13">名刺の編集画面で「チーム合体マップへ共有」にチェックを入れると表示されます</text>`;
  }
  svg.innerHTML = html;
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
    const wipeLocal = confirm('ログアウトします。\nこの端末内に保存されている名刺データとAPIキーも消去しますか？（共有PC・他人の端末の場合は「OK」をおすすめします）');
    await signOut(auth);
    document.getElementById('modal-cloud-profile')?.classList.add('hidden');
    if (wipeLocal) {
      await window.LinkCardApp?.clearLocalData?.();
      toast('ログアウトし、この端末内の名刺データとAPIキーを消去しました');
    } else {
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
      document.getElementById('modal-cloud-profile')?.classList.add('hidden');
      toast('プロフィールと公開設定を保存しました');
    } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `users/${cloud.user.uid}`); }
  });

  // Invite code & connect
  document.getElementById('btn-cloud-copy-invite')?.addEventListener('click', () => {
    const code = cloud.profile?.inviteCode;
    if (!code) { toast('先にGoogleでログインしてください'); return; }
    navigator.clipboard?.writeText(code);
    toast(`招待コード「${code}」をコピーしました`);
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
}

async function syncCardsBatch(cards = [], relations = []) {
  if (!cloud.user || !db) return;
  for (const c of cards) {
    await syncCardToCloud(c, { silent: true });
  }
  for (const r of relations) {
    await syncRelationToCloud(r, { silent: true });
  }
  await matchRegisteredCardsWithCloud();
}

async function deleteAllFromCloud(cards = [], relations = []) {
  if (!cloud.user || !db) return;
  for (const c of cards) {
    await deleteCardFromCloud(c);
  }
  for (const r of relations) {
    await deleteRelationFromCloud(r.id);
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
    const cfgResp = await fetch('/api/config');
    const firebaseConfig = await cfgResp.json();
    const fbApp = initializeApp(firebaseConfig);
    auth = getAuth(fbApp);
    db = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);

    onAuthStateChanged(auth, async (user) => {
      cloud.user = user;
      if (!user) {
        clearSubscriptions();
        cloud.profile = null;
        cloud.connections = [];
        cloud.introIncoming = [];
        cloud.introOutgoing = [];
        cloud.teams = [];
        cloud.friendMapData = null;
        cloud.teamMapData = null;
        renderCloudAuthUI();
        renderCloudBadges();
        renderTeamCheckboxes([]);
        return;
      }
      await ensureUserProfile(user);
      attachListeners(user);
    });
  } catch (err) {
    console.error('Cloud init error:', err);
  }
}

bootCloud();
