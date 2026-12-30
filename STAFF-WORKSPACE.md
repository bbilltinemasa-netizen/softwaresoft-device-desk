# Staff workspace setup

For a new workspace with no owner, choose **First-time administrator setup**
on the sign-in screen. Enter the existing Device Desk setup key and choose a
password of at least 12 characters. The setup key may already be saved in your
trusted setup browser. After setup, sign in as `main-admin` with that password.
This route does not require email delivery.

The first verified email account that claims administrator access with the
existing staff cloud key becomes the main administrator. Claim this account
on your own trusted device before inviting staff. Keep the existing key private.
It is used for initial setup and administrator recovery.

1. Open Device Desk and use **Administrator email sign-in** to request
   a one-time link to your email. Tap the link in the same browser used to
   open Device Desk. It returns you to the desk automatically. Keep the link private.
2. Claim administrator access using the existing staff cloud key. The key
   saved on the setup browser can be used automatically. The first approved
   device uploads its local records when sync completes.
3. In **Settings → Staff access**, set your sign-in password. Use your
   administrator email as the username for this account.
4. Open **Manage staff and devices** to create staff logins. Give each staff
   member their username and initial password through a private channel.
5. On a new device, the staff member signs in and requests approval. Enter the
   displayed eight-digit code in **Manage staff and devices**, select the
   allowed actions and confirm the device.
6. Change permissions, revoke devices or reset a staff password from the same
   administrator panel. Password resets revoke that staff member's devices.

Approved devices sync while Device Desk is open and online. The desk reviews
conflicting edits to the same record before overwriting either version. Export
a backup before the first sync on each device, especially when existing local
records differ. Keep backups private. Browser storage is not encrypted, so use
trusted devices and separate operating-system accounts where appropriate.

The cloud service enforces permissions for writes. Approved staff can view
the shared workspace. Settings for business details and backup/restore require
their respective permissions. Staff and device management is reserved for
the main administrator. On sign-out, synced local records are cleared where
possible. If changes cannot be synced, the desk asks whether to keep the local
copy and sign out.

Each browser installation has its own device identity. Clearing browser storage
or changing browsers requires a new approval. Sign-in sessions are stored per
tab, so a closed browser may require signing in again.
