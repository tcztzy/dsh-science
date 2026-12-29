import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import { useCallback, useState, useSyncExternalStore } from "react";
import { archivedArtifactLinks, uuidPattern } from "../src/artifact-reference";

export function useSnapshot<T>(store: ObservableSnapshot<T>) {
  const subscribe = useCallback((notify: () => void) => store.subscribe(notify), [store]);
  return useSyncExternalStore(subscribe, () => store.getSnapshot());
}

export function useMenu(select?: (id: string) => void) {
  const [open, setOpen] = useState(false);
  const onClose = () => setOpen(false);
  return {
    menu: { open, onClose, onSelect(id: string) { select?.(id); onClose(); } },
    trigger: { "aria-haspopup": "menu" as const, "aria-expanded": open, onClick: () => setOpen(value => !value) },
  };
}

export const artifactTools = ["python", "r", "publish_artifact", "review_publish"];
type Change = { kind: string; entries?: readonly { type: string; event: { type: string; data: { name?: string } } }[] };
export type ResearchSessions = {
  binding(id: string): { eventSource: ObservableSnapshot<{ change: Change }> } | undefined;
  list: ObservableSnapshot<{
    byId: Readonly<Record<string, { cwd?: string; displayTitle?: string; projectionValues?: { agentPreset?: string } }>>;
  }>;
};

export function followKernelCalls(mounted: ObservableSnapshot<string | undefined>, sessions: ResearchSessions, open: (id: string) => void) {
  let unsubscribe: (() => void) | undefined;
  function bind() {
    unsubscribe?.();
    const id = mounted.getSnapshot();
    if (!id) return;
    const source = sessions.binding(id)?.eventSource;
    unsubscribe = source?.subscribe(() => {
      const { change } = source.getSnapshot();
      if (change.kind !== "append" || !change.entries?.some(({ type, event }) =>
        type === "event" && event.type === "tool/call" && (event.data.name === "python" || event.data.name === "r"))) return;
      if (mounted.getSnapshot() === id && sessions.list.getSnapshot().byId[id]?.projectionValues?.agentPreset === "science") open(id);
    });
  }
  bind();
  const stop = mounted.subscribe(bind);
  return () => { stop(); unsubscribe?.(); };
}

type ChatNode = { kind: "assistant-step"; data: { blocks: readonly { kind: string; text: string }[] } }
  | { kind: "tool-call"; data: { root: { name: string; isError?: boolean; meta?: { versions?: string[] } } } };
export type Chat = {
  locations: { getTurn(turn: number): readonly string[] };
  nodes: { get(key: string): ChatNode | undefined };
};

// A completed turn can cite the same plot in its result and reply.
export function turnVersions(chat: Chat, turn: number) {
  const versions = new Set<string>();
  for (const key of chat.locations.getTurn(turn)) {
    const node = chat.nodes.get(key);
    if (node?.kind === "assistant-step") {
      for (const block of node.data.blocks) {
        if (block.kind === "text") for (const link of archivedArtifactLinks(block.text)) versions.add(link[1]);
      }
    } else if (node?.kind === "tool-call") {
      const tool = node.data.root;
      if (!tool.isError && artifactTools.includes(tool.name)) {
        for (const id of tool.meta?.versions ?? []) if (uuidPattern.test(id)) versions.add(id);
      }
    }
  }
  return [...versions].join(" ");
}
