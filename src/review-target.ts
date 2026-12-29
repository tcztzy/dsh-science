import { basename } from "node:path";
import type { ResearchStore } from "./research.js";
import type { ReviewTarget } from "./reviewer-settings.js";

export type TargetAgent = {id:string};
export type ReviewWorkspaces = {resolveBySession(id:string):{id:string;title:string}|undefined|Promise<{id:string;title:string}|undefined>};
export type ReviewQuestions = {ask(request:{agent:TargetAgent;questions:{id:string;question:string;options:{label:string;description?:string}[]}[]}):Promise<{answers:{id:string;selected:string[];custom?:string}[]}>};

/** Resolve the scope before starting an independent Review Session. */
export async function chooseReviewTarget(agent:TargetAgent,focus:string,store:Pick<ResearchStore,"versions">,
  workspaces:ReviewWorkspaces,questions:ReviewQuestions):Promise<ReviewTarget|undefined> {
  const [versions,workspace]=await Promise.all([store.versions(agent.id),workspaces.resolveBySession(agent.id)]);
  async function ask(question:string,options:{label:string;description?:string}[]) {
    try {
      const answer=await questions.ask({agent,questions:[{id:"review-target",question,options}]});
      const item=answer.answers.find(item=>item.id==="review-target");
      if(!item) return;
      return item.custom?.trim() || item.selected[0];
    } catch(error) {
      if(error && typeof error==="object" && "code" in error && ["ASK_ABORTED","ASK_CANCELLED"].includes(String(error.code))) return;
      throw error;
    }
  }
  const options=[...(versions.length?[{label:"Artifact",description:"Choose exact versions from this session"}]:[]),
    {label:"Session",description:"This session"},...(workspace?[{label:"Project",description:workspace.title}]:[])];
  const explicit=focus.trim();
  const named=versions.filter(version=>explicit.includes(version.id) || explicit.includes(basename(version.asset.path)));
  let kind:string|undefined;
  if(explicit) {
    const artifact=/artifact|产物|版本|\{\{artifact:/iu.test(explicit) || named.length>0;
    const project=/\bproject\b|\bworkspace\b|项目/iu.test(explicit);
    if(artifact && project) kind=await ask("Which object should be reviewed?",options);
    else if(artifact) kind="Artifact";
    else if(project) kind="Project";
    else kind="Session";
  } else kind=await ask("What should be reviewed?",options);
  if(kind===undefined) return;
  if(kind==="Session") return {kind:"session"};
  if(kind==="Project") {
    if(!workspace) throw new Error("This session does not belong to a Project.");
    return {kind:"project",workspaceId:workspace.id};
  }
  if(kind!=="Artifact") throw new Error("Choose Artifact, Session or Project to identify the review scope.");
  const requested=explicit.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu) ?? [];
  if(requested.some(id=>!versions.some(version=>version.id===id))) throw new Error("The requested exact artifact version is unavailable in this session.");
  if(requested.length) return {kind:"artifact",versions:[...new Set(requested)]};
  if(!versions.length) throw new Error("This session has no artifact versions to review.");
  const numbered=Array.from(explicit.matchAll(/(?:\bv(?:ersion)?\s*|版本\s*|第\s*(?=\d+\s*版))(\d+)\b/giu),match=>Number(match[1]));
  const candidates=named.length?named:versions;
  const matches=numbered.length?candidates.filter(item=>numbered.includes(item.series?.number ?? 1)):candidates;
  if(numbered.some(number=>!matches.some(item=>(item.series?.number ?? 1)===number))) {
    throw new Error("The requested exact artifact version is unavailable in this session.");
  }
  if(matches.length===1) return {kind:"artifact",versions:[matches[0].id]};
  const labels=matches.map(version=>({label:`${basename(version.asset.path)} · v${version.series?.number ?? 1} · ${version.id}`}));
  const chosen=await ask("Which exact artifact version should be reviewed?",[{label:"All",description:"All versions listed for this selection"},...labels]);
  if(chosen===undefined) return;
  if(chosen==="All") return {kind:"artifact",versions:matches.map(version=>version.id)};
  const index=labels.findIndex(item=>item.label===chosen);
  if(index<0) throw new Error("Choose one of the listed exact artifact versions.");
  return {kind:"artifact",versions:[matches[index].id]};
}
