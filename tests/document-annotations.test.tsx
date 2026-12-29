// @vitest-environment happy-dom
import { act, createRef } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render } from "./render";
import { pdfLocation, restorePdfSelection, PdfAnnotations } from "../client/pdf-selection";
import type { Annotation } from "../client/annotations";

function pdf() {
  const preview = document.body.appendChild(document.createElement("div"));
  preview.innerHTML = '<div data-document-zoom-scrollport><div data-pdf-preview><div class="page" data-page-number="1"><div class="textLayer"><span>Repeat. </span><span>Repeat. </span><span>End.</span></div></div><div class="page" data-page-number="2"><div class="textLayer"><span>Second page.</span></div></div></div></div>';
  const layers = [...preview.querySelectorAll<HTMLElement>(".textLayer")];
  return {preview,layers,dispose:() => preview.remove()};
}
function selected(preview:HTMLElement,layer:Element,start:number,end:number) {
  const range = document.createRange();
  range.setStart(layer.firstChild!.firstChild!,start);
  range.setEnd(layer.firstChild!.firstChild!,end);
  return {preview,pages:[{page:1,layer,range,text:range.toString()}],text:range.toString()};
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver",class { observe() {} disconnect() {} });
  vi.stubGlobal("Highlight",class extends Set<Range> {});
  vi.stubGlobal("CSS",{highlights:new Map<string,Set<Range>>()});
  vi.spyOn(Element.prototype,"scrollIntoView").mockImplementation(() => {});
});

it("restores the same occurrence by exact offsets after PDF.js replaces and splits its text nodes", () => {
  const {preview,layers,dispose} = pdf();
  const range = document.createRange();
  range.selectNodeContents(layers[0].children[1]);
  const selection = {preview,pages:[{page:1,layer:layers[0],range,text:"Repeat."}],text:"Repeat."};
  const location = pdfLocation(selection,"dsh-resource://file/session/s/report.pdf","sha256:original");
  expect(location).toEqual({address:"dsh-resource://file/session/s/report.pdf",revision:"sha256:original",
    pages:[{page:1,start:8,end:16,text:"Repeat."}]});
  layers[0].innerHTML = '<span>Repeat. Re</span><span>peat. End.</span>';
  const restored = restorePdfSelection(preview,location)!;
  expect(restored.pages[0].range.startContainer.textContent).toBe("Repeat. Re");
  expect(restored.pages[0].range.startOffset).toBe(8);
  expect(restored.pages[0].range.endContainer.textContent).toBe("peat. End.");
  expect(restored.pages[0].range.endOffset).toBe(6);
  expect(restored.text).toBe("Repeat.");
  // A matching phrase elsewhere is insufficient when the original offset changed.
  layers[0].innerHTML = '<span>Repeat. Different. Repeat.</span>';
  expect(restorePdfSelection(preview,location)).toBeUndefined();
  dispose();
});

it("restores each page of a cross-page selection and refuses missing or changed pages", () => {
  const {preview,layers,dispose} = pdf();
  const first = selected(preview,layers[0],0,7).pages[0];
  const secondRange = document.createRange();
  secondRange.selectNodeContents(layers[1]);
  const location = pdfLocation({preview,pages:[first,{page:2,layer:layers[1],range:secondRange,text:"Second page."}],
    text:"Repeat.\nSecond page."},"address","revision");
  expect(location.pages).toEqual([{page:1,start:0,end:7,text:"Repeat."},{page:2,start:0,end:12,text:"Second page."}]);
  expect(restorePdfSelection(preview,location)?.text).toBe("Repeat.\nSecond page.");
  layers[1].remove();
  expect(restorePdfSelection(preview,location)).toBeUndefined();
  dispose();
});

it("keeps draft highlights and separately clickable numbers, reopening the exact saved range", async () => {
  const {preview,layers,dispose} = pdf();
  vi.spyOn(Element.prototype,"getBoundingClientRect").mockReturnValue(new DOMRect(0,0,500,500));
  vi.spyOn(Range.prototype,"getClientRects").mockImplementation(() => [new DOMRect(50,50,100,20)] as unknown as DOMRectList);
  const location = pdfLocation(selected(preview,layers[0],0,7),"address","revision");
  const one:Annotation = {id:"one",kind:"document",target:"exact",number:1,note:"A",label:"Repeat.",text:"full",location};
  const three = {...one,id:"three",number:3,note:"C"};
  const foreign = {...one,id:"foreign",target:"another-revision",number:2};
  const ref = createRef<HTMLDivElement>();
  ref.current = preview;
  const onOpen = vi.fn();
  const onError = vi.fn();
  const unmount = await render(<PdfAnnotations preview={ref} target="exact" notes={[one,three,foreign]} onOpen={onOpen} onError={onError} />);
  const markers = [...document.querySelectorAll<HTMLButtonElement>(".dsh-science-document-marker")];
  expect(markers.map(marker => marker.textContent)).toEqual(["1","3"]);
  expect(markers[0].style.top).not.toBe(markers[1].style.top);
  expect(CSS.highlights.get("science-document")?.size).toBe(2);
  await act(async () => markers[1].click());
  expect(onOpen).toHaveBeenCalledOnce();
  expect(onOpen.mock.calls[0][0]).toBe(three);
  expect(onOpen.mock.calls[0][1].text).toBe("Repeat.");
  expect(onError).not.toHaveBeenCalled();
  unmount();
  expect(CSS.highlights.has("science-document")).toBe(false);
  dispose();
});

it("opens a draft when PDF.js fills the text layer between rendering and scrolling to the page", async () => {
  const {preview,layers,dispose} = pdf();
  const location = pdfLocation(selected(preview,layers[0],0,7),"address","revision");
  const note:Annotation = {id:"one",kind:"document",target:"exact",number:1,note:"A",label:"Repeat.",text:"full",location};
  const onOpen = vi.fn(), onError = vi.fn();
  layers[0].replaceChildren();
  vi.spyOn(Element.prototype,"scrollIntoView").mockImplementationOnce(() => { layers[0].textContent = "Repeat."; });
  const unmount = await render(<PdfAnnotations preview={{current:preview}} target="exact" notes={[note]}
    editing={note.id} onOpen={onOpen} onError={onError} />);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(note, expect.objectContaining({text:"Repeat."}));
  expect(onError).not.toHaveBeenCalled();
  unmount();
  dispose();
});
