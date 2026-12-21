import { z } from "zod";

const modelId = z.string().min(1).max(200);
export const reviewerSettings = z.object({
  backend: z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/u),
  model: z.object({ provider: modelId, model: modelId }).optional(),
  every: z.number().int().min(0).max(1000),
});
export const defaultReviewer: z.infer<typeof reviewerSettings> = {backend:"spawn",every:0};
const standard = new Map([["spawn","DSH"],["codex","Codex"],["claude-code","Claude Code"],["acp","ACP"]]);
type Provider = { start?:unknown; prepareContinuable?:unknown; continuable?:boolean; capabilities?:{agentOptions?:boolean;toolFilter?:boolean} };
export type Registry = { getProvider(id:string): Provider | undefined; list?(): string[]; startActivation?:unknown };
export type BackendOption = { id:string; label:string; status:"ready"|"disabled"|"incompatible"; detail?:string; modelOverride?:boolean };

export function reviewerBackends(registry?: Registry): BackendOption[] {
  const recognizable = typeof registry?.getProvider === "function";
  const supported = recognizable && typeof registry.startActivation === "function";
  const names = new Set([...standard.keys(), ...(recognizable && typeof registry.list === "function" ? registry.list() : [])]);
  return Array.from(names,id => {
    const option = {id,label:standard.get(id) ?? id};
    const unavailable = (status: "disabled" | "incompatible", detail: string) => ({ ...option, status, detail });
    if (!registry) return unavailable("disabled", "Enable DSH subagents in this profile.");
    if (!supported) return unavailable("incompatible", "DSH does not expose the subagent registration and start APIs required here.");
    const provider = registry.getProvider(id);
    if (!provider) return unavailable("disabled", "This adapter is not registered in the active profile. Check Plugins to enable it or see its load error.");
    if (typeof provider.start !== "function" && typeof provider.prepareContinuable !== "function" && provider.continuable !== true) {
      return unavailable("incompatible", "Adapter registered, but it has no compatible start interface.");
    }
    return {...option,status:"ready",modelOverride:provider.capabilities?.agentOptions === true};
  });
}
