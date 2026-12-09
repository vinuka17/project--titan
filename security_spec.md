# Project Titan Security Specification

## 1. Data Invariants
- `/users/{userId}` holds private PII (`email`, `photoURL`) alongside operator progression (`callsign`, `xp`, `level`, `credits`, `unlockedSkins`, `loadout`, `recentMatches`). Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may read, create, or update their own document. List queries on `/users` are strictly denied.
- `/leaderboard/{userId}` contains strictly non-PII combat rankings (`uid`, `callsign`, `level`, `wins`, `totalKills`, `totalDeaths`, `totalHeadshots`, `bestKillStreak`, `updatedAt`). Public reads and bounded list queries (`limit <= 20`) are allowed; writes require verified owner UID matching `{userId}` and strict server timestamp integrity (`updatedAt == request.time`).

## 2. Dirty Dozen Attack Payloads Blocked
1. Spoofed `uid` write to `/users/{otherUid}` -> DENIED (owner gate)
2. Unverified email (`email_verified: false`) creating `/users/{uid}` -> DENIED
3. Blanket `list` scraping `/users` -> DENIED
4. Shadow/ghost field injection (`isAdmin: true`) in `/users/{uid}` -> DENIED (`hasOnly`)
5. Oversized `callsign` (`> 16` chars) or `email` (`> 160` chars) -> DENIED
6. Unbounded `unlockedSkins` array (`> 32`) or `recentMatches` (`> 8`) -> DENIED
7. Client-forged `updatedAt` timestamp (`!= request.time`) -> DENIED
8. Negative or overflow `credits` / `totalKills` (`< 0` or above bounds) -> DENIED
9. Shadow PII leak (`email` field) inserted into `/leaderboard/{uid}` -> DENIED (`hasOnly`)
10. Unbounded `/leaderboard` collection scrape (`limit > 20`) -> DENIED
11. Mutating immutable `uid` on update -> DENIED (`incoming().uid == existing().uid`)
12. Invalid path ID (`userId` > 128 chars or non-alphanumeric characters) -> DENIED (`isValidId`)
