# Private history rule rollout

The Vercel web build does **not** publish Firestore rules. This branch restricts direct access to per-user session, task, and active-timer documents by authenticated UID in the rules source only. Do not treat those changes as protection for the deployed database.

Before publishing the rules, use an isolated Firebase project or emulator to verify same-account phone/tablet writes and snapshots, another account and signed-out access being denied, deleting history while offline then reconnecting, and guest focus in an offline browser. Check compatibility with installed Android clients before switching rules.

Legacy data is a separate migration: identify and move any old history from non-private storage into the correct owner's collections, verify the migration without exposing records, and apply an appropriate access policy and retention to the legacy storage. The existing public profile/community access is not made private by these three rules. No live rules or records were changed by this preview.
