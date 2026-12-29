// @vitest-environment happy-dom
import { act } from "react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { render } from "./render";
import { observeWord, WordComment, type OfficeRemote } from "../client/native-word";
import type { Annotation } from "../client/annotations";

const draft = vi.hoisted(() => ({
  value: {notes:[] as Annotation[],editing:undefined as string | undefined},
  listeners: new Set<() => void>(), failure: "",
  update(value: {notes:Annotation[];editing?:string}) {
    this.value = {notes:value.notes,editing:value.editing};
    for (const listener of this.listeners) listener();
  },
}));
vi.mock("../client/annotations", async () => {
  const { useSyncExternalStore } = await import("react");
  const { nextNumber } = await vi.importActual<typeof import("../client/annotations")>("../client/annotations");
  const edit = (editing?:string) => draft.update({...draft.value,editing});
  const save = (note:Annotation) => {
    if (draft.failure) throw new Error(draft.failure);
    draft.update({notes:[...draft.value.notes.filter(item => item.id !== note.id),note]});
  };
  const remove = (id:string) => draft.update({notes:draft.value.notes.filter(item => item.id !== id)});
  return {nextNumber,useAnnotations:() => ({
    ...useSyncExternalStore(listener => {draft.listeners.add(listener);return () => {draft.listeners.delete(listener);};},() => draft.value),
    edit,save,remove,
  })};
});

beforeEach(() => {
  draft.value = {notes:[],editing:undefined};
  draft.failure = "";
  vi.spyOn(Element.prototype,"getClientRects").mockReturnValue([new DOMRect(0,0,800,900)] as unknown as DOMRectList);
  vi.spyOn(Element.prototype,"getBoundingClientRect").mockImplementation(function(this:Element) {
    return this.hasAttribute("data-office-selection") || this.hasAttribute("data-science-word-highlight")
      ? new DOMRect(50,100,150,20) : new DOMRect(0,0,800,900);
  });
  onTestFinished(() => {vi.restoreAllMocks();});
});

const address = "dsh-resource://file/session/S/same.docx";
const docKey = JSON.stringify([address,"tab",1]);
const pages = "0,0,1000,1000";
const target = "office:" + JSON.stringify([address,"v1"]);
function saved(id:string,number:number,rectangles="20,40,120,30"):Annotation {
  return {id,number,kind:"document",target,note:"Original comment",label:"Repeated phrase",text:"Original quote",
    location:{type:"office",address,version:"v1",pages,rectangles,locations:["Page 1: x=2.0%–14.0%, y=4.0%–7.0%"],selected:"Repeated phrase"}};
}
function button(label:string) { return document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!; }
async function comment(text:string) {
  await act(async () => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Annotation note"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,text);
    input.dispatchEvent(new Event("input",{bubbles:true}));
  });
}

async function preview(version="v1",geometry=pages) {
  type Frame = {documentId:string;event:{kind:"callback";type:number;payload:string}};
  let incoming = Promise.withResolvers<Frame | undefined>();
  const selection = vi.fn(async (documentId:string) => ({ok:true as const,value:{documentId,text:"Repeated phrase"}}));
  const remote:OfficeRemote = {
    officePreview:{selection,async *events() {
      while (true) {
        const frame = await incoming.promise;
        if (!frame) return;
        yield frame;
      }
    }},
    $stream:options => ({async *[Symbol.asyncIterator]() {
      for await (const value of options.open(new AbortController().signal)) yield {value,accept() {}};
    },dispose:async () => { incoming.resolve(undefined); }}),
  };
  const bridge = observeWord({views:{getSnapshot:() => [],subscribe:() => () => {}},connection:{
    open:async () => ({documentId:"document",version,format:"docx",info:{documentType:"text",rectangles:geometry}}),
    release:async () => {},
  }},remote);
  await bridge.office.connection.open({address,sessionId:"S",owner:"tab",revision:1,path:"same.docx"});
  const pane = document.body.appendChild(document.createElement("div"));
  pane.innerHTML = '<div data-office-viewport><div style="position:relative;--office-content-scale:0.1"><div data-office-interaction-overlay><span data-office-selection></span></div></div></div>';
  const signal = new AbortController().signal;
  const ui = () => <WordComment bridge={bridge} root={{current:pane}} docKey={docKey} sessionId="S" address={address} signal={signal} />;
  let unmount = await render(ui());
  onTestFinished(() => {unmount();pane.remove();bridge.dispose();});
  return {pane,bridge,selection,
    async select(payload="20,40,120,30") {
      await act(async () => {
        const previous = incoming;
        incoming = Promise.withResolvers<Frame | undefined>();
        previous.resolve({documentId:"document",event:{kind:"callback",type:2,payload}});
        await Promise.resolve();
      });
    },
    async reopen() {unmount();unmount = await render(ui());},
  };
}

