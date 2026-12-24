import { z } from "zod";
import type { Claim,ClaimResult } from "./claim-review.js";

export const assessmentVerdict=z.enum(["supported","contradicted","inconclusive"]);
export const sourceReference=z.strictObject({
  session_id:z.string().min(1).max(160).optional(),
  message_seq:z.int().nonnegative().optional(),
  artifact_version_id:z.uuid().optional(),
  execution_id:z.uuid().optional(),
  uri:z.string().min(1).max(2048).optional(),
  locator:z.string().min(1).max(2048).optional(),
}).refine(value=>Object.keys(value).some(k=>k!=="session_id"),"Identify the message, artifact, execution, URI or source location.");
export type SourceReference=z.infer<typeof sourceReference>;
export const evidenceItem=z.strictObject({
  relation:z.enum(["supports","challenges"]).optional(),
  detail:z.string().trim().min(1).max(16000),
  source_ref:sourceReference.optional(),
});
export const assessmentInput=z.strictObject({
  claim:z.string().trim().min(1).max(16000),
  verdict:assessmentVerdict,
  evidence:z.array(evidenceItem).min(1).max(32),
  source_ref:sourceReference.optional(),
}).superRefine((assessment,ctx)=>{
  const relation=assessment.verdict==="supported"?"supports":assessment.verdict==="contradicted"?"challenges":undefined;
  if(relation && !assessment.evidence.some(e=>e.relation===relation)) ctx.addIssue({code:"custom",path:["evidence"],message:"A conclusive verdict requires evidence in the corresponding direction."});
});
export type AssessmentInput=z.infer<typeof assessmentInput>;
export type AssessmentEvidence=z.infer<typeof evidenceItem> & {
  // Exact deterministic measurement provenance, not a separate batch/run record.
  measurement?:{batch_id:string;index:number;request:Claim;result:ClaimResult};
};
export type Assessment = Omit<AssessmentInput,"evidence"> & {
  id:string;session_id:string;agent_session_id:string|null;created_at:number;evidence:AssessmentEvidence[];
};

export function assessmentFinding(row:Assessment) {
  return {verdict:row.verdict,messageSeq:row.source_ref?.message_seq ?? 0,quote:row.claim,
    detail:row.evidence.map(e=>e.detail).join("\n"),evidence:row.source_ref?.artifact_version_id ??
      row.evidence.find(e=>e.source_ref?.artifact_version_id)?.source_ref?.artifact_version_id};
}
export type AssessmentFinding=ReturnType<typeof assessmentFinding>;

/** Export the assessment and its actual evidence as linked argument objects. */
export function micropublications(rows:readonly Assessment[]) {
  const graph:Record<string,unknown>[]=[];
  const references=(ref:SourceReference)=>{
    const ids=[
      ref.artifact_version_id && "urn:dsh:artifact:"+encodeURIComponent(ref.session_id ?? "")+":"+ref.artifact_version_id,
      ref.execution_id && "urn:dsh:execution:"+encodeURIComponent(ref.session_id ?? "")+":"+ref.execution_id,
      ref.message_seq!==undefined && "urn:dsh:session:"+encodeURIComponent(ref.session_id ?? "")+":"+ref.message_seq,
      ref.uri,
    ].filter((id):id is string=>typeof id==="string");
    const label=ref.locator?{"rdfs:label":ref.locator}:{};
    return ids.length?ids.map(id=>({"@id":id,...label})):[label];
  };
  for(const row of rows) {
    const base="urn:uuid:"+row.id,claim=base+"#claim";
    const evidence=row.evidence.map((e,i)=>{
      const id=base+"#evidence-"+(i+1);
      graph.push({"@id":id,"@type":"mp:Representation","rdfs:label":e.detail,
        ...(e.relation && {["mp:"+e.relation]:{"@id":claim}}),
        ...(e.source_ref && {"prov:wasDerivedFrom":references(e.source_ref)})});
      return {"@id":id};
    });
    graph.push({"@id":claim,"@type":"mp:Claim","rdfs:label":row.claim,
      ...(row.source_ref && {"prov:wasDerivedFrom":references(row.source_ref)})});
    graph.push({"@id":base,"@type":"mp:Micropublication","mp:argues":{"@id":claim},
      "mp:hasElement":[{"@id":claim},...evidence],"dsh:verdict":row.verdict,
      "prov:generatedAtTime":new Date(row.created_at).toISOString(),
      ...(row.agent_session_id && {"prov:wasAttributedTo":{"@id":"urn:dsh:session:"+encodeURIComponent(row.agent_session_id)}})});
  }
  return {"@context":{mp:"http://purl.org/mp/",prov:"http://www.w3.org/ns/prov#",rdfs:"http://www.w3.org/2000/01/rdf-schema#",dsh:"https://github.com/tcztzy/dsh-science#"},"@graph":graph};
}
