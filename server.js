'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));

if (!admin.apps.length) {
  admin.initializeApp({ projectId: firebaseConfig.projectId });
}
const adminAuth = admin.auth();
const adminDb = getFirestore(admin.app(), firebaseConfig.firestoreDatabaseId);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});
app.use('/api/ocr', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '256kb' }));

// Lightweight in-memory rate limiter for API protection (brute-force & enumeration defense)
function createRateLimiter(maxRequests, windowMs) {
  const buckets = new Map();
  return (req, res, next) => {
    const key = `${req.user?.uid || req.ip || 'anon'}:${req.path}`;
    const now = Date.now();
    const rec = buckets.get(key);
    if (!rec || now - rec.start > windowMs) {
      buckets.set(key, { start: now, count: 1 });
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) {
          if (now - v.start > windowMs) buckets.delete(k);
        }
      }
      return next();
    }
    rec.count += 1;
    if (rec.count > maxRequests) {
      return res.status(429).json({ error: 'リクエストが多すぎます。少し時間をおいてからお試しください' });
    }
    return next();
  };
}
const strictApiLimiter = createRateLimiter(15, 60 * 1000);
const ocrApiLimiter = createRateLimiter(30, 60 * 1000);
const normalApiLimiter = createRateLimiter(60, 60 * 1000);
app.use('/api/cards/match-users', strictApiLimiter);
app.use('/api/connections', strictApiLimiter);
app.use('/api/teams/join', strictApiLimiter);
app.use('/api/intro-requests', strictApiLimiter);
app.use('/api/ocr', ocrApiLimiter);
app.use('/api', normalApiLimiter);

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

