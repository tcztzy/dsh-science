// @vitest-environment happy-dom
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render } from "./render";
import { useQuoteDismiss } from "../client/QuoteComment";
import { DocumentPdfAnnotations, registerWordQuote } from "../client/word-quote";
import type { Annotation } from "../client/annotations";
import type { ClientContext } from "../client/slots";

const draft = vi.hoisted(() => ({notes:[] as Annotation[],editing:undefined as string | undefined,
  save:vi.fn<(note:Annotation) => void>(),remove:vi.fn<(id:string) => void>(),edit:vi.fn<(id?:string) => void>()}));
vi.mock("../client/annotations",async importOriginal => ({...await importOriginal<typeof import("../client/annotations")>(),useAnnotations:() => draft}));
vi.mock("../client/artifact-open",async importOriginal => ({...await importOriginal<typeof import("../client/artifact-open")>(),artifactSha256:() => Promise.resolve("exact-pdf-hash")}));

beforeEach(() => {
  draft.notes = []; draft.editing = undefined;
  draft.save.mockReset().mockImplementation(note => { draft.notes = [...draft.notes.filter(item => item.id !== note.id),note]; });
  draft.remove.mockReset().mockImplementation(id => { draft.notes = draft.notes.filter(item => item.id !== id); });
  draft.edit.mockReset().mockImplementation(id => { draft.editing = id; });
  vi.stubGlobal("ResizeObserver",class { observe() {} disconnect() {} });
  vi.stubGlobal("Highlight",class extends Set<Range> {});
  vi.stubGlobal("CSS",{highlights:new Map<string,Set<Range>>()});
  vi.stubGlobal("requestAnimationFrame",(callback:FrameRequestCallback) => { callback(0); return 1; });
  vi.stubGlobal("cancelAnimationFrame",() => {});
  vi.spyOn(Element.prototype,"getBoundingClientRect").mockReturnValue(new DOMRect(0,0,500,500));
  vi.spyOn(Element.prototype,"getClientRects").mockImplementation(() => [new DOMRect(0,0,500,500)] as unknown as DOMRectList);
  vi.spyOn(Range.prototype,"getClientRects").mockImplementation(() => [new DOMRect(50,50,100,20)] as unknown as DOMRectList);
  vi.spyOn(Element.prototype,"scrollIntoView").mockImplementation(() => {});
});
function action(label:string) { return document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!; }
async function selectText() {
  const node = document.querySelector(".textLayer span")!.firstChild!;
  const range = document.createRange(); range.setStart(node,0); range.setEnd(node,5);
  const selection = document.getSelection()!;
  selection.removeAllRanges(); selection.addRange(range);
  await act(async () => {
    node.parentElement!.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0,pointerId:1}));
    window.dispatchEvent(new PointerEvent("pointerup",{button:0,pointerId:1}));
  });
}

it("keeps a saved document draft highlight after adding and supports cancel and deletion from its marker", async () => {
  await render(<DocumentPdfAnnotations sessionId="s" path="paper.pdf" address="resource" data={new Uint8Array([1])}>
    <div data-document-zoom-scrollport><div data-pdf-preview><div className="page" data-page-number="1"><div className="textLayer"><span>First passage.</span></div></div></div></div>
  </DocumentPdfAnnotations>);
  await selectText();
  expect(document.querySelector('form[aria-label="PDF annotation"]')).not.toBeNull();
  draft.save.mockImplementationOnce(() => { throw new Error("Draft busy"); });
  await act(async () => action("Add quote to chat").click());
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("Draft busy");
  expect(document.querySelector('form[aria-label="PDF annotation"]')).not.toBeNull();
  await act(async () => action("Add quote to chat").click());
  expect(draft.notes).toHaveLength(1);
  const saved = draft.notes[0];
  expect(saved).toMatchObject({kind:"document",target:'pdf:["resource","exact-pdf-hash"]',number:1,note:"",label:"First",
    location:{address:"resource",revision:"exact-pdf-hash",pages:[{page:1,start:0,end:5,text:"First"}]}});
  expect(saved.text).toContain("Annotation 1\nPDF document: paper.pdf");
  expect(document.querySelector('form[aria-label="PDF annotation"]')).toBeNull();
  expect(action("Edit annotation 1")).not.toBeNull();
  expect(CSS.highlights.get("science-document")?.size).toBe(1);
  await act(async () => action("Edit annotation 1").click());
  expect(action("Save annotation")).not.toBeNull();
  await act(async () => action("Cancel annotation").click());
  expect(draft.notes[0]).toBe(saved);
  expect(action("Edit annotation 1")).not.toBeNull();
  await act(async () => action("Edit annotation 1").click());
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Annotation note"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"Edited note");
    input.dispatchEvent(new Event("input",{bubbles:true}));
  });
  await act(async () => action("Save annotation").click());
  expect(draft.notes[0]).toMatchObject({id:saved.id,number:1,note:"Edited note"});
  expect(draft.notes[0].text).toContain("Comment: Edited note");
  await act(async () => action("Edit annotation 1").click());
  await act(async () => action("Delete annotation").click());
  expect(draft.remove).toHaveBeenCalledExactlyOnceWith(saved.id);
  expect(document.querySelector(".dsh-science-document-marker")).toBeNull();
  expect(CSS.highlights.has("science-document")).toBe(false);
});

it("delegates only native PDF cells and retains their store, locale and injected controls", () => {
  const store = {}, inject = () => ({native:true});
  const original = () => null;
  const register = vi.fn((_definition:object,_component:unknown) => () => {});
  const context = {
    effect:(effect:() => void) => effect(),
    slots:{inject:(_name:string,install:() => unknown) => install(),subscribe:() => () => {},register,
      entries:(name:string) => [{module:"@deepseek-ai/dsh-client-ui-sidebar-documentpreview",options:{key:
        "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/" + (name.endsWith("office.pdf") ? "office" : "pdf")},component:original,store,inject,locale:"sidebarPdf"}]},
  } as unknown as ClientContext;
  registerWordQuote(context);
  expect(register.mock.calls.map(call => call[0])).toEqual([
    {name:"sidebar.right.tab.document",key:"@deepseek-ai/dsh-client-ui-sidebar-documentpreview/pdf",priority:-1,store,inject,locale:"sidebarPdf"},
    {name:"sidebar.right.tab.document.office.pdf",key:"@deepseek-ai/dsh-client-ui-sidebar-documentpreview/office",priority:-1,store,inject,locale:"sidebarPdf"},
  ]);
});

it("closes the prior editor across preview types without cancelling the newly selected draft note", async () => {
  function Editor({close}:{close:() => void}) {
    const popup = useQuoteDismiss({},close);
    return <div ref={popup} />;
  }
  const image = vi.fn(), document = vi.fn();
  await render(<Editor close={image} />);
  await render(<Editor close={document} />);
  expect(image).toHaveBeenCalledExactlyOnceWith("superseded");
  expect(document).not.toHaveBeenCalled();
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"})); });
  expect(document).toHaveBeenCalledOnce();
});
