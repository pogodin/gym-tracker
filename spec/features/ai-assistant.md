# AI-adaptable interface (AI)

The user changes the app's interface by **typing** to an assistant inside the app. Examples: "move this button to the right", "make this button round", "remove the rest timer", "add a timer here".

## How it works

- **AI-1 (Must)** The interface is built from a **library of blocks** (for example: rest timer, previous column, set row, chart card, start button, calendar) arranged by a per-user **layout config**. The assistant changes only this config (position, size, shape, colour, visibility of blocks, which blocks are on which screen). No code is downloaded or generated at runtime (App Store rule 2.5.2).
- **AI-2 (Must)** If the request can be done with existing blocks, it is applied **immediately** and shown to the user.
- **AI-3 (Must)** The layout config belongs to the user's account and syncs across devices (AC-2). Every user starts with the default layout from the Figma mockups.

## When the request cannot be done

- **AI-4 (Must)** The assistant says honestly what it can do now (part of it, or nothing) and that it has sent a request to the developer. It says "sent" only when the request was really passed on; otherwise it says that it could not pass it on and asks to try later.
- **AI-5 (Must)** The request is saved automatically in the server's own database, with the user's words, the screen, the app version and the block catalogue version. **It is never published**: the words do not go to GitHub or into the log of a run, and whoever builds the block sees no user id, name or email. The saved words are deleted with the account (AC-6). The same request on the same screen within 7 days counts as a repeat of the first one, not as new work. At most **5** requests per user and **20** for all users together in 24 hours; beyond that nothing is filed and AI-4 applies. Requests refused under AI-9 are not filed.
- **AI-6 (Must)** The factory builds the missing block; the developer approves the new app version at the usual gates. When that version reaches the user, the assistant applies the requested change **for that user only** and tells them: a note in the journal quotes the request and stays until the user taps OK. It happens when the app starts or is opened again, never during a workout, once per request, and can be undone like any change (AI-8). If the assistant cannot add the block by itself, the note says that the app can do it now and asks to request it again. The request belongs to the login that made it: after signing out, or signing in to another account, it is not delivered.

## Limits

- **AI-7 (Must)** The assistant can never delete, edit or hide workout data, templates or history; it changes only the interface. It is sent only the typed request, the screen, the layout, the versions of the app and its blocks, and the time zone; never workout data. A saved layout that cannot be read is replaced by the default one; single broken blocks are left out.
- **AI-8 (Must)** Every change can be undone ("undo last change") and there is a **Reset to default layout** button in settings.
- **AI-9 (Must)** Core actions can never be removed entirely: start workout, log a set, finish workout, settings, the assistant itself.
- **AI-10 (Must)** MVP is free, with a limit of **20 assistant requests per user per day**; after that the assistant says when it is available again. The server counts the requests; the day is the user's local day, taken from the server's clock and the phone's time zone, so changing the date on the phone gives no extra requests. Delivering an earlier request (AI-6) counts as one request; over the limit it waits. The assistant works without sign-in. To cap cost there is also a total for all users per UTC day: **1000 requests** and **4 million model tokens**; above it the assistant says it is busy. A request has 1 to **500** characters. A layout larger than **32 KB** is refused.
