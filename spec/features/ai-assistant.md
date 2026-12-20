# AI-adaptable interface (AI)

The user changes the app's interface by **typing** to an assistant inside the app. Examples: "move this button to the right", "make this button round", "remove the rest timer", "add a timer here".

## How it works

- **AI-1 (Must)** The interface is built from a **library of blocks** (for example: rest timer, previous column, set row, chart card, start button, calendar) arranged by a per-user **layout config**. The assistant changes only this config (position, size, shape, colour, visibility of blocks, which blocks are on which screen). No code is downloaded or generated at runtime (App Store rule 2.5.2).
- **AI-2 (Must)** If the request can be done with existing blocks, it is applied **immediately** and shown to the user.
- **AI-3 (Must)** The layout config belongs to the user's account and syncs across devices (AC-2). Every user starts with the default layout from the Figma mockups.

## When the request cannot be done

- **AI-4 (Must)** The assistant says honestly what it can do now (part of it, or nothing) and that it has sent a request to the developer.
- **AI-5 (Must)** The request is filed automatically as a GitHub issue in this repository (label `ai-request`), with the user's words, the screen, and an anonymous user id. No personal data.
- **AI-6 (Must)** The factory builds the missing block; Sergey approves the new app version at the usual gates. When that version reaches the user, the assistant applies the requested change **for that user only** and tells them.

## Limits

- **AI-7 (Must)** The assistant can never delete, edit or hide workout data, templates or history; it changes only the interface.
- **AI-8 (Must)** Every change can be undone ("undo last change") and there is a **Reset to default layout** button in settings.
- **AI-9 (Must)** Core actions can never be removed entirely: start workout, log a set, finish workout, settings, the assistant itself.
- **AI-10 (Must)** MVP is free, with a limit of **20 assistant requests per user per day**; after that the assistant says when it is available again.
