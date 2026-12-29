import { open, readdir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { isUtf8 } from "node:buffer";
import { resolve } from "node:path";
import { z } from "zod";
import type { RecordCell, ResearchStore } from "./research.js";
import type { ReviewBinding } from "./reviewer-settings.js";
import { parameters, stringType, textOutput } from "./research-tools.js";
import { workspaceRelative } from "./workspace.js";

const header = z.object({id:z.string(), parentSession:z.string().optional()}).passthrough();
const event = z.object({seq:z.int().nonnegative(),type:z.string(),data:z.unknown()}).passthrough();
type Event = z.infer<typeof event>;
type Query = {
  filterSessions(filters:readonly unknown[]):Promise<unknown>;
  readSession(id:string):Promise<unknown>;
  traceEvent(request:{sessionId:string;seq:number}):Promise<unknown>;
};
type Workspace = {id:string;sessionIds:readonly string[];defaultEnvironmentId:string};
type Workspaces = {list():readonly Workspace[];environments:{get(id:string):{resources:readonly {kind:"dir";path:string}[]}|undefined}};
export type EvidenceHost = {get(name:"sessionQuery"|"workspaceRegistry"):unknown};
export type EvidenceSource = {session?:string;seq?:number;version?:string;execution?:string;directory?:string;path?:string};
const input = z.object({
  action:z.enum(["list","read","search","trace"]),resource:z.enum(["sessions","events","versions","executions","files"]),
  session:z.string().optional(),seq:z.int().nonnegative().optional(),version:z.string().optional(),
  execution:z.string().optional(),directory:z.string().optional(),path:z.string().optional(),query:z.string().min(1).optional(),
  offset:z.int().nonnegative().default(0),limit:z.int().positive().max(65536).default(100),
});

function service<T>(ctx:EvidenceHost,name:"sessionQuery"|"workspaceRegistry"):T {
  const value=ctx.get(name);
  if (!value) throw new Error("Review evidence requires DSH "+name+".");
  return value as T;
}
function workspace(binding:ReviewBinding,ctx:EvidenceHost) {
  if (binding.target.kind!=="project") throw new Error("Files require a Project review target.");
  const registry=service<Workspaces>(ctx,"workspaceRegistry");
  const id=binding.target.workspaceId;
  const found=registry.list().find(w=>w.id===id);
  if (!found || !found.sessionIds.includes(binding.owner)) throw new Error("Review Project is no longer available to its initiating session.");
  const environment=registry.environments.get(found.defaultEnvironmentId);
  if (!environment) throw new Error("Review Project environment is unavailable.");
  return {...found,directories:environment.resources.map(r=>r.path)};
}
async function sessions(binding:ReviewBinding,ctx:EvidenceHost) {
  if (binding.target.kind==="artifact") return [binding.owner];
  const ids=new Set(binding.target.kind==="project"?workspace(binding,ctx).sessionIds:[binding.owner]);
  // Child sessions belong to the selected roots, regardless of their working directories.
  let parents=[...ids];
  while (parents.length) {
    const records=z.array(z.object({header})).parse(await service<Query>(ctx,"sessionQuery").filterSessions([{kind:"parent",values:parents}]));
    const next=[];
    for (const {header:h} of records) if (h.parentSession && parents.includes(h.parentSession) && !ids.has(h.id)) {
      ids.add(h.id);next.push(h.id);
    }
    parents=next;
  }
  return [...ids];
}
async function authorizeSession(binding:ReviewBinding,ctx:EvidenceHost,id=binding.owner) {
  const roots=new Set(binding.target.kind==="project"?workspace(binding,ctx).sessionIds:[binding.owner]);
  if (roots.has(id)) return id;
  const visited=new Set<string>();
  let candidate=id;
  while (binding.target.kind!=="artifact" && !visited.has(candidate)) {
    visited.add(candidate);
    const records=z.array(z.object({header})).parse(await service<Query>(ctx,"sessionQuery").filterSessions([{kind:"id",values:[candidate]}]));
    const parent=records.find(r=>r.header.id===candidate)?.header.parentSession;
    if (!parent) break;
    if (roots.has(parent)) return id;
    candidate=parent;
  }
  throw new Error("Session is outside the review target.");
}
async function version(store:ResearchStore,binding:ReviewBinding,ctx:EvidenceHost,source:EvidenceSource) {
  const id=await authorizeSession(binding,ctx,source.session);
  if (!source.version || binding.target.kind==="artifact" && !binding.target.versions.includes(source.version)) {
    throw new Error("Select an exact artifact version in the review target.");
  }
  const evidence=await store.evidence(id,source.version);
  const producer=evidence.record.history.find(c=>c.id===evidence.record.cell);
  if (producer) {
    const end=evidence.record.history.indexOf(producer);
    evidence.record.history=evidence.record.history.slice(0,end+1).filter(c=>c.group===producer.group);
  }
  return {session:id,...evidence};
}
function object(value:unknown):Record<string,unknown> {
  return value!==null && typeof value==="object" && !Array.isArray(value)?value as Record<string,unknown>:{};
}
function callIds(e:Event) {
  const data=object(e.data),message=object(data.message);
  return [data.callId,data.subCallId,message.toolCallId].filter((s):s is string=>typeof s==="string");
}
async function events(binding:ReviewBinding,ctx:EvidenceHost,id?:string) {
  const session=await authorizeSession(binding,ctx,id);
  const snapshot=z.object({session:header,events:z.array(event)}).parse(await service<Query>(ctx,"sessionQuery").readSession(session));
  if (snapshot.session.id!==session) throw new Error("DSH returned a different session.");
  if (binding.target.kind!=="artifact") return snapshot.events;
  const versions=binding.target.versions;
  const selected=snapshot.events.filter(e=>{
    const ids=object(object(e.data).meta).versions;
    return (e.type==="tool/result" || e.type==="tool/ptc-dispatch") && Array.isArray(ids) && ids.some(id=>versions.includes(id));
  });
  const ids=new Set(selected.flatMap(callIds));
  const parentIds=new Set(selected.flatMap(e=>{
    const data=object(e.data);
    return [data.rootCallId,data.parentCallId].filter((s):s is string=>typeof s==="string");
  }));
  return snapshot.events.filter(e=>selected.includes(e) ||
    (e.type==="tool/call" || e.type==="tool/ptc-dispatch-start") && callIds(e).some(id=>ids.has(id)||parentIds.has(id)));
}
async function directory(binding:ReviewBinding,ctx:EvidenceHost,requested?:string) {
  const roots=workspace(binding,ctx).directories;
  const root=requested ?? (roots.length===1?roots[0]:undefined);
  if (!root || !roots.includes(root)) throw new Error("Select a registered directory of the review Project.");
  const canonical=await realpath(root);
  if (canonical!==root) throw new Error("The registered Project directory changed; select it again.");
  return canonical;
}
async function targetPath(root:string,path:string) {
  const candidate=resolve(root,path);
  if (workspaceRelative(root,candidate)===undefined) throw new Error("File is outside the review directory.");
  const physical=await realpath(candidate);
  if (workspaceRelative(root,physical)===undefined) throw new Error("File is outside the review directory.");
  return {candidate,physical};
}
async function fileBytes(binding:ReviewBinding,ctx:EvidenceHost,source:EvidenceSource,offset=0,limit?:number) {
  const root=await directory(binding,ctx,source.directory);
  if (!source.path) throw new Error("Choose a file relative to the review directory.");
  const {candidate,physical}=await targetPath(root,source.path);
  await using file=await open(physical,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const before=await file.stat();
  if (!before.isFile()) throw new Error("Review evidence requires a regular file.");
  const bytes=Buffer.alloc(Math.min(limit??before.size,Math.max(0,before.size-offset)));
  const {bytesRead}=await file.read(bytes,0,bytes.length,offset);
  const after=await file.stat();
  if (await realpath(candidate)!==physical || bytesRead!==bytes.length || before.size!==after.size || before.mtimeMs!==after.mtimeMs) {
    throw new Error("File changed while reading; retry the review read.");
  }
  return {data:bytes,total:before.size,directory:root,path:workspaceRelative(root,physical)};
}
function text(data:Uint8Array) {return new TextDecoder("utf-8",{fatal:true}).decode(data);}
function chunk(data:Buffer,offset:number,limit:number) {
  const end=Math.min(data.length,offset+limit);
  const bytes=data.subarray(offset,end);
  return {encoding:"base64",content:bytes.toString("base64"),...isUtf8(bytes)?{text:bytes.toString("utf8")}:{},offset,total:data.length,next:end<data.length?end:null};
}
function page<T>(items:readonly T[],offset:number,limit:number) {
  return {items:items.slice(offset,offset+limit),offset,total:items.length,next:offset+limit<items.length?offset+limit:null};
}
async function executions(store:ResearchStore,binding:ReviewBinding,ctx:EvidenceHost,source:EvidenceSource) {
  const session=await authorizeSession(binding,ctx,source.session);
  if (source.version) return (await version(store,binding,ctx,source)).record.history;
  if (binding.target.kind!=="artifact") return (await store.cells(session,Infinity)).cells;
  const history=new Map<string,RecordCell>();
  for (const id of binding.target.versions) for (const cell of (await version(store,binding,ctx,{session,version:id})).record.history) history.set(cell.id,cell);
  return [...history.values()];
}

/** Shared scope checks for report citations; event citations must quote assistant text. */
export async function reviewEvidenceSource(store:ResearchStore,binding:ReviewBinding,ctx:EvidenceHost,source:EvidenceSource):Promise<string> {
  const artifact=source.version?await version(store,binding,ctx,source):undefined;
  const cell=source.execution?(await executions(store,binding,ctx,source)).find(c=>c.id===source.execution):undefined;
  if (source.execution && !cell) throw new Error("Execution is outside the review target or missing.");
  if (source.seq!==undefined) {
    const found=(await events(binding,ctx,source.session)).find(e=>e.seq===source.seq);
    if (found?.type!=="assistant/message") throw new Error("Message citations must identify assistant text in the review target.");
    const content=z.array(z.object({type:z.string(),text:z.string().optional()}).passthrough())
      .parse(object(object(found.data).message).content);
    return content.filter(b=>b.type==="text").map(b=>b.text??"").join("\n");
  }
  if (cell) return JSON.stringify(cell);
  if (artifact) return text(artifact.data);
  if (source.path) return text((await fileBytes(binding,ctx,source)).data);
  throw new Error("Choose an exact source event, version, execution or file.");
}

/** One read-only tool over the selected target; no shell, source mutation or global search. */
export function reviewEvidence(store:ResearchStore,binding:ReviewBinding,ctx:EvidenceHost) {
  return {
    name:"review_evidence",host:"independent" as const,
    description:"Read-only access to the selected review target. List sessions/events/versions/executions/files, search their complete raw evidence, read exact events and version metadata/execution history, or trace native event provenance. Results paginate with offset/limit. File and version reads return exact base64 bytes, with text when the page is valid UTF-8. Files require a Project's registered directory. Never replace a missing historical version with the latest.",
    parameters:parameters({action:{type:"string",enum:["list","read","search","trace"]},resource:{type:"string",enum:["sessions","events","versions","executions","files"]},
      session:stringType,seq:{type:"integer"},version:stringType,execution:stringType,directory:stringType,path:stringType,query:stringType,offset:{type:"integer"},limit:{type:"integer"}},["action","resource"]),
    output:textOutput,isConcurrencySafe:()=>true,
    async execute(raw:unknown,call:{signal:AbortSignal}) {
      call.signal.throwIfAborted();
      const args=input.parse(raw),{action,resource,offset,limit}=args;
      if (action==="search" && !args.query) throw new Error("Provide a literal search query.");
      let result:unknown;
      if (resource==="sessions") {
        const ids=await sessions(binding,ctx);
        result=page(args.query?ids.filter(id=>id.includes(args.query!)):ids,offset,limit);
      } else if (resource==="events") {
        const log=await events(binding,ctx,args.session);
        if (action==="read" || action==="trace") {
          const selected=log.find(e=>e.seq===args.seq);
          if (!selected) throw new Error("Choose an event in the review target.");
          // Artifact scope must not reveal unrelated event lineage.
          result=action==="trace" && binding.target.kind!=="artifact"
            ?await service<Query>(ctx,"sessionQuery").traceEvent({sessionId:args.session??binding.owner,seq:selected.seq}):selected;
        } else {
          if (action==="search" && !args.query) throw new Error("Provide a literal search query.");
          const matches=args.query?log.filter(e=>JSON.stringify(e).includes(args.query!)):log;
          result=page(matches,offset,limit);
        }
      } else if (resource==="executions") {
        const cells=await executions(store,binding,ctx,args);
        if (action==="read" || action==="trace") {
          result=cells.find(c=>c.id===args.execution);
          if (!result) throw new Error("Choose an execution in the review target.");
        } else result=page(args.query?cells.filter(c=>JSON.stringify(c).includes(args.query!)):cells,offset,limit);
      } else if (resource==="versions") {
        if (action==="read" || action==="trace") {
          const evidence=await version(store,binding,ctx,args);
          result=action==="trace"?{session:evidence.session,record:evidence.record}
            :{session:evidence.session,version:evidence.record.id,sha256:evidence.record.asset.sha256,...chunk(evidence.data,offset,limit)};
        } else {
          const all=[];
          for (const session of await sessions(binding,ctx)) {
            const records=binding.target.kind==="artifact"?await Promise.all(binding.target.versions.map(id=>store.summary(session,id))):await store.versions(session);
            for (const record of records) {
            if (!args.query) all.push({session,...record});
            else {
              const evidence=await version(store,binding,ctx,{session,version:record.id});
              if (JSON.stringify(evidence.record).includes(args.query) || evidence.data.toString("utf8").includes(args.query)) all.push({session,...record});
            }
            }
          }
          result=page(all,offset,limit);
        }
      } else if (!args.path) {
        if (action!=="list") throw new Error("Select a file path before reading or searching.");
        const w=workspace(binding,ctx);
        result=page(w.directories.map(directory=>({directory})),offset,limit);
      } else if (action==="list") {
        const root=await directory(binding,ctx,args.directory);
        const target=await targetPath(root,args.path);
        const entries=await readdir(target.physical,{withFileTypes:true});
        if (await realpath(target.candidate)!==target.physical) throw new Error("Directory changed while listing.");
        result=page(entries.map(e=>({name:e.name,kind:e.isSymbolicLink()?"symlink":e.isDirectory()?"directory":e.isFile()?"file":"other"})),offset,limit);
      } else {
        const file=await fileBytes(binding,ctx,args,action==="search"?0:offset,action==="search"?undefined:limit);
        if (action==="search") {
          if (!args.query) throw new Error("Provide a literal search query.");
          const matches=text(file.data).split("\n").flatMap((line,index)=>line.includes(args.query!)?[{line:index+1,text:line}]:[]);
          result={directory:file.directory,path:file.path,...page(matches,offset,limit)};
        } else result={directory:file.directory,path:file.path,...chunk(file.data,0,file.data.length),offset,total:file.total,next:offset+file.data.length<file.total?offset+file.data.length:null};
      }
      call.signal.throwIfAborted();
      return {text:JSON.stringify(result)};
    },
  };
}
