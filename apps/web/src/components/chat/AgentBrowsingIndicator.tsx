import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { resolveT3McpToolDefinition } from "@t3tools/shared/t3McpToolPresentation";
import { useGT } from "gt-react";
import { GlobeIcon } from "lucide-react";

import { browserMiniPlayerSource, usePreviewMiniPlayerStore } from "../../previewMiniPlayerStore";
import { previewStateAtom } from "../../previewStateStore";
import { useRightPanelStore } from "../../rightPanelStore";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** True while a running turn's latest tool call drives the T3 browser. */
export function agentIsBrowsing(
  isWorking: boolean,
  items: ReadonlyArray<ThreadStructureVisibleTurnItem>,
): boolean {
  if (!isWorking) return false;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!.item;
    if (item.type !== "dynamic_tool") continue;
    return resolveT3McpToolDefinition(item.toolName)?.icon === "browser";
  }
  return false;
}

export function AgentBrowsingIndicator(props: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const threadKey = scopedThreadKey(props.threadRef);
  const preview = useAtomValue(previewStateAtom(threadKey));
  const latestSession = Object.values(preview.sessions).reduce<
    (typeof preview.sessions)[string] | null
  >(
    (latest, session) =>
      latest === null || session.updatedAt > latest.updatedAt ? session : latest,
    null,
  );

  const openBrowser = () => {
    if (latestSession === null) return;
    const surface = useRightPanelStore
      .getState()
      .byThreadKey[threadKey]?.surfaces.find(
        (entry) => entry.kind === "preview" && entry.resourceId === latestSession.tabId,
      );
    if (surface) {
      useRightPanelStore.getState().revealSurface(props.threadRef, surface.id);
    } else {
      usePreviewMiniPlayerStore
        .getState()
        .open(props.threadRef, browserMiniPlayerSource(latestSession.tabId));
    }
  };

  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          aria-label={gt`Agent is using the browser. Open it`}
          disabled={latestSession === null}
          onClick={openBrowser}
          className="relative inline-flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-info/40 bg-info/10 px-2 text-info-foreground text-xs font-medium outline-none hover:bg-info/20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
        />
      }
      label={gt`Agent is using the browser. Click to watch`}
    >
      {/* A few pulses on appear; never loops, so the GPU idles while it stays up. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-full border border-info/60 motion-safe:animate-status-ping-brief"
      />
      <GlobeIcon aria-hidden className="size-3.5" />
      {gt({ context: "status pill: agent is driving the browser" })`Browsing`}
    </SharedTooltipTrigger>
  );
}