function pairIdFor(uidA, uidB) {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

// Public web SDK configuration (safe public Firebase client config)
app.get('/api/config', (_req, res) => {
  res.json({
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
    appId: firebaseConfig.appId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    hasServerOcr: Boolean((process.env.GEMINI_API_KEY || '').trim())
  });
});

// Connect with another Link×Card user via their invite code
app.post('/api/connections/connect-by-code', requireAuth, async (req, res) => {
  try {
    const code = String(req.body?.inviteCode || '').trim().toUpperCase();
    if (!code || code.length < 4 || code.length > 16) {
      return res.status(400).json({ error: '招待コードを正しく入力してください' });
    }
    const callerUid = req.user.uid;
    const snap = await adminDb.collection('users').where('inviteCode', '==', code).limit(1).get();
    if (snap.empty) {
      return res.status(404).json({ error: 'その招待コードのユーザーが見つかりませんでした' });
    }
    const targetDoc = snap.docs[0];
    const target = targetDoc.data();
    if (targetDoc.id === callerUid) {
      return res.status(400).json({ error: '自分自身の招待コードは登録できません' });
    }

    const callerSnap = await adminDb.collection('users').doc(callerUid).get();
    const callerData = callerSnap.exists ? callerSnap.data() : {};
    const connId = pairIdFor(callerUid, targetDoc.id);
    const connRef = adminDb.collection('connections').doc(connId);
    const existing = await connRef.get();
    if (existing.exists) {
      const ex = existing.data();
      if (ex.status === 'accepted') {
        return res.status(200).json({ alreadyConnected: true, connection: { id: connId, ...ex } });
      }
      if (ex.targetId === callerUid) {
        await connRef.update({ status: 'accepted' });
        return res.status(200).json({ accepted: true, connection: { id: connId, ...ex, status: 'accepted' } });
      }
      return res.status(200).json({ alreadyPending: true, connection: { id: connId, ...ex } });
    }

    const newConn = {
      members: [callerUid, targetDoc.id].sort(),
      requesterId: callerUid,
      targetId: targetDoc.id,
      requesterName: callerData.displayName || req.user.name || 'ユーザー',
      targetName: target.displayName || 'ユーザー',
      requesterCompany: callerData.company || '',
      targetCompany: target.company || '',
      status: 'pending',
      createdAt: new Date().toISOString().slice(0, 10)
    };
    await connRef.set(newConn);
    return res.status(201).json({ created: true, connection: { id: connId, ...newConn } });
  } catch (err) {
    console.error('connect-by-code error:', err);
    return res.status(500).json({ error: '接続リクエストの送信に失敗しました' });
  }
});

async function canAccessTargetMap(callerUid, targetUid, targetUserData) {
  if (callerUid === targetUid) return { allowed: true, reason: 'self' };
  const vis = targetUserData?.mapVisibility || 'cards_auto';
  if (vis === 'private') {
    return { allowed: false, reason: 'private' };
  }
  const connSnap = await adminDb.collection('connections').doc(pairIdFor(callerUid, targetUid)).get();
  if (connSnap.exists && connSnap.data().status === 'accepted') {
    return { allowed: true, reason: 'connection' };
  }
  if (vis === 'cards_auto') {
    const targetEmails = new Set(
      (Array.isArray(targetUserData?.emails) ? targetUserData.emails : [])
        .map((e) => String(e || '').trim().toLowerCase())
        .filter(Boolean)
    );
    if (targetEmails.size > 0) {
      // Field projection avoids reading Base64 photos from Firestore (100x faster at scale)
      const callerCardsSnap = await adminDb.collection('cards')
        .where('ownerId', '==', callerUid)
        .select('email')
        .get();
      for (const docSnap of callerCardsSnap.docs) {
        const cardEmail = String(docSnap.data()?.email || '').trim().toLowerCase();
        if (cardEmail && targetEmails.has(cardEmail)) {
          return { allowed: true, reason: 'card_match' };
        }
      }
    }
  }
  return { allowed: false, reason: vis };
}

// Match caller's registered business card emails against Link×Card users (batched, no N+1)
app.post('/api/cards/match-users', requireAuth, async (req, res) => {
  try {
    const callerUid = req.user.uid;
    const rawEmails = Array.isArray(req.body?.emails) ? req.body.emails : [];
    const emails = [...new Set(
      rawEmails
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e) => e.includes('@') && e.length <= 120)
    )].slice(0, 500);

    if (!emails.length) return res.json({ matches: [] });

    const matchedUsers = new Map();
    const chunks = [];
    for (let i = 0; i < emails.length; i += 10) {
      chunks.push(emails.slice(i, i + 10));
    }
    const chunkSnaps = await Promise.all(
      chunks.map((chunk) => adminDb.collection('users').where('emails', 'array-contains-any', chunk).get())
    );
    chunkSnaps.forEach((snap, idx) => {
      const chunk = chunks[idx];
      snap.docs.forEach((d) => {
        if (d.id === callerUid) return;
        const u = d.data();
        if ((u.mapVisibility || 'cards_auto') === 'private') return;
        const uEmails = (Array.isArray(u.emails) ? u.emails : []).map((x) => String(x || '').trim().toLowerCase());
        const hitEmail = chunk.find((e) => uEmails.includes(e)) || '';
        if (hitEmail) {
          matchedUsers.set(d.id, { uid: d.id, user: u, matchedEmail: hitEmail });
        }
      });
    });

    const entries = [...matchedUsers.values()];
    if (!entries.length) return res.json({ matches: [] });

    // Batch-fetch connections in a single round-trip
    const connRefs = entries.map(({ uid }) => adminDb.collection('connections').doc(pairIdFor(callerUid, uid)));
    const connSnaps = await adminDb.getAll(...connRefs);

    // Parallel count() aggregation for sharedNodes (no document payload transfer)
    const countResults = await Promise.all(entries.map(async ({ uid, user }, idx) => {
      const vis = user.mapVisibility || 'cards_auto';
      const connSnap = connSnaps[idx];
      const isConnected = connSnap.exists && connSnap.data().status === 'accepted';
      const canViewMap = isConnected || vis === 'cards_auto';
      if (!canViewMap) return { isConnected, canViewMap, sharedCount: 0 };
      const agg = await adminDb.collection('sharedNodes').where('ownerId', '==', uid).count().get();
      return { isConnected, canViewMap, sharedCount: agg.data().count || 0 };
    }));

    const matches = entries.map(({ uid, user, matchedEmail }, idx) => ({
      uid,
      matchedEmail,
      displayName: user.displayName || 'ユーザー',
      company: user.company || '',
      title: user.title || '',
      mapVisibility: user.mapVisibility || 'cards_auto',
      isConnected: countResults[idx].isConnected,
      canViewMap: countResults[idx].canViewMap,
      sharedCount: countResults[idx].sharedCount
    }));
    return res.json({ matches });
  } catch (err) {
    console.error('match-users error:', err);
    return res.status(500).json({ error: '公開マップの照合に失敗しました' });
  }
});

