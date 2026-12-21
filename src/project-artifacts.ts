import { artifactNumber, artifactSeries, latestArtifacts, uuidPattern } from "./artifact-reference.js";
import type { ResearchStore, Version } from "./research.js";

export type ArtifactCard = {
  id: string; name: string; time: string; path: string; starred: boolean; hidden: boolean;
  version: number; versionCount: number;
};
export type ArtifactLibrary = {
  workspace?: string;
  groups: { sessionId: string; files: ArtifactCard[] }[];
  unavailable: number;
};
export type ArtifactWorkspace = { title: string; sessionIds: readonly string[] };

export function artifactCards(versions: readonly Version[]): ArtifactCard[] {
  const counts = new Map<string, number>();
  for (const version of versions) {
    const key = artifactSeries(version);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return latestArtifacts(versions).map(v => ({
    id:v.id, name:v.displayName ?? v.asset.path.split("/").at(-1) ?? v.title, path:v.asset.path, time:v.time,
    starred:!!v.starred, hidden:!!v.hidden, version:artifactNumber(v) || 1, versionCount:counts.get(artifactSeries(v))!,
  })).sort((a,b) => Number(b.starred) - Number(a.starred) || b.time.localeCompare(a.time));
}

/** Scope is determined from the trusted workspace registry, never from client-supplied session lists. */
export async function projectArtifacts(
  store: Pick<ResearchStore,"versions">, anchor: string, workspaces: readonly ArtifactWorkspace[],
): Promise<ArtifactLibrary> {
  const {workspace,ids} = projectScope(anchor,workspaces);
  const groups: ArtifactLibrary["groups"] = [];
  let unavailable = 0;
  // Bounded parallelism: a large workspace should not open all session archives simultaneously.
  for (let i = 0; i < ids.length; i += 8) {
    const batch = await Promise.allSettled(ids.slice(i,i+8).map(async sessionId => ({
      sessionId, files:artifactCards(await store.versions(sessionId)),
    })));
    for (const entry of batch) {
      if (entry.status === "rejected") unavailable++;
      else if (entry.value.files.length) groups.push(entry.value);
    }
  }
  return {workspace:workspace?.title,groups,unavailable};
}


function projectScope(anchor: string, workspaces: readonly ArtifactWorkspace[]) {
  const workspace = workspaces.find(w => w.sessionIds.includes(anchor));
  return {workspace,ids:[...new Set(workspace?.sessionIds ?? [anchor])]};
}

export function projectArtifactSelection(anchor: string, workspaces: readonly ArtifactWorkspace[], entries: readonly string[]) {
  const allowed = new Set(projectScope(anchor,workspaces).ids);
  if (!entries.length || entries.length > 50) throw new Error("Select 1–50 artifacts.");
  return [...new Set(entries)].map(entry => {
    const [session,id,other] = entry.split(":");
    if (other !== undefined || !allowed.has(session) || !id || !uuidPattern.test(id)) {
      throw new Error("Select artifacts from this workspace.");
    }
    return {session,id};
  });
}
