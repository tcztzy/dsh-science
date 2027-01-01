// @vitest-environment happy-dom
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render, button } from "./render";
import { DesktopImportNotice, ImportDialog, type ImportRemote } from "../client/Import";

const fetcher = vi.fn<typeof fetch>();
const open = vi.fn<(id: string) => void>();
const refresh = vi.fn<() => Promise<void>>();
const create = vi.fn<ImportRemote["workspace"]["create"]>();
const rename = vi.fn<ImportRemote["workspace"]["rename"]>();
const renderFactorySlot = (_name:string, props:object) => {
  const flow = props as {open:boolean;onPicked(path:string):void;onCancel():void};
  return flow.open ? <div><button onClick={() => flow.onPicked("/picked")}>Pick test folder</button>
    <button onClick={() => flow.onCancel()}>Cancel folder</button></div> : null;
};
const host = { remote:{workspace:{create,rename}}, sessions:{ refresh }, uiWorkspace:{ openSession:open } };
function notice(step = "done") {
  const form = createSnapshotStore({ status: "ready" as const, value: { step } });
  return render(<DesktopImportNotice form={form} host={host} renderFactorySlot={renderFactorySlot} />);
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.stubGlobal("fetch", fetcher);
});

it("does not probe while native setup or its overlay is active", async () => {
  const unmount = await notice("welcome");
  unmount();
  const root = document.body.appendChild(document.createElement("div"));
  root.id = "root";
  root.setAttribute("inert", "");
  await notice();
  expect(fetcher).not.toHaveBeenCalled();
  root.remove();
});

it("does not show or mark a notification when nothing can be imported", async () => {
  fetcher.mockResolvedValueOnce(Response.json({available:false}));
  await notice();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(localStorage.length).toBe(0);
});