// Fetch a connected or card-matched (auto-public) user's Silhouette & Opt-in Public map nodes
app.get('/api/friend-map/:targetUid', requireAuth, async (req, res) => {
  try {
    const callerUid = req.user.uid;
    const targetUid = String(req.params.targetUid || '').trim();
    if (!targetUid) return res.status(400).json({ error: 'targetUid is required' });

    const userSnap = await adminDb.collection('users').doc(targetUid).get();
    if (!userSnap.exists) {
      return res.status(404).json({ error: '対象ユーザーが見つかりませんでした' });
    }
    const targetData = userSnap.data();
    const access = await canAccessTargetMap(callerUid, targetUid, targetData);
    if (!access.allowed) {
      return res.status(403).json({
        error: '相手が「公開OK」に設定していないか、まだ承認されていません（名刺同期後にお試しください）'
      });
    }

    const nodesSnap = await adminDb.collection('sharedNodes').where('ownerId', '==', targetUid).get();

    const profile = {
      uid: userSnap.id,
      displayName: targetData.displayName || 'ユーザー',
      company: targetData.company || '',
      title: targetData.title || '',
      roleTags: targetData.roleTags || [],
      mapVisibility: targetData.mapVisibility || 'cards_auto'
    };

    // Defense-in-depth: strictly strip PII from silhouette nodes
    const nodes = nodesSnap.docs.map((d) => {
      const data = d.data();
      if (data.shareLevel === 'silhouette') {
        return {
          id: d.id,
          ownerId: data.ownerId,
          ownerName: data.ownerName || profile.displayName,
          shareLevel: 'silhouette',
          roleLabel: data.roleLabel || 'ビジネスパートナー',
          relationLabel: data.relationLabel || '繋がり',
          event: data.event || '',
          displayName: '',
          company: '',
          title: '',
          memoPublic: data.memoPublic || ''
        };
      }
      return {
        id: d.id,
        ownerId: data.ownerId,
        ownerName: data.ownerName || profile.displayName,
        shareLevel: 'public_ok',
        roleLabel: data.roleLabel || '公開人脈',
        relationLabel: data.relationLabel || '繋がり',
        event: data.event || '',
        displayName: data.displayName || '',
        company: data.company || '',
        title: data.title || '',
        memoPublic: data.memoPublic || ''
      };
    });

    return res.json({ profile, nodes, accessReason: access.reason });
  } catch (err) {
    console.error('friend-map error:', err);
    return res.status(500).json({ error: '相手マップの取得に失敗しました' });
  }
});

// Send an intro request to either a connected friend or a card-matched auto-public user
app.post('/api/intro-requests', requireAuth, async (req, res) => {
  try {
    const callerUid = req.user.uid;
    const toUid = String(req.body?.toUid || '').trim();
    const sharedNodeId = String(req.body?.sharedNodeId || '').trim();
    const message = String(req.body?.message || '').trim().slice(0, 500);
    if (!toUid || !sharedNodeId || !message) {
      return res.status(400).json({ error: 'メッセージを入力してください' });
    }
    if (toUid === callerUid) {
      return res.status(400).json({ error: '自分自身には送信できません' });
    }

    const [targetSnap, nodeSnap, callerSnap] = await Promise.all([
      adminDb.collection('users').doc(toUid).get(),
      adminDb.collection('sharedNodes').doc(sharedNodeId).get(),
      adminDb.collection('users').doc(callerUid).get()
    ]);
    if (!targetSnap.exists || !nodeSnap.exists || nodeSnap.data().ownerId !== toUid) {
      return res.status(404).json({ error: '対象の人脈が見つかりませんでした' });
    }
    const access = await canAccessTargetMap(callerUid, toUid, targetSnap.data());
    if (!access.allowed) {
      return res.status(403).json({ error: 'この相手へ紹介リクエストを送る権限がありません' });
    }

    const callerData = callerSnap.exists ? callerSnap.data() : {};
    const nodeData = nodeSnap.data();
    const payload = {
      fromUid: callerUid,
      fromName: String(callerData.displayName || req.user.name || 'ユーザー').slice(0, 80),
      fromCompany: String(callerData.company || '').slice(0, 120),
      toUid,
      toName: String(targetSnap.data().displayName || 'ユーザー').slice(0, 80),
      sharedNodeId,
      roleLabel: String(nodeData.roleLabel || 'ビジネスパートナー').slice(0, 60),
      message,
      status: 'pending',
      replyNote: '',
      createdAt: new Date().toISOString().slice(0, 10)
    };
    const docRef = await adminDb.collection('introRequests').add(payload);
    return res.status(201).json({ id: docRef.id, ...payload });
  } catch (err) {
    console.error('intro-requests error:', err);
    return res.status(500).json({ error: '紹介リクエストの送信に失敗しました' });
  }
});

