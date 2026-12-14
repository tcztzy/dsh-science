import { checksum } from "./capsule.js";

type Database = "crossref" | "pubmed" | "pubchem";
export type ScienceWeb = {
  fetch(request: { url: string }, signal?: AbortSignal): Promise<{
    url: string; statusCode: number; truncated: boolean; body: { kind: string; content: string };
  }>;
};
type Query = { database: Database; identifier: string; expected_title?: string };
const integer = /^[1-9]\d{0,11}$/u;
const doi = /^10\.\d{4,9}\/[\x21-\x7e]{1,250}$/u;
const normalizeTitle = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
function official({ database, identifier }: Query) {
  if (typeof identifier !== "string" || identifier.length > 300) throw new Error("Provide one public database identifier.");
  const id = identifier.trim();
  if (database === "crossref") {
    const key = id.replace(/^https:\/\/doi\.org\//iu,"").replace(/^doi:\s*/iu,"").toLowerCase();
    if (!doi.test(key) || /[?#%\\]/u.test(key) || key.split("/").some(part => part === "." || part === ".." || !part)) {
      throw new Error("Provide a Crossref DOI, not an arbitrary URL.");
    }
    return { key, url: "https://api.crossref.org/works/" + key.split("/").map(encodeURIComponent).join("/") };
  }
  if (!integer.test(id)) throw new Error("Provide one numeric PMID or PubChem CID.");
  if (database === "pubmed") return { key:id,url: "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?" +
    new URLSearchParams({ db:"pubmed",id,retmode:"json",tool:"dsh-science" }) };
  if (database === "pubchem") return { key:id,
    url: `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${id}/property/Title,MolecularFormula,MolecularWeight/JSON` };
  throw new Error("Unsupported database.");
}
function bounded(value: unknown, n = 1000) {
  return typeof value === "string" ? value.slice(0,n) : undefined;
}
export async function lookupScience(web: ScienceWeb, query: Query, signal?: AbortSignal) {
  const { key,url } = official(query);
  const result = await web.fetch({url},signal);
  if (result.statusCode !== 200 || result.truncated || result.body.kind !== "text" ||
      result.body.content.length > 2_000_000 || new URL(result.url).origin !== new URL(url).origin) {
    throw new Error(`${query.database} did not return a complete public metadata record (HTTP ${result.statusCode}).`);
  }
  const body = JSON.parse(result.body.content);
  let record: Record<string, unknown> & { title?: string };
  if (query.database === "crossref") {
    const m = body?.message;
    if (m?.DOI?.toLowerCase?.() !== key) throw new Error("Crossref returned a different DOI.");
    record = { doi:key,title:bounded(m.title?.[0]),journal:bounded(m["container-title"]?.[0]),
      year:m.published?.["date-parts"]?.[0]?.[0],
      author:Array.isArray(m.author) ? m.author.slice(0,10).map((v: Record<string,unknown>) => [bounded(v.given,100),bounded(v.family,100)].filter(Boolean).join(" ")) : undefined,
      citationUrl: "https://doi.org/" + key };
  } else if (query.database === "pubmed") {
    const m = body?.result?.[key];
    if (m?.uid !== key) throw new Error("PubMed returned a different or missing PMID.");
    record = { pmid:key,title:bounded(m.title),journal:bounded(m.fulljournalname),date:bounded(m.pubdate,100),
      doi:bounded(Array.isArray(m.articleids) ? m.articleids.find((i: { idtype?: string }) => i?.idtype === "doi")?.value : undefined),
      citationUrl: `https://pubmed.ncbi.nlm.nih.gov/${key}/` };
  } else {
    const m = body?.PropertyTable?.Properties?.[0];
    if (String(m?.CID) !== key) throw new Error("PubChem returned a different or missing CID.");
    record = { cid:key,title:bounded(m.Title),molecularFormula:bounded(m.MolecularFormula,160),molecularWeight:bounded(m.MolecularWeight,50),
      citationUrl: `https://pubchem.ncbi.nlm.nih.gov/compound/${key}` };
  }
  const expected = bounded(query.expected_title);
  const titleMatch = expected && record.title ? normalizeTitle(expected) === normalizeTitle(record.title) : undefined;
  return { database: query.database, identifier: key, source: url, responseTextSha256: checksum(Buffer.from(result.body.content)),
    retrievedAt: new Date().toISOString(), ...record, ...(titleMatch === undefined ? {} : { titleMatch }),
    scope: "Public metadata identity only; not evidence that the publication supports a scientific claim." };
}
export function scienceLookupTool(web: ScienceWeb) {
  return {
    name: "science_lookup",
    description: "Retrieve compact public records by exact Crossref DOI, PubMed PMID, or PubChem CID through DSH's configured web fetch provider. Optional expected_title checks identity, not whether a paper supports a claim. Never send private manuscript text or data.",
    parameters: { type: "object", properties: {
      database:{ enum:["crossref","pubmed","pubchem"] }, identifier:{ type:"string" },
      expected_title:{ type:"string", description:"Optional title to compare locally; never sent to the provider." },
    },required:["database","identifier"],additionalProperties:false },
    output: { schema:{ type:"object",required:["text"],properties:{ text:{type:"string"} } },
      render: (_: unknown,value:{text:string}) => [{type:"text" as const,text:value.text}] },
    async execute(args: Query, call: {signal:AbortSignal}) {
      call.signal.throwIfAborted();
      return {text:JSON.stringify(await lookupScience(web,args,call.signal),null,2)};
    },
  };
}