it("keeps numbered highlights after adding and reopening, and saves exact source geometry and full comments", async () => {
  const io = await preview();
  await io.select();
  await comment("First full comment");
  await act(async () => button("Add quote to chat").click());
  const first = draft.value.notes[0];
  expect(first).toMatchObject({kind:"document",target,number:1,label:"Word: Repeated phrase",note:"First full comment",
    location:{address,version:"v1",rectangles:"20,40,120,30",selected:"Repeated phrase"}});
  expect(first.text).toContain("Selected text: Repeated phrase\nComment: First full comment");
  expect(first.text).toContain("Document version: v1\nAnnotation: 1");
  expect(first.text).toContain("Page 1: x=2.0%–14.0%, y=4.0%–7.0%");
  expect(document.querySelector('form[aria-label="Word annotation"]')).toBeNull();
  expect(button("Edit Word annotation 1")).toBeTruthy();
  await io.select("20,80,120,30");
  await act(async () => button("Add quote to chat").click());
  expect(draft.value.notes.map(note => note.number)).toEqual([1,2]);
  expect(document.querySelectorAll("[data-science-word-highlight]")).toHaveLength(2);
  await io.reopen();
  expect(document.querySelectorAll("[data-science-word-highlight]")).toHaveLength(2);
  expect(button("Edit Word annotation 1")).toBeTruthy();
  expect(button("Edit Word annotation 2")).toBeTruthy();
});

it("edits and cancels from persistent markers, deletes only that note, and preserves numbering", async () => {
  draft.value.notes = [saved("one",1),saved("two",2),saved("three",3)];
  const io = await preview();
  const tops = [1,2,3].map(number => button(`Edit Word annotation ${number}`).style.top);
  expect(new Set(tops).size).toBe(3);
  await act(async () => button("Edit Word annotation 2").click());
  expect(document.querySelector<HTMLInputElement>('input[aria-label="Annotation note"]')?.value).toBe("Original comment");
  await comment("Discarded edit");
  await act(async () => button("Cancel annotation").click());
  expect(draft.value.notes[1].note).toBe("Original comment");
  await act(async () => button("Edit Word annotation 2").click());
  await comment("Updated comment");
  await act(async () => button("Save annotation").click());
  expect(draft.value.notes.find(note => note.id === "two")).toMatchObject({number:2,note:"Updated comment"});
  expect(io.selection).not.toHaveBeenCalled();
  await act(async () => button("Edit Word annotation 2").click());
  await act(async () => button("Delete annotation").click());
  expect(draft.value.notes.map(note => note.number)).toEqual([1,3]);
  expect(button("Edit Word annotation 2")).toBeNull();
  await io.select();
  await act(async () => button("Add quote to chat").click());
  expect(draft.value.notes.map(note => note.number)).toEqual([1,3,4]);
});

