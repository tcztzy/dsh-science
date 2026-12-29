import { z } from "zod";

const modelId = z.string().min(1).max(200);
export const reviewerSettings = z.object({
  backend: z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/u),
  model: z.object({ provider: modelId, model: modelId }).optional(),
});
export const defaultReviewer: z.infer<typeof reviewerSettings> = {backend:"spawn"};
const standard = new Map([["spawn","DSH"],["fork","DSH (fork)"],["codex","Codex"],["claude-code","Claude Code"],["acp","ACP"]]);
export type Registry = { getProvider(id:string): unknown };
export type BackendOption = { id:string; label:string; status:"ready"|"disabled"|"incompatible"; detail?:string; modelOverride?:boolean };

export function reviewerBackends(registry?: Registry, agents?:{create?:unknown}): BackendOption[] {
  return Array.from(standard,([id,label]) => {
    const option = {id,label};
    if (id === "spawn") return typeof agents?.create === "function"
      ? {...option,status:"ready",modelOverride:true}
      : {...option,status:"disabled",detail:"Native Review Sessions require the DSH agents.create service."};
    if (!registry?.getProvider(id)) return {...option,status:"disabled",detail:"This adapter is not registered in the active profile."};
    return {...option,status:"incompatible",detail:"This adapter has not been verified to enforce the Review Session's scoped access and write restrictions."};
  });
}

export const reviewTarget=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("session")}),
  z.object({kind:z.literal("artifact"),versions:z.array(z.string().uuid()).min(1)}),
  z.object({kind:z.literal("project"),workspaceId:z.string().min(1)}),
]);
const reviewBinding=z.object({owner:z.string().min(1),target:reviewTarget,cwd:z.string().min(1)});
export type ReviewTarget=z.infer<typeof reviewTarget>;
export type ReviewBinding=z.infer<typeof reviewBinding>;

/** DSH storageDomain owns per-session sidecar settings; no Science database table. */
export const assessmentSettingsDomain={name:"science_assessment_settings",version:1,
  tables:{sessions:{valueSchema:reviewerSettings},reviews:{valueSchema:reviewBinding}}};
export type ReviewerSettings=typeof defaultReviewer;
export type ReviewSettingsStore={
  load(session:string):Promise<ReviewerSettings>|ReviewerSettings;
  save(session:string,settings:ReviewerSettings):Promise<void>;
  getReview(id:string):ReviewBinding|undefined;
  bind(id:string,binding:ReviewBinding):Promise<void>;
  reviews(owner:string):Array<[string,ReviewBinding]>;
};
type SettingsTable={
  get(id:string):unknown;
  put(id:string,value:ReviewerSettings|ReviewBinding):Promise<void>;
  entries():IterableIterator<[string,unknown]>;
};
export type AssessmentStorageDomain={
  open(spec:typeof assessmentSettingsDomain):Promise<{table(name:"sessions"|"reviews"):SettingsTable;close():Promise<void>|void}>;
};
export async function openAssessmentSettings(storage:AssessmentStorageDomain, defaults=defaultReviewer) {
  const domain=await storage.open(assessmentSettingsDomain);
  const table=domain.table("sessions");
  const reviews=domain.table("reviews");
  return {
    load(id:string) {const data=table.get(id);return data===undefined?defaults:reviewerSettings.parse(data);},
    save(id:string,settings:ReviewerSettings) {return table.put(id,reviewerSettings.parse(settings));},
    getReview(id:string) {const data=reviews.get(id);return data===undefined?undefined:reviewBinding.parse(data);},
    bind(id:string,binding:ReviewBinding) {return reviews.put(id,reviewBinding.parse(binding));},
    reviews(owner:string):Array<[string,ReviewBinding]> {
      return [...reviews.entries()].map(([id,data]):[string,ReviewBinding]=>[id,reviewBinding.parse(data)])
        .filter(([,binding])=>binding.owner===owner);
    },
    close:()=>domain.close(),
  };
}
