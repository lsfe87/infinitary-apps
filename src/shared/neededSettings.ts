import type { ActionName } from "./actions";
import type { BareMessage } from "./i18n/said";
import type { SETTINGS_SECTION_NAMES } from "./showActions";

/**
 * Which app settings a merged change can wait on (docs/task-board.md, "A
 * setting a change needs"). Your asks says a task needs one only while the
 * home can tell that it still holds its default, so a setting qualifies
 * when it lives with the first mate, holds one value for the whole app and
 * waits for the captain at its default. Every other catalog line names the
 * ground it is left out on, so a line added to the catalog does not compile
 * until it answers here.
 */
// i18n-exempt: grounds served to the crewmate naming a setting, never shown to a person
export const NOT_NEEDED = {
  act: "an act, not a setting that keeps a value",
  many: "one value for each project, account, computer, automation or other item, not one for the app",
  window: "kept by each window, so the first mate's computer cannot tell whether it changed",
  computer: "one computer's own, not the app's",
  acts: "already on or picked at its default, so no change waits for it",
  approval: "takes the captain's approval of each thing it allows, not one change of a setting",
} as const;

/**
 * Where a needed setting is: the Settings place Open setting lands on, and
 * the title Settings shows it under. A section alone is named where the
 * setting has no row of its own to land on.
 */
export type NeededSetting = {
  section: keyof typeof SETTINGS_SECTION_NAMES;
  item?: string;
  label: BareMessage;
};

