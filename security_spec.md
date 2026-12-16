# Security Specification & Payload-First Security TDD

## 1. Data Invariants
1. **Strict Tenant Isolation & PII Segregation**: Private user data under `/users/{userId}` (including `email`, `lessons`, `cards`, `conversations`, `dailyActivity`, `xpEvents`, `achievements`, `notifications`) is readable and writable ONLY by the verified owner (`request.auth.uid == userId`). Public/group rankings use `/leaderboard/{userId}` and `/groups/{groupId}/members/{memberId}` which explicitly forbid `email` or private fields.
2. **Anti-Farming & Idempotent XP Ledger**: `/users/{userId}/xpEvents/{eventId}` is append-only (`allow update: if false; allow delete: if false;`) and enforces deterministic IDs (`rd_<lessonId>`, `rv_<dateKey>_<cardId>`, `cv_<convId>`, `ms_<dateKey>_<missionId>`, `mb_<dateKey>`) and bounded XP amounts (`amount >= 1 && amount <= 350`).
3. **Group Membership Master Gate**: All group subcollections (`/groups/{groupId}/members/{memberId}`, `/duels/{duelId}`, `/events/{eventId}`) require verified membership in `/groups/{groupId}/members/$(request.auth.uid)` (or valid self-join on `/members/{uid}` when the parent group exists).
4. **Immutable Ownership & Temporal Integrity**: `uid`/`userId`/`ownerId` and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must match `request.time`.
5. **Terminal State Locking on Duels**: Once a `GroupDuel` reaches `status == 'completed'`, no further updates are permitted.
6. **No Blanket Listing**: `/users`, `/groups`, `/inviteCodes` forbid blanket `list` queries (`allow list: if false;`); `/leaderboard` allows `list` ONLY where `resource.data.isPublic == true`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/userA` or `/leaderboard/userA`.
2. Cross-user `get` by `userB` on `/users/userA` or `/users/userA/xpEvents/ev1`.
3. Unverified email user attempting to create `/users/userA` or `/leaderboard/userA`.
4. Identity spoofing: `userB` writing `/leaderboard/userA` or `/groups/g1/members/userA`.
5. Shadow field injection: creating `/leaderboard/userA` with `email: "a@b.com"` or `/users/userA` with `isAdmin: true`.
6. XP farming: creating `/users/userA/xpEvents/ev1` with `amount: 99999` (exceeds max 350) or updating an existing `xpEvent`.
7. Client-forged timestamp on `/users/userA/dailyActivity/2026-12-16` with `updatedAt` in the past.
8. Oversized ID poisoning: writing `/groups/${'x'.repeat(140)}` or invalid characters `../admin`.
9. Non-member reading `/groups/g1/duels/d1` or `/groups/g1/events/e1`.
10. Modifying a completed `GroupDuel` (`status == 'completed'`) to change `winnerId`.
11. Unpermitted `list` on `/users` or `/groups` or `/inviteCodes`, or listing private `/leaderboard` entries where `isPublic == false`.
12. Creating `/groups/g1/events/e1` with `actorUid: "userA"` while authenticated as `userB`.
