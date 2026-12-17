/**
 * Embedded roster used when both the configured URL and ./status.json fail.
 * Same shape as a status.json entry: id, name, role, avatar, state, task, updatedAt.
 */

export const DEMO_BOTS = [
  {
    id: "grok",
    name: "Grok",
    role: "Personal Assistant",
    avatar: "assets/avatars/grok.png",
    state: "working",
    task: "Building the Bot Office with Grok Build",
    updatedAt: "2026-12-17T15:33:35Z",
  },
  {
    id: "coder",
    name: "Coder",
    role: "Head Coder",
    avatar: "assets/avatars/coder.png",
    state: "idle",
    task: "Waiting to polish the office layout",
    updatedAt: "2026-12-17T15:33:35Z",
  },
];
