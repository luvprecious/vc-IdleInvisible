/*
 * IdleInvisible - Vencord user plugin
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { getUserSettingLazy } from "@api/UserSettings";
import definePlugin, { OptionType } from "@utils/types";
import { findStoreLazy } from "@webpack";
import { AuthenticationStore } from "@webpack/common";

type Status = "online" | "idle" | "dnd" | "invisible";

const statusSetting = getUserSettingLazy<Status>("status", "status")!;
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "wheel", "keydown", "touchstart", "touchmove"] as const;
const TICK_MS = 1000;

const settings = definePluginSettings({
    idleMinutes: {
        type: OptionType.SLIDER,
        description: "Minutes without activity on this device before switching to Invisible; another active Discord client restores your prior status and resets the timer",
        markers: [1, 3, 5, 10],
        default: 5,
        stickToMarkers: true
    }
});

interface Session {
    sessionId: string;
    active: boolean;
    status: string;
    clientInfo: {
        client: string;
    };
}

const SessionsStore = findStoreLazy("SessionsStore") as {
    getSessions(): Record<string, Session>;
};

let lastActivityAt = 0;
let previousStatus: Status | null = null;
let isManagingStatus = false;
let timer: number | undefined;
let handlingStatusChange = false;

function readStatus(): Status | null {
    try {
        return statusSetting.getSetting() ?? null;
    } catch (error) {
        console.error("[IdleInvisible] Could not read Discord status", error);
        return null;
    }
}

function hasOtherActiveClient(): boolean {
    try {
        const sessions = SessionsStore.getSessions();
        if (!sessions || typeof sessions !== "object") return false;

        const currentSessionId = AuthenticationStore.getSessionId();
        return Object.values(sessions).some(session =>
            session.active &&
            session.sessionId !== currentSessionId &&
            session.clientInfo?.client !== "unknown" &&
            session.status !== "offline"
        );
    } catch (error) {
        console.error("[IdleInvisible] Could not read Discord sessions", error);
        return false;
    }
}

async function writeStatus(status: Status): Promise<void> {
    handlingStatusChange = true;
    try {
        await statusSetting.updateSetting(status);
    } catch (error) {
        console.error(`[IdleInvisible] Could not set status to ${status}`, error);
    } finally {
        // Let Discord's setting update settle before the next poll.
        window.setTimeout(() => {
            handlingStatusChange = false;
        }, 250);
    }
}

function clearControlIfUserChangedStatus(): Status | null {
    const current = readStatus();
    if (isManagingStatus && current !== "invisible") {
        // A different status appeared while we were away. Treat it as the user's choice.
        isManagingStatus = false;
        previousStatus = null;
        lastActivityAt = Date.now();
    }
    return current;
}

async function checkIdle(): Promise<void> {
    if (handlingStatusChange) return;

    const current = clearControlIfUserChangedStatus();
    if (!current) return;

    if (hasOtherActiveClient()) {
        // Treat activity on another device as activity here too, so we don't
        // immediately switch back to Invisible when that device goes idle.
        lastActivityAt = Date.now();

        if (isManagingStatus && previousStatus && current === "invisible") {
            const restoreTo = previousStatus;
            isManagingStatus = false;
            previousStatus = null;
            await writeStatus(restoreTo);
        }
        return;
    }

    if (isManagingStatus) return;

    const idleForMs = Date.now() - lastActivityAt;
    if (idleForMs < settings.store.idleMinutes * 60_000) return;

    // Don't claim control when the user was already invisible.
    if (current === "invisible") return;

    previousStatus = current;
    isManagingStatus = true;
    await writeStatus("invisible");
}

async function onActivity(): Promise<void> {
    lastActivityAt = Date.now();

    if (!isManagingStatus) return;

    const current = readStatus();
    if (current === "invisible" && previousStatus && previousStatus !== "invisible") {
        const restoreTo = previousStatus;
        // Release ownership before the async update so a second input can't restore twice.
        isManagingStatus = false;
        previousStatus = null;
        await writeStatus(restoreTo);
    } else {
        // Preserve a status selected by the user while away.
        isManagingStatus = false;
        previousStatus = null;
    }
}

export default definePlugin({
    name: "IdleInvisible",
    description: "Switches to Invisible after inactivity on this device when no other Discord client is active. If another client becomes active, it restores your prior status and resets the timer.",
    dependencies: ["UserSettingsAPI"],
    settings,

    start() {
        lastActivityAt = Date.now();
        previousStatus = null;
        isManagingStatus = false;
        handlingStatusChange = false;

        for (const event of ACTIVITY_EVENTS) {
            document.addEventListener(event, onActivity, { capture: true, passive: true });
        }

        timer = window.setInterval(() => void checkIdle(), TICK_MS);
    },

    stop() {
        if (timer !== undefined) window.clearInterval(timer);
        timer = undefined;

        for (const event of ACTIVITY_EVENTS) {
            document.removeEventListener(event, onActivity, { capture: true });
        }

        // If disabled while we are managing Invisible, return to the captured status.
        if (isManagingStatus && readStatus() === "invisible" && previousStatus && previousStatus !== "invisible") {
            void writeStatus(previousStatus);
        }

        previousStatus = null;
        isManagingStatus = false;
    }
});

