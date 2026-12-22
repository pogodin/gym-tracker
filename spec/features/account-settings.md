# Account, sync and settings (AC)

- **AC-1 (Must)** Sign-in with Apple, Google, or email. The app works offline; data is stored on the phone first and synced to the cloud when online. The app can be used without signing in; sync starts after sign-in, and the server refuses sync requests from people who have not signed in. **Signing out** first saves unsent changes to the account and then removes the data from the phone, so the next person on this phone does not see it. If the changes cannot be saved (for example offline), the app asks: **Stay signed in** or **Sign out anyway** (unsent changes are then lost).
- **AC-2 (Must)** Signing in on a second device shows the same data, including the user's personalised interface (AI-3). Deleting the app and signing in again restores everything.
- **AC-3 (Must)** Units: **lb by default**, switchable to kg in settings at any time. Switching converts the display of all past data; nothing is re-entered.
- **AC-4 (Must)** Theme: light or dark (default: follow the phone).
- **AC-5 (Must)** Export all data as a file (JSON) and import it back. *(exists)* Import **merges**: an item that is also in the file takes the file's content; items that are not in the file stay, including sets logged after the export; an exercise with the same name as one on the phone is reused. A file that cannot be read changes nothing.
- **AC-6 (Must)** Delete account and all data, with confirmation (store requirement). Order: the data in the cloud is deleted first, then the data on the phone, then the login. If the login cannot be deleted, the app says so and the data is still gone.
- **AC-7 (Must)** UI language: English only.
- **AC-8 (Must)** Plate calculator settings: bar weight and available plates (WR-18).
