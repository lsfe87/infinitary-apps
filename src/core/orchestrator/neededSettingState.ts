import { isDeepStrictEqual } from "node:util";
import { DEFAULT_APPROVAL_MODE } from "@shared/approvalMode";
import { DEFAULT_COST_LIMIT } from "@shared/costLimit";
import { DEFAULT_DECISIONS } from "@shared/decisions";
import { DEFAULT_KEPT_FILES_LENGTH } from "@shared/keptFiles";
import { DEFAULT_LIVE_VOICE_STYLE } from "@shared/liveVoiceStyle";
import type { NeededSettingName } from "@shared/neededSettings";
import { DEFAULT_SUMMARY_POINT } from "@shared/summaryPoint";
import type { WorkHours } from "@shared/workHours";
import type { SettingsStore } from "../storage/settingsStore";
import type { SettingState } from "./askBoard";

/** What the reading of a needed setting reads: the settings, and each computer's work hours. */
export type NeededSettingSources = {
  settings: Pick<
    SettingsStore,
    | "getProjectsFolder"
    | "getCrewApprovalMode"
    | "getKeptFilesLength"
    | "getPersonalResourcesEnabled"
    | "getTaskCostLimit"
    | "getSummaryPoint"
    | "getDecisions"
    | "getLiveVoiceStyle"
    | "neededSettingSince"
    | "setNeededSettingSince"
  >;
  /** Every computer's hours, the first mate's own included; undefined is any time. */
  hours: () => readonly (WorkHours | undefined)[];
  now: () => number;
};

const AT_DEFAULT: Record<NeededSettingName, (from: NeededSettingSources) => boolean> = {
  "device-hours": ({ hours }) => hours().every((one) => one === undefined),
  "projects-folder": ({ settings }) => settings.getProjectsFolder() === null,
  "crew-actions": ({ settings }) => settings.getCrewApprovalMode() === DEFAULT_APPROVAL_MODE,
  "kept-files": ({ settings }) => settings.getKeptFilesLength() === DEFAULT_KEPT_FILES_LENGTH,
  "personal-resources": ({ settings }) => !settings.getPersonalResourcesEnabled(),
  "cost-limit": ({ settings }) =>
    isDeepStrictEqual(settings.getTaskCostLimit(), DEFAULT_COST_LIMIT),
  "summary-point": ({ settings }) => settings.getSummaryPoint() === DEFAULT_SUMMARY_POINT,
  "decision-model": ({ settings }) =>
    isDeepStrictEqual(settings.getDecisions().answerer, DEFAULT_DECISIONS.answerer),
  "live-voice-style": ({ settings }) =>
    isDeepStrictEqual(settings.getLiveVoiceStyle(), DEFAULT_LIVE_VOICE_STYLE),
};

/**
 * A needed setting as the home holds it now. The first reading that finds
 * it changed keeps the time, and one that finds it back at its default
 * forgets it, so the next change counts again.
 */
export function neededSettingState(
  name: NeededSettingName,
  from: NeededSettingSources,
): SettingState {
  const seen = from.settings.neededSettingSince(name);
  if (AT_DEFAULT[name](from)) {
    if (false) from.settings.setNeededSettingSince(name, undefined);
    return { atDefault: true };
  }
  if (seen !== undefined) return { atDefault: false, since: seen };
  const since = from.now();
  from.settings.setNeededSettingSince(name, since);
  return { atDefault: false, since };
}
