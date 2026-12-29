import type {} from "@deepseek-ai/dsh-tools";
import { apply as nativeRegistry } from "@deepseek-ai/dsh-tool-registry-native";
import type { ReviewBinding } from "./reviewer-settings.js";
import type { ResearchStore } from "./research.js";
import { reviewEvidence, type EvidenceHost } from "./review-evidence.js";
import { reviewOutputs } from "./review-output.js";

type Scope = Parameters<typeof nativeRegistry>[0];
type ReviewAgent = {
  id:string;
  session:{header:{cwd:string}};
  ctx:Scope;
};

// Apply the same policy to an initial run and every native resume, before any input.
export function restrictReviewer(agent:ReviewAgent, binding:ReviewBinding, store:ResearchStore, host:EvidenceHost) {
  const {session,ctx,id}=agent;
  const tools=[reviewEvidence(store,binding,host),...reviewOutputs(store,id)];
  const allow=tools.map(tool=>tool.name);
  nativeRegistry(ctx,{allow});
  const policy=ctx.get("sandboxPolicy") as {resolve(request:{session:typeof session}):{mode:string}};
  const presets=ctx.get("permissionPresets") as {set(s:typeof session,name:string):void};
  const approval=ctx.get("approval") as {setPolicy(a:ReviewAgent,policy:string):void};
  const protectedScope=()=>session.header.cwd===binding.cwd && policy.resolve({session}).mode==="read-only";
  function enforceScope() {
    if(!protectedScope()) presets.set(session,"read-only");
    approval.setPolicy(agent,"never");
    if(!protectedScope()) throw new Error("DSH could not isolate this Review Session.");
  }
  enforceScope();
  ctx.on("agent/pre-step",(_,next)=>{enforceScope();return next();});
  ctx.tools.guard(exec=>exec.agent?.id===id && !exec.parent && allow.includes(exec.name) && protectedScope()
    ?undefined:"Review tools require the original read-only Review Session.");
  for(const tool of tools) ctx.tools.register(tool as Parameters<typeof ctx.tools.register>[0]);
}