// Join an invite-only team by inviteCode
app.post('/api/teams/join', requireAuth, async (req, res) => {
  try {
    const code = String(req.body?.inviteCode || '').trim().toUpperCase();
    if (!code || code.length < 4 || code.length > 16) {
      return res.status(400).json({ error: 'チーム招待コードを正しく入力してください' });
    }
    const callerUid = req.user.uid;
    const snap = await adminDb.collection('teams').where('inviteCode', '==', code).limit(1).get();
    if (snap.empty) {
      return res.status(404).json({ error: 'その招待コードのチームが見つかりませんでした' });
    }
    const teamDoc = snap.docs[0];
    const team = teamDoc.data();
    const callerSnap = await adminDb.collection('users').doc(callerUid).get();
    const callerName = (callerSnap.exists && callerSnap.data().displayName) || req.user.name || 'メンバー';

    const memberIds = Array.isArray(team.memberIds) ? [...team.memberIds] : [];
    if (!memberIds.includes(callerUid)) {
      if (memberIds.length >= 50) {
        return res.status(400).json({ error: 'このチームはメンバー上限（50名）に達しています' });
      }
      memberIds.push(callerUid);
    }
    const memberNames = { ...(team.memberNames || {}), [callerUid]: callerName };
    await teamDoc.ref.update({ memberIds, memberNames });
    return res.json({ team: { id: teamDoc.id, ...team, memberIds, memberNames } });
  } catch (err) {
    console.error('teams/join error:', err);
    return res.status(500).json({ error: 'チーム参加に失敗しました' });
  }
});

// Fetch merged map data for an invite-only team (verified member only)
app.get('/api/teams/:teamId/map', requireAuth, async (req, res) => {
  try {
    const callerUid = req.user.uid;
    const teamId = String(req.params.teamId || '').trim();
    const teamSnap = await adminDb.collection('teams').doc(teamId).get();
    if (!teamSnap.exists) return res.status(404).json({ error: 'チームが見つかりません' });
    const team = teamSnap.data();
    if (!Array.isArray(team.memberIds) || !team.memberIds.includes(callerUid)) {
      return res.status(403).json({ error: 'このチームのメンバーのみ閲覧できます' });
    }
    const cardsSnap = await adminDb.collection('teamCards').where('teamId', '==', teamId).get();
    const teamCards = cardsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return res.json({
      team: { id: teamSnap.id, ...team },
      teamCards
    });
  } catch (err) {
    console.error('teams/map error:', err);
    return res.status(500).json({ error: 'チーム合体マップの取得に失敗しました' });
  }
});