it("locates a draft edit by its saved rectangle instead of a repeated phrase, with synchronized draft deletion", async () => {
  draft.value.notes = [saved("first",1,"20,40,120,30"),saved("second",2,"20,400,120,30")];
  const io = await preview();
  await act(async () => draft.update({...draft.value,editing:"second"}));
  const highlights = Array.from(io.pane.querySelectorAll<HTMLElement>("[data-science-word-highlight]"));
  expect(highlights.map(mark => mark.style.top)).toEqual(["calc(40px * var(--office-content-scale))","calc(400px * var(--office-content-scale))"]);
  expect(highlights[1].style.outlineWidth).toBe("1px");
  expect(highlights[1].style.outlineColor).toBe("#a16207");
  await act(async () => draft.update({notes:[draft.value.notes[0]]}));
  expect(io.pane.querySelectorAll("[data-science-word-highlight]")).toHaveLength(1);
  expect(document.querySelector('form[aria-label="Word annotation"]')).toBeNull();
  expect(io.selection).not.toHaveBeenCalled();
});

it.each(["version","layout","address"])("refuses to restore a matching phrase after the %s changes", async changed => {
  const note = saved("one",1);
  if (changed === "address") note.location = {...note.location as object,address:"dsh-resource://file/session/Other/same.docx"};
  draft.value = {notes:[note],editing:"one"};
  await preview(changed === "version" ? "v2" : "v1",changed === "layout" ? "0,0,1000,2000" : pages);
  expect(document.querySelectorAll("[data-science-word-highlight]")).toHaveLength(0);
  expect(document.querySelector('form[aria-label="Word annotation"]')).toBeNull();
  expect(draft.value.notes[0]).toEqual(note);
});

it("keeps the original draft and editor when saving fails", async () => {
  draft.value.notes = [saved("one",1)];
  await preview();
  await act(async () => button("Edit Word annotation 1").click());
  await comment("Unsaved comment");
  draft.failure = "The DSH draft is busy.";
  await act(async () => button("Save annotation").click());
  expect(draft.value.notes[0].note).toBe("Original comment");
  expect(document.querySelector('[role="alert"]')?.textContent).toBe("The DSH draft is busy.");
  expect(document.querySelector<HTMLInputElement>('input[aria-label="Annotation note"]')?.value).toBe("Unsaved comment");
});

it("starts a fresh note when selecting another passage during an edit without changing the original", async () => {
  draft.value.notes = [saved("one",1)];
  const io = await preview();
  await act(async () => button("Edit Word annotation 1").click());
  await comment("Abandoned edit");
  await io.select("20,400,120,30");
  expect(draft.value.editing).toBeUndefined();
  expect(draft.value.notes[0].note).toBe("Original comment");
  await act(async () => button("Add quote to chat").click());
  expect(draft.value.notes.map(note => [note.number,note.note])).toEqual([[1,"Original comment"],[2,""]]);
});

it("relocates an invalid version only after an explicit new native selection", async () => {
  draft.value = {notes:[saved("one",1)],editing:"one"};
  const io = await preview("v2");
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Select the text again");
  await io.select("20,400,120,30");
  await act(async () => button("Save annotation").click());
  expect(draft.value.notes).toHaveLength(1);
  expect(draft.value.notes[0]).toMatchObject({id:"one",note:"Original comment",
    location:{version:"v2",rectangles:"20,400,120,30"}});
  expect(button("Edit Word annotation 1")).toBeTruthy();
});

it("keeps exact highlights during zoom and gives colliding markers distinct positions", async () => {
  draft.value.notes = [saved("one",1),saved("two",2)];
  const io = await preview();
  const layer = io.pane.querySelector<HTMLElement>("[data-office-interaction-overlay]")!.parentElement!;
  await act(async () => {layer.style.setProperty("--office-content-scale","0.2");await Promise.resolve();});
  expect(button("Edit Word annotation 1").style.top).toBe("8px");
  expect(button("Edit Word annotation 2").style.top).toBe("32px");
  expect(io.pane.querySelector<HTMLElement>("[data-science-word-highlight]")?.style.top).toBe("calc(40px * var(--office-content-scale))");
});
