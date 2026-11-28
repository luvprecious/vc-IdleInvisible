# IdleInvisible

A private Vencord user plugin that switches your status to **Invisible** after a configurable period without activity inside Discord. Moving the mouse, clicking, scrolling, typing, or touching the screen restores the status that was active before the plugin changed it.

## Install

This is a Vencord **user plugin** and requires a Vencord build from source. The standard Vencord installer does not load custom user plugins.

1. Extract the `idleInvisible` folder into `Vencord/src/userplugins/`.
2. From the Vencord source directory, run `pnpm build`.
3. Restart Discord and enable **IdleInvisible** in **Settings → Vencord → Plugins**.
4. Adjust **Minutes without activity inside Discord** in the plugin settings.

## Behaviour

- Counts mouse, keyboard, scrolling, and touch activity inside the Discord window.
- Defaults to five minutes; choose a delay from one to sixty minutes in plugin settings.
- Saves the status present when it switches to Invisible and restores it on the next activity.
- If you were already Invisible, it leaves the status alone.
- If you choose another status while away, the plugin gives up control instead of overwriting that choice.
- Disabling the plugin while it controls your status restores the captured status.

The activity listener is limited to the Discord window. It does not watch system-wide input when Discord is in the background.