export const NEEDED_SETTINGS = {
  "device-hours": { section: "devices", label: "settingsDevicesWorkHoursTitle" },
  "projects-folder": { section: "projects", label: "settingsProjectsFolderTitle" },
  "crew-actions": { section: "general", item: "crew-nothing", label: "settingsCrewActions" },
  "kept-files": {
    section: "general",
    item: "kept-working-files",
    label: "settingsGeneralKeptFiles",
  },
  "personal-resources": {
    section: "subscriptions",
    item: "personal-resources",
    label: "settingsSubscriptionsPersonalResourcesTitle",
  },
  "cost-limit": { section: "subscriptions", item: "cost-limit", label: "settingsCostLimitTitle" },
  "summary-point": {
    section: "subscriptions",
    item: "summary-point",
    label: "settingsSummaryPointTitle",
  },
  "decision-model": {
    section: "subscriptions",
    item: "decisions",
    label: "settingsDecisionsHeading",
  },
  "live-voice-style": {
    section: "subscriptions",
    item: "live-voice",
    label: "settingsLiveVoiceHeading",
  },
  notifications: "acts",
  "panels-switch": "acts",
  diagnostics: "acts",
  "firstmate-model": "acts",
  hooks: "approval",
  contribution: "approval",
  "decision-key": "approval",
  "custom-connection": "approval",
  "custom-connection-file": "approval",
  "private-site-allow": "approval",
  "secret-end-read": "approval",
  "plugin-consent": "approval",
  "account-keep-going": "approval",
  "account-use-saved-resets": "approval",
  "project-setup": "many",
  "project-remove": "act",
  "project-settings": "many",
  "project-move": "many",
  "project-name": "many",
  "project-tags": "many",
  "project-tag-check": "act",
  "project-runs-on": "many",
  "project-batch-answer": "act",
  "project-batch-control": "act",
  "project-file-apply": "act",
  "device-invite": "act",
  "device-remove": "act",
  "device-rename": "many",
  "device-ability": "many",
  "device-scheduler": "many",
  "device-update": "act",
  "device-sign-in": "act",
  "device-address": "act",
  "device-added-address": "many",
  "device-tailscale": "computer",
  "device-change-address": "many",
  "device-forge-sign-in": "act",
  "device-keep": "act",
  "device-fix-work": "act",
  "device-try-again": "act",
  "device-restart": "act",
  "home-move": "act",
  "home-move-cancel": "act",
  "standby-keep": "many",
  "copy-stop": "act",
  "keep-home": "act",
  "account-sign-in": "act",
  "account-rename": "many",
  "account-pause": "many",
  "account-prefer": "many",
  "account-use-on": "many",
  "account-budget": "many",
  "account-disconnect": "act",
  "account-use-reset": "act",
  "allowance-reader-offer": "act",
  "spent-start": "act",
  "firstmate-account": "many",
  "crew-slots": "many",
  "crew-speed": "many",
  "crew-reasoning": "many",
  "crew-slots-reset": "act",
  "model-pins": "many",
  "models-check": "act",
  "refresh-usage": "act",
  "decision-use-off": "many",
  runbook: "many",
  "runbook-copy": "act",
  "integration-add": "act",
  "integration-add-mcp": "act",
  "integration-remove": "act",
  "integration-settings": "many",
  "integration-action-rule": "many",
  "integration-group-rule": "many",
  "integration-key": "act",
  "integration-check": "act",
  "inbox-link": "act",
  "delete-outside": "act",
  "forge-commit-identity": "many",
  "forge-sign-out": "act",
  "sharing-ask": "act",
  purge: "act",
  "automation-edit": "many",
  "automation-state": "many",
  "automation-pause-all": "act",
  "automation-notes": "many",
  "automation-delete": "act",
  "automation-apply": "act",
  "kept-job-remove": "act",
  "kept-job-forget": "act",
  "kept-job-check": "act",
  "private-site-remove": "act",
  "secrets-page": "act",
  direction: "many",
  "task-actions": "act",
  settle: "act",
  "card-close": "act",
  recovery: "act",
  "ask-first-merge": "act",
  "show-card": "act",
  "card-aside": "act",
  "show-task": "act",
  "show-settings": "act",
  "show-whats-new": "act",
  "release-page": "act",
  "update-check": "act",
  "update-channel": "computer",
  "start-at-login": "computer",
  "show-in-dock": "computer",
  "panel-remove": "act",
  "panel-retry": "act",
  "panel-ask-again": "act",
  "ambient-own-style": "many",
  "own-theme": "many",
  theme: "window",
  font: "window",
  panel: "window",
  "voice-model": "window",
  dictation: "window",
  "window-wash": "window",
  "window-size": "window",
  "crew-model-names": "window",
  "crew-labels": "window",
  "crew-grouping": "window",
  "side-by-side-views": "window",
  "card-view": "window",
  "ambient-music": "window",
  "ambient-away": "window",
  "card-size": "window",
  language: "window",
  "usage-unit": "window",
  "key-reminders": "window",
  "panel-collapse": "window",
} as const satisfies Record<ActionName, NeededSetting | keyof typeof NOT_NEEDED>;

type Table = typeof NEEDED_SETTINGS;

/** A setting a change can name, by its action catalog name. */
export type NeededSettingName = {
  [N in ActionName]: Table[N] extends NeededSetting ? N : never;
}[ActionName];

export const NEEDED_SETTING_NAMES = (Object.keys(NEEDED_SETTINGS) as ActionName[]).filter(
  (name): name is NeededSettingName => typeof NEEDED_SETTINGS[name] === "object",
);

export function isNeededSetting(name: string): name is NeededSettingName {
  return (NEEDED_SETTING_NAMES as readonly string[]).includes(name);
}

export function neededSetting(name: NeededSettingName): NeededSetting {
  return NEEDED_SETTINGS[name];
}

/**
 * Why a story cannot name this setting, or null when it can. A name this
 * build's catalog lacks passes: a change that adds a setting names one only
 * the build holding the change knows.
 */
export function neededSettingRefusal(name: string): string | null {
  if (!Object.hasOwn(NEEDED_SETTINGS, name) || isNeededSetting(name)) return null;
  const ground = NOT_NEEDED[NEEDED_SETTINGS[name as ActionName] as keyof typeof NOT_NEEDED];
  // i18n-exempt: a refusal served to the crewmate, never shown to a person
  return `needsSetting "${name}" is ${ground}. Name one of ${NEEDED_SETTING_NAMES.join(", ")}, or a setting this change adds, or leave it out.`;
}
