import { open, link, lstat, realpath, rm } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { locks } from "node:worker_threads";
import { z } from "zod";
import { workspaceFile, optionalFile, type Language } from "./research.js";
import { replaceFile, workspaceRelative } from "./workspace.js";

const maxNotebook = 16 * 1024 * 1024;
const source = z.union([z.string(),z.array(z.string())]);
const notebookCell = z.looseObject({cell_type:z.string(),source,id:z.string().optional()});
const notebookDocument = z.looseObject({nbformat:z.literal(4),nbformat_minor:z.int().nonnegative(),
  metadata:z.looseObject({kernelspec:z.looseObject({language:z.string().optional()}).optional(),
    language_info:z.looseObject({name:z.string().optional()}).optional()}),cells:z.array(notebookCell)});
type Notebook = z.infer<typeof notebookDocument>;
const text = (cell:z.infer<typeof notebookCell>) => Array.isArray(cell.source) ? cell.source.join("") : cell.source;

async function location(root:string, path:string) {
  if (typeof path !== "string" || !path.trim() || path.length > 1024 || isAbsolute(path) || path.includes("\0") ||
      path.includes("\\") || path.split("/").some(part=>part===".." || part===".git" || !part) || extname(path).toLowerCase() !== ".ipynb") {
    throw new Error("Choose a workspace-relative .ipynb path.");
  }
  const base=await realpath(root), target=resolve(base,path), folder=await realpath(dirname(target));
  const canonical=join(folder,basename(target));
  const relative=workspaceRelative(base,canonical);
  if (!relative || canonical!==target) throw new Error("Notebook must be inside the workspace, without symlinks.");
  const info=await optionalFile(lstat(target));
  if (info && !info.isFile()) throw new Error("Notebook must be a regular file, without symlinks.");
  return {base,target,path:relative,mode:info?.mode ?? 0o600};
}

async function read(root:string,path:string) {
  const place=await location(root,path);
  const file=await optionalFile(workspaceFile(place.base,place.path,maxNotebook));
  const notebook=file && notebookDocument.parse(JSON.parse(file.data.toString("utf8")));
  return {...place,notebook,hash:file?.descriptor.sha256};
}

function languageOf(doc:Notebook) {
  return (doc.metadata.kernelspec?.language ?? doc.metadata.language_info?.name)?.toLowerCase();
}

function emptyNotebook(language:Language):Notebook {
  return {nbformat:4,nbformat_minor:5,cells:[],metadata:{
    kernelspec:{name:language==="python"?"python3":"ir",display_name:language==="python"?"Python 3":"R",language},
    language_info:{name:language},
  }};
}

async function save(file:Awaited<ReturnType<typeof read>>, doc:Notebook) {
  const content=JSON.stringify(doc,null,1)+"\n";
  if (Buffer.byteLength(content)>maxNotebook) throw new Error("The notebook would exceed 16 MiB.");
  if (file.hash) {
    await replaceFile(file.target,content,file.mode & 0o777,async()=>{
      const now=await read(file.base,file.path);
      if (now.hash!==file.hash) throw new Error("Notebook changed; reopen it before saving.");
    });
  } else {
    // Publish a complete file, never replace a file created concurrently.
    const tmp=join(dirname(file.target),"."+crypto.randomUUID());
    try {
      {
        await using handle=await open(tmp,"wx",0o600);
        await handle.writeFile(content);
        await handle.sync();
      }
      await location(file.base,file.path);
      await link(tmp,file.target);
    } finally { await rm(tmp,{force:true}); }
  }
}

export async function inspectNotebook(root:string,path:string) {
  const file=await read(root,path);
  return {path:file.path,exists:!!file.notebook,language:file.notebook && languageOf(file.notebook),
    cells:file.notebook?.cells.flatMap((c,index)=>c.cell_type==="code"?[{index,source:text(c)}]:[]) ?? []};
}

export async function prepareNotebook(root:string,path:string,language:Language,code:string,index?:number,expected?:string) {
  const place=await location(root,path);
  return locks.request("dsh-notebook:"+place.target,async()=>{
    const file=await read(root,path),doc=file.notebook ?? emptyNotebook(language);
    const named=languageOf(doc);
    if (named && named!==language) throw new Error("Notebook kernel language does not match the requested language.");
    let cell:z.infer<typeof notebookCell>;
    let changed=false;
    if (index===undefined) {
      cell={cell_type:"code",id:crypto.randomUUID(),source:code,metadata:{},execution_count:null,outputs:[]};
      doc.cells.push(cell);
      changed=true;
    } else {
      if (!Number.isSafeInteger(index) || index<0 || !file.notebook || doc.cells[index]?.cell_type!=="code") {
        throw new Error("Select an existing code cell by its notebook index.");
      }
      cell=doc.cells[index];
      const previous=text(cell);
      if ((expected!==undefined && previous!==expected) || (previous!==code && expected===undefined)) {
        throw new Error("Notebook cell changed; read its current source before editing.");
      }
      if (!cell.id) {cell.id=crypto.randomUUID();changed=true;}
      if (doc.cells.filter(c=>c.id===cell.id).length!==1) throw new Error("Notebook contains duplicate cell IDs.");
      if (previous!==code) {
        changed=true;
        cell.source=code;
        cell.outputs=[];
        cell.execution_count=null;
      }
    }
    if (!cell.id) throw new Error("Missing notebook cell ID.");
    if(changed) await save(file,doc);
    return {path:file.path,cellId:cell.id,code};
  });
}

export async function completeNotebook(root:string,cell:{path:string;cellId:string;code:string},
  result:{text?:string;error?:string;pngs?:string[];count?:number}) {
  const place=await location(root,cell.path);
  await locks.request("dsh-notebook:"+place.target,async()=>{
    const file=await read(root,cell.path);
    const matches=file.notebook?.cells.filter(c=>c.id===cell.cellId);
    const current=matches?.length===1 ? matches[0] : undefined;
    if (!file.notebook || !current || current.cell_type!=="code" || text(current)!==cell.code) {
      throw new Error("Notebook cell changed while executing; the execution result remains in the log.");
    }
    current.execution_count=result.count ?? null;
    current.outputs=[
      ...(result.text ? [{output_type:"stream",name:"stdout",text:result.text}] : []),
      ...(result.pngs ?? []).map(data=>({output_type:"display_data",data:{"image/png":data},metadata:{}})),
      ...(result.error ? [{output_type:"error",ename:"ExecutionError",evalue:result.error,traceback:result.error.split("\n")}] : []),
    ];
    await save(file,file.notebook);
  });
}
