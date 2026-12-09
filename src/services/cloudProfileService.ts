import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  LeaderboardEntry,
  PlayerLoadout,
  PlayerProfile,
  WeaponSkinId,
} from '../types/game';

export interface CloudUserBundle {
  profile: Partial<PlayerProfile>;
  loadout?: Partial<PlayerLoadout>;
}

function clampInt(
  val: number | undefined,
  minVal: number,
  maxVal: number
): number {
  const n = Math.floor(Number.isFinite(val) ? Number(val) : minVal);
  return Math.max(minVal, Math.min(maxVal, n));
}

function sanitizeCallsign(raw: string | undefined): string {
  const cleaned = (raw ?? 'OPERATOR-01').trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'OPERATOR-01';
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthState(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function loadCloudUserProfile(
  uid: string
): Promise<CloudUserBundle | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      profile: {
        callsign:
          typeof data.callsign === 'string'
            ? sanitizeCallsign(data.callsign)
            : undefined,
        xp: typeof data.xp === 'number' ? data.xp : undefined,
        level: typeof data.level === 'number' ? data.level : undefined,
        credits: typeof data.credits === 'number' ? data.credits : undefined,
        matchesPlayed:
          typeof data.matchesPlayed === 'number'
            ? data.matchesPlayed
            : undefined,
        wins: typeof data.wins === 'number' ? data.wins : undefined,
        totalKills:
          typeof data.totalKills === 'number' ? data.totalKills : undefined,
        totalDeaths:
          typeof data.totalDeaths === 'number' ? data.totalDeaths : undefined,
        totalHeadshots:
          typeof data.totalHeadshots === 'number'
            ? data.totalHeadshots
            : undefined,
        bestKillStreak:
          typeof data.bestKillStreak === 'number'
            ? data.bestKillStreak
            : undefined,
        unlockedSkins: Array.isArray(data.unlockedSkins)
          ? (data.unlockedSkins.filter(
              (s) => typeof s === 'string'
            ) as WeaponSkinId[])
          : undefined,
        recentMatches: Array.isArray(data.recentMatches)
          ? (data.recentMatches as PlayerProfile['recentMatches']).slice(0, 8)
          : undefined,
      },
      loadout:
        data.loadout && typeof data.loadout === 'object'
          ? (data.loadout as Partial<PlayerLoadout>)
          : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncCloudUserProfile(
  user: User,
  profile: PlayerProfile,
  loadout: PlayerLoadout
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = user.uid;
  const callsign = sanitizeCallsign(profile.callsign);
  const safeSkins = Array.from(new Set(profile.unlockedSkins)).slice(0, 32);
  const safeMatches = profile.recentMatches.slice(0, 8);

  const userPayload: Record<string, unknown> = {
    uid,
    callsign,
    xp: clampInt(profile.xp, 0, 1000000),
    level: clampInt(profile.level, 1, 500),
    credits: clampInt(profile.credits, 0, 10000000),
    matchesPlayed: clampInt(profile.matchesPlayed, 0, 1000000),
    wins: clampInt(profile.wins, 0, 1000000),
    totalKills: clampInt(profile.totalKills, 0, 5000000),
    totalDeaths: clampInt(profile.totalDeaths, 0, 5000000),
    totalHeadshots: clampInt(profile.totalHeadshots, 0, 5000000),
    bestKillStreak: clampInt(profile.bestKillStreak, 0, 1000),
    unlockedSkins: safeSkins,
    loadout,
    recentMatches: safeMatches,
    updatedAt: serverTimestamp(),
  };
  if (user.email) {
    userPayload.email = user.email.slice(0, 160);
  }
  if (user.photoURL) {
    userPayload.photoURL = user.photoURL.slice(0, 500);
  }

  const userPath = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), userPayload, { merge: false });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const leaderboardPayload = {
    uid,
    callsign,
    level: clampInt(profile.level, 1, 500),
    wins: clampInt(profile.wins, 0, 1000000),
    totalKills: clampInt(profile.totalKills, 0, 5000000),
    totalDeaths: clampInt(profile.totalDeaths, 0, 5000000),
    totalHeadshots: clampInt(profile.totalHeadshots, 0, 5000000),
    bestKillStreak: clampInt(profile.bestKillStreak, 0, 1000),
    updatedAt: serverTimestamp(),
  };

  const lbPath = `leaderboard/${uid}`;
  try {
    await setDoc(doc(db, 'leaderboard', uid), leaderboardPayload, {
      merge: false,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lbPath);
  }
}

export async function fetchLeaderboardTop20(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, 'leaderboard'),
      orderBy('totalKills', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        uid: typeof data.uid === 'string' ? data.uid : d.id,
        callsign:
          typeof data.callsign === 'string' ? data.callsign : 'OPERATOR',
        level: typeof data.level === 'number' ? data.level : 1,
        wins: typeof data.wins === 'number' ? data.wins : 0,
        totalKills: typeof data.totalKills === 'number' ? data.totalKills : 0,
        totalDeaths:
          typeof data.totalDeaths === 'number' ? data.totalDeaths : 0,
        totalHeadshots:
          typeof data.totalHeadshots === 'number' ? data.totalHeadshots : 0,
        bestKillStreak:
          typeof data.bestKillStreak === 'number' ? data.bestKillStreak : 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