// Standard AI-OCR proxy (uses server-managed GEMINI_API_KEY; never exposed to clients)
let cachedServerGeminiModel = '';
const SERVER_OCR_PROMPT = `あなたは日本語・英語の名刺を正確に読み取るAI-OCRです。添付された名刺画像（表面・裏面）から情報を抽出し、必ず次のJSON形式のみで返してください。読み取れない項目は空文字 "" にしてください。
※「kana（氏名ふりがな）」と「companyKana（会社名ふりがな）」は、名刺にふりがなやローマ字が印字されていなくても、漢字・英語から最も自然な読みをひらがなで必ず予測して入力してください。
※固定電話（会社・代表・直通）は "phone"、携帯電話（090/080/070等）は "mobile" に分けて入れてください。
{
  "name": "氏名（姓と名の間に半角スペース1つ）",
  "kana": "氏名のふりがな（ひらがな・名刺に無くても漢字や英語から必ず予測、姓と名の間に半角スペース1つ）",
  "company": "会社名・団体名（正式名称）",
  "companyKana": "会社名・団体名のふりがな（ひらがな・名刺に無くても必ず予測）",
  "branch": "支店・拠点・営業所名（例: 富山支店 / 東京本社。無ければ空文字）",
  "department": "部署1（上位の部署・本部名、例: 法人営業本部）",
  "department2": "部署2（下位の部署・課・チーム名、例: 第一営業部。1つしかなければ空文字）",
  "title": "役職のみ（例: 課長 / 代表取締役）",
  "qualifications": "名刺に記載されている主な資格（例: 税理士 / 一級建築士 / 宅地建物取引士。複数あればスラッシュ区切り、無ければ空文字）",
  "phone": "会社の固定電話・代表番号（半角ハイフン付き）",
  "mobile": "携帯電話番号（090/080/070等、無ければ空文字、半角ハイフン付き）",
  "email": "メールアドレス",
  "url": "WebサイトURL（https://から）",
  "zip": "郵便番号のみ（XXX-XXXX 形式、〒記号は不要）",
  "address": "郵便番号を除いた住所（都道府県から建物名まで）",
  "industry": "業種・ジャンル（IT・Web / 金融・銀行 / 建設・不動産 / 士業 / コンサル / 製造・メーカー / 医療・福祉 / 飲食・小売 / 保険 など簡潔に1つ）"
}`;

app.post('/api/ocr', requireAuth, async (req, res) => {
  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(503).json({ error: '標準AI読み取りは現在未設定です' });
    }
    const toInlinePart = (dataUrl) => {
      if (typeof dataUrl !== 'string' || !dataUrl) return null;
      const m = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!m || m[2].length > 5 * 1024 * 1024) return null;
      return { inlineData: { mimeType: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], data: m[2] } };
    };
    const parts = [{ text: SERVER_OCR_PROMPT }];
    const frontPart = toInlinePart(req.body?.front);
    const backPart = toInlinePart(req.body?.back);
    if (frontPart) parts.push(frontPart);
    if (backPart) parts.push(backPart);
    if (parts.length < 2) {
      return res.status(400).json({ error: '有効な名刺画像（JPEG/PNG/WebP）を送信してください' });
    }

    const preferredModels = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.0-flash-lite', 'gemini-2.0-flash'];
    const models = cachedServerGeminiModel
      ? [cachedServerGeminiModel, ...preferredModels.filter((m) => m !== cachedServerGeminiModel)]
      : preferredModels;

    let lastErr = 'AI読み取りに失敗しました';
    for (const model of models.slice(0, 4)) {
      const genCfg = { temperature: 0.1, responseMimeType: 'application/json' };
      if (/gemini-2\.5-flash/i.test(model) && !/lite/i.test(model)) {
        genCfg.thinkingConfig = { thinkingBudget: 0 };
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: JSON.stringify({ contents: [{ parts }], generationConfig: genCfg }),
            signal: ctrl.signal
          }
        );
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          cachedServerGeminiModel = model;
          return res.json({ parsed, model });
        }
        lastErr = `AIサービスエラー (HTTP ${resp.status})`;
        if (resp.status !== 404 && resp.status !== 400 && resp.status !== 429) break;
      } catch (e) {
        clearTimeout(timer);
        lastErr = e.name === 'AbortError' ? 'タイムアウト(15秒)' : '通信エラー';
      }
    }
    return res.status(502).json({ error: lastErr });
  } catch (err) {
    console.error('ocr proxy error:', err?.message || 'unknown');
    return res.status(500).json({ error: 'AI名刺読み取りに失敗しました' });
  }
});

// Serve static assets
app.get('/favicon.svg', (_req, res) => res.sendFile(path.join(__dirname, 'favicon.svg')));
app.get('/apple-touch-icon.png', (_req, res) => res.sendFile(path.join(__dirname, 'apple-touch-icon.png')));
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`Link×Card Cloud listening at http://localhost:${PORT}`);
});
