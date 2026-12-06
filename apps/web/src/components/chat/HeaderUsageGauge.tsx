import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import type { ThreadPanelPresentation } from "../../rightPanelLayout";
import { PopoverCreateHandle, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle";
import type { ThreadDetailsUsageInput } from "./ThreadDetailsUsage";
import { headlineLimit, resolveThreadDetailsLimits, usageTone } from "./ThreadDetailsUsage.logic";

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** The thread provider's headline limit beside the panel toggles; opens the details card on usage. */
export function HeaderUsageGauge({
  environmentId,
  providerInstanceId,
  model,
  providers,
  sources,
  pressed,
  presentation,
  popoverHandle,
  onPress,
}: Omit<ThreadDetailsUsageInput, "contextWindow"> & {
  readonly environmentId: EnvironmentId;
  readonly pressed: boolean;
  readonly presentation: ThreadPanelPresentation;
  readonly popoverHandle: ReturnType<typeof PopoverCreateHandle>;
  /** Inline: toggles the card on usage. Popover: only picks the usage view; the trigger opens it. */
  readonly onPress: () => void;
}) {
  const gt = useGT();
  const nowMinute = useNowMinute();
  const now = Date.parse(`${nowMinute}:00Z`);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const limits = resolveThreadDetailsLimits(providerInstanceId, model, providers, sources, now);
  const head = headlineLimit(limits, now);
  // A failed read stays visible so a proxy or network hiccup is not mistaken for a missing gauge.
  const failed =
    head === null &&
    limits?.kind === "instance" &&
    limits.limits.unavailable?.reason === "probeFailed";
  if (head === null && !failed) return null;
  const tone = head === null ? null : usageTone(head.left, head.pace);
  const label =
    head === null
      ? gt`Could not read usage limits. Click to check again.`
      : gt`${{ label: head.label }}: ${{ left: head.left }}% left`;
  const press = () => {
    onPress();
    if (failed) {
      void refreshUsageLimits(environmentId, () =>
        refreshProviders({ environmentId, input: { limitsOnly: true } }),
      );
    }
  };
  const toggle = (
    <Toggle
      className="shrink-0 [-webkit-app-region:no-drag]"
      pressed={pressed}
      onPressedChange={presentation === "popover" ? undefined : press}
      onClick={presentation === "popover" ? press : undefined}
      aria-label={label}
      variant="ghost"
      size="sm"
    >
      <span
        className={cn(
          "flex items-center gap-1 text-xs tabular-nums",
          tone === "error"
            ? "text-error"
            : tone === "warning"
              ? "text-warning-foreground"
              : "text-muted-foreground",
        )}
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 -rotate-90">
          <circle
            cx="8"
            cy="8"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="2"
            className="stroke-current opacity-25"
          />
          {head === null ? null : (
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
              className="stroke-current"
              strokeDasharray={`${(head.left / 100) * RING_LENGTH} ${RING_LENGTH}`}
            />
          )}
        </svg>
        {head === null ? "–" : `${head.left}%`}
      </span>
    </Toggle>
  );
  return (
    <SharedTooltipTrigger
      render={<span className="me-1.5 flex shrink-0" />}
      label={label}
      side="bottom"
    >
      {presentation === "popover" ? (
        <PopoverTrigger handle={popoverHandle} render={toggle} />
      ) : (
        toggle
      )}
    </SharedTooltipTrigger>
  );
}