it.each([
  ["Not now", undefined],
  ["Import conversations", "Import conversations"],
])("offers the dialog only once and waits for a choice: %s", async (choice, title) => {
  fetcher.mockResolvedValueOnce(Response.json({available:true}))
    .mockResolvedValueOnce(Response.json({conversations:[],workspaces:[]}));
  const unmount = await notice();
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(new URL("/api/dsh-science/import?availability=true", document.baseURI),
    expect.objectContaining({ credentials:"same-origin" }));
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Claude Science conversations are available");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => button(choice).click());
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe(title);
  expect(open).not.toHaveBeenCalled();
  unmount();
  fetcher.mockClear();
  await notice();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each(["Done", "Open"])("refreshes the native list before leaving import with %s", async choice => {
  const close = vi.fn();
  fetcher.mockResolvedValueOnce(Response.json({
    workspaces:[{id:"w",title:"Workspace",directory:"/workspace"}],
    conversations:[{id:"a",title:"First"},{id:"b",title:"Second"},{id:"c",title:"Third"},{id:"d",title:"Fourth"}],
  })).mockResolvedValueOnce(Response.json({results:[
    {id:"a",messages:2,archived:5,artifacts:0,missing:0,missingPreviews:3},
    {id:"b",error:"Unavailable"},
    {id:"c",existing:true},
    {id:"d",existing:false},
  ]}));
  await render(<ImportDialog close={close} host={host} renderFactorySlot={renderFactorySlot} />);
  await act(async () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await chooseWorkspace();
  await act(async () => button("Import (4)").click());
  expect(refresh).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();
  expect([...document.querySelectorAll('[role="dialog"] li')].map(item => item.textContent)).toEqual([
    "First · 2 chat messages · 5 source messages processed · 0 artifact versions · 3 image previews unavailable Open",
    "Second Unavailable",
    "Third · Already imported Open",
    "Fourth Open",
  ]);
  await act(async () => button(choice).click());
  expect(open.mock.calls).toEqual(choice === "Open" ? [["a"]] : []);
  expect(close).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});

async function chooseWorkspace(title = "Workspace — /workspace") {
  await act(async () => button("Choose a project").click());
  const row = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitemradio"], [role="menuitem"]')).find(node => node.textContent === title)!;
  await act(async () => row.click());
}

it("keeps same-name source IDs separate and requires an explicit mixed-source destination confirmation", async () => {
  fetcher.mockResolvedValueOnce(Response.json({workspaces:[{id:"w",title:"Workspace",directory:"/workspace"}],conversations:[
    {id:"a",title:"First",projectId:"p1",projectName:"Same"},
    {id:"b",title:"Second",projectId:"p2",projectName:"Same"},
    {id:"c",title:"Third"},
  ]})).mockResolvedValueOnce(Response.json({results:[]}));
  await render(<ImportDialog close={() => {}} host={host} renderFactorySlot={renderFactorySlot} />);
  expect([...document.querySelectorAll("legend")].map(node => node.textContent)).toEqual(["Same (p1)","Same (p2)","No project"]);
  await act(async () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  expect(button("Import (3)").disabled).toBe(true);
  await chooseWorkspace();
  expect(button("Import (3)").disabled).toBe(true);
  const confirmation = [...document.querySelectorAll("label")].find(node => node.textContent?.includes("Merge these"))!;
  await act(async () => confirmation.querySelector<HTMLInputElement>("input")!.click());
  expect(button("Import (3)").disabled).toBe(false);
  await act(async () => button("Import (3)").click());
  expect(JSON.parse(fetcher.mock.calls[1][1]!.body as string)).toEqual({workspace:"w",sessions:["a","b","c"]});
});

it("prefills a source name, cancels directory selection and reuses a created project after rename fails", async () => {
  fetcher.mockResolvedValueOnce(Response.json({workspaces:[],conversations:[{id:"a",title:"First",projectId:"p",projectName:"Source name"}]}));
  create.mockResolvedValue({ok:true,value:{workspace:{workspaceId:"new",title:"picked",path:"/picked"},created:true}});
  rename.mockResolvedValueOnce({ok:false,error:{message:"Try again"}}).mockResolvedValueOnce({ok:true,value:{}});
  await render(<ImportDialog close={() => {}} host={host} renderFactorySlot={renderFactorySlot} />);
  await act(async () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await act(async () => button("New project").click());
  expect(document.querySelector<HTMLInputElement>('[aria-label="New project name"]')!.value).toBe("Source name");
  expect(document.querySelector<HTMLFieldSetElement>("fieldset")!.disabled).toBe(true);
  await act(async () => button("Choose folder").click());
  await act(async () => button("Cancel folder").click());
  expect(button("Create project").disabled).toBe(true);
  expect(create).not.toHaveBeenCalled();
  await act(async () => button("Choose folder").click());
  await act(async () => button("Pick test folder").click());
  await act(async () => button("Create project").click());
  expect(document.body.textContent).toContain("Project created. Renaming failed: Try again");
  expect(button("picked")).toBeDefined();
  expect(button("Import (1)").disabled).toBe(true);
  await act(async () => button("Save project name").click());
  expect(create).toHaveBeenCalledExactlyOnceWith({path:"/picked"});
  expect(rename.mock.calls).toEqual([[{workspaceId:"new",title:"Source name"}],[{workspaceId:"new",title:"Source name"}]]);
  expect(button("Source name")).toBeDefined();
  expect(button("Import (1)").disabled).toBe(false);
});

it("never renames an existing project returned by directory creation and requires choosing it", async () => {
  fetcher.mockResolvedValueOnce(Response.json({workspaces:[],conversations:[{id:"a",title:"First",projectId:"p",projectName:"Source name"}]}));
  create.mockResolvedValue({ok:true,value:{workspace:{workspaceId:"old",title:"Keep name",path:"/picked"},created:false}});
  await render(<ImportDialog close={() => {}} host={host} renderFactorySlot={renderFactorySlot} />);
  await act(async () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await act(async () => button("New project").click());
  await act(async () => button("Choose folder").click());
  await act(async () => button("Pick test folder").click());
  await act(async () => button("Create project").click());
  expect(rename).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("This folder already belongs to Keep name");
  expect(button("Import (1)").disabled).toBe(true);
  await chooseWorkspace("Keep name — /picked");
  expect(button("Import (1)").disabled).toBe(false);
});

it("returns to only failed selections after a partial import", async () => {
  fetcher.mockResolvedValueOnce(Response.json({workspaces:[{id:"w",title:"Workspace",directory:"/workspace"}],
    conversations:[{id:"a",title:"First"},{id:"b",title:"Second"}]}))
    .mockResolvedValueOnce(Response.json({results:[{id:"a",messages:1},{id:"b",error:"Retry me"}]}))
    .mockResolvedValueOnce(Response.json({results:[{id:"b",messages:2}]}));
  await render(<ImportDialog close={() => {}} host={host} renderFactorySlot={renderFactorySlot} />);
  await act(async () => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await chooseWorkspace();
  await act(async () => button("Import (2)").click());
  await act(async () => button("Back").click());
  expect(document.body.textContent).toContain("First (already imported)");
  expect(button("Import (1)").disabled).toBe(false);
  await act(async () => button("Import (1)").click());
  expect(button("Open").closest("li")?.textContent).toBe("Second · 2 chat messages Open");
  expect(JSON.parse(fetcher.mock.calls[2][1]!.body as string)).toEqual({workspace:"w",sessions:["b"]});
});
