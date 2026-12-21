# Security Specification — زمن للطلبات

## 1. Data Invariants
1. **Default Deny**: Unauthenticated users and unapproved signed-in users cannot read or write orders, couriers, invites, or settings.
2. **Manager Bootstrapping**: Only verified `rozan.tuch1@gmail.com` or UIDs explicitly listed in `/admins/{uid}` have manager privileges (`isAdmin()`).
3. **Locked Courier Accounts**: A courier can access orders ONLY if `/couriers/{request.auth.uid}` exists AND `active == true` AND `request.auth.token.email_verified == true`.
4. **Atomic Invite Redemption**: A signed-in user may create their own `/couriers/{uid}` document ONLY in the same Firestore batch that marks a valid, active, unclaimed `/courierInvites/{code}` as `claimed: true, claimedBy: uid`, matching the invite's name and restricted email (if set).
5. **Courier Isolation**: Active couriers can only `list` orders where `cid == request.auth.uid`, can `get` their own orders or a specific unassigned order by barcode, and cannot read or list other couriers' profiles or invites.
6. **Financial Integrity**: Active couriers cannot modify `fee`, `settled`, `xl`, `cust`, `phone`, `addr`, or reassign `cid` to another courier. Settled orders are locked for couriers (only admins can adjust).
7. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-assign Admin**: Courier tries `setDoc(doc(db, 'admins', courierUid), { uid: courierUid, email: 'x@y.com', createdAt: now })` -> `PERMISSION_DENIED`.
2. **Spoofed Unverified Admin Email**: User with `email: 'rozan.tuch1@gmail.com'` and `email_verified: false` tries reading `/orders` -> `PERMISSION_DENIED`.
3. **Self-Create Courier Without Invite**: Unapproved user tries `setDoc(doc(db, 'couriers', uid), { uid, name: 'Fake', active: true, inviteCode: '', ... })` -> `PERMISSION_DENIED`.
4. **Reuse Claimed Invite**: User tries redeeming an invite where `claimed == true` -> `PERMISSION_DENIED`.
5. **Email-Locked Invite Hijack**: User `other@gmail.com` tries redeeming an invite with `email: 'target@gmail.com'` -> `PERMISSION_DENIED`.
6. **Orphan Invite Claim (Non-Atomic)**: User sets `courierInvites/{code}` to `claimed: true` without creating `couriers/{uid}` in the same batch -> `PERMISSION_DENIED`.
7. **Suspended Courier Access**: Courier with `active: false` tries listing or updating their orders -> `PERMISSION_DENIED`.
8. **Courier Fee Tampering**: Active courier updates order `{ fee: 999999, updatedAt: now }` -> `PERMISSION_DENIED`.
9. **Courier Settlement Tampering**: Active courier updates order `{ settled: true, updatedAt: now }` -> `PERMISSION_DENIED`.
10. **Cross-Courier Order Scraping**: Active courier runs `getDocs(collection(db, 'orders'))` without `where('cid', '==', uid)` -> `PERMISSION_DENIED`.
11. **Shadow Field Injection**: User includes extra field `{ isVerified: true }` on order create or update -> `PERMISSION_DENIED`.
12. **Client Timestamp Spoofing**: User sends `createdAt: new Date(0)` or `updatedAt: new Date(0)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
