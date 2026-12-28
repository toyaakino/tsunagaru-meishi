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
app.use(express.json({ limit: '1mb' }));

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
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId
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

// Fetch a connected friend's Silhouette & Opt-in Public map nodes (server-verified)
app.get('/api/friend-map/:targetUid', requireAuth, async (req, res) => {
  try {
    const callerUid = req.user.uid;
    const targetUid = String(req.params.targetUid || '').trim();
    if (!targetUid) return res.status(400).json({ error: 'targetUid is required' });

    if (targetUid !== callerUid) {
      const connSnap = await adminDb.collection('connections').doc(pairIdFor(callerUid, targetUid)).get();
      if (!connSnap.exists || connSnap.data().status !== 'accepted') {
        return res.status(403).json({ error: '相互承認された相手のみマップを閲覧できます' });
      }
    }

    const [userSnap, nodesSnap] = await Promise.all([
      adminDb.collection('users').doc(targetUid).get(),
      adminDb.collection('sharedNodes').where('ownerId', '==', targetUid).get()
    ]);

    const profile = userSnap.exists ? {
      uid: userSnap.id,
      displayName: userSnap.data().displayName || 'ユーザー',
      company: userSnap.data().company || '',
      title: userSnap.data().title || '',
      roleTags: userSnap.data().roleTags || []
    } : { uid: targetUid, displayName: 'ユーザー', company: '', title: '', roleTags: [] };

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

    return res.json({ profile, nodes });
  } catch (err) {
    console.error('friend-map error:', err);
    return res.status(500).json({ error: '相手マップの取得に失敗しました' });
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
