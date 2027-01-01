// @vitest-environment happy-dom
import { createElement, act } from "react";
import { describe, expect, it, vi } from "vitest";
import { locale, render } from "./render";
import { annotationSpan, nextNumber, registerAnnotations, useAnnotations, type Annotation, type AnnotationInput } from "../client/annotations";
import type { ClientContext } from "../client/slots";
import { imageQuoteText } from "../client/image-quote";
import { artifactQuotes } from "../src/artifact-reference";

type Reference = AnnotationInput["draftSnapshot"]["references"][number];
type Trigger = { openReference(session: { sessionId: string }, ref: { ref: string }): boolean;
  codec: { serialize(ref: string, signal: AbortSignal): Promise<string> } };
const note = (id: string, number: number, kind: "image" | "document" = "image"): Annotation => ({
  id, number, kind, target: "image:1", note: "note " + id, label: "chart", text: "Annotation " + number + "\n" + id,
  location: { x: .3, y: .4, address: "dsh-resource://file/session/session/chart.png" },
});

function fixture() {
  let references: Reference[] = [];
  let quotes = [{ offset: 2, length: 30 }];
  let revision = 0;
  let phase = "plain";
  let ids = ["user-image"];
  const objects = new Set(ids);
  const listeners = new Set<() => void>();
  const publish = () => { for (const listener of listeners) listener(); };
  const state = { getSnapshot: () => ({ draftRev: revision, phase, attachmentIds: ids }), subscribe: (listener: () => void) => {
    listeners.add(listener); return () => { listeners.delete(listener); };
  } };
  let nextId = 0;
  const foreign = { source: "foreign", ref: "original", label: "foreign", clipboardText: "@other", offset: 33, length: 6 };
  references.push(foreign);
  const changed = () => { revision++; publish(); };
  const input: AnnotationInput = {
    state, get draftSnapshot() { return { references, quotes }; },
    addReferences(refs) {
      if (phase !== "plain") return false;
      for (const ref of refs) {
        const offset = references.at(-1) ? references.at(-1)!.offset + references.at(-1)!.length + 1 : 33;
        references = [...references, { ...ref, offset, length: ref.clipboardText.length }];
      }
      changed(); return true;
    },
    insertReference(ref, span) {
      if (span.draftRev !== revision || phase !== "plain") return false;
      const index = references.findIndex(item => {
        // The fixture's independent physical layout: text, quote, text, then references separated by spaces.
        const at = references.indexOf(item);
        return span.start === 4 + at * 2 && span.end === 5 + at * 2;
      });
      if (index < 0) return false;
      const old = references[index];
      const difference = ref.clipboardText.length - old.length;
      references = references.map((item, i) => i === index ? { ...ref, offset: old.offset, length: ref.clipboardText.length }
        : i > index ? { ...item, offset: item.offset + difference } : item);
      changed(); return true;
    },
    actions: { insertText(text, span) {
      if (text !== "" || phase !== "plain" || span.draftRev !== revision) return false;
      const index = references.findIndex((_, index) => span.start === 4 + index * 2);
      if (index < 0) return false;
      const old = references[index];
      references = references.filter((_, i) => i !== index).map((item, i) => i >= index ? { ...item, offset: item.offset - old.length - 1 } : item);
      changed(); return true;
    } },
    addAttachments(next) { if (phase !== "plain") return false; ids = [...ids, ...next]; publish(); return true; },
    removeAttachment(id) { if (!ids.includes(id) || phase !== "plain") return false; ids = ids.filter(item => item !== id); publish(); return true; },
  };
  let trigger: Trigger;
  let release: (() => void) | undefined;
  const conversation = {
    input: { for: () => input },
    createDrafts: vi.fn(() => { const id = "owned-" + ++nextId; objects.add(id); return [{ id }]; }),
    releaseDraftAttachment: vi.fn((id: string) => { objects.delete(id); }),
    resolveDraftAttachments: (values: readonly string[]) => values.filter(id => objects.has(id)).map(id => ({ id })),
  };
  const openResourceIn = vi.fn();
  const ctx = {
    locale, conversation,
    get: (name: string) => name === "sessions" ? { scope: () => ({}) } : {
      registerSource: (value: Trigger) => { trigger = value; return vi.fn(); },
    },
    effect: (register: () => () => void) => { release = register(); },
    sidebarRight: { openResourceIn, openTabIn: vi.fn() },
  } as unknown as ClientContext & { conversation: typeof conversation };
  registerAnnotations(ctx);
  let api: ReturnType<typeof useAnnotations>;
  function Consumer() { api = useAnnotations("session"); return null; }
  return {
    mount: () => render(createElement(Consumer)), api: () => api, input, conversation, openResourceIn,
    trigger: () => trigger, refs: () => references, close: () => release?.(),
    clear() { references = [foreign]; changed(); },
    snapshot: () => references,
    restore(value: Reference[]) { references = value; changed(); },
    expired(id: string) { objects.delete(id); },
    phase(value: string) { phase = value; publish(); },
    ordinaryQuote: () => quotes,
  };
}

describe("native annotation draft bridge", () => {
  it("converts full semantic ranges, including ordinary Quotes and foreign References", () => {
    const f = fixture();
    const ref = { source: "science-annotation", ref: "x", label: "x", clipboardText: "long annotation", offset: 40, length: 15 };
    f.input.addReferences([ref]);
    expect(annotationSpan(f.input, f.refs()[1])).toEqual({ start: 6, end: 7, draftRev: 1 });
    f.close();
  });

  it("edits only its own occurrence, preserves unrelated draft content, and uses stable numbering", async () => {
    const f = fixture(); await f.mount();
    act(() => f.api().save(note("one", 1, "document")));
    act(() => f.api().save(note("three", 3, "document")));
    act(() => f.api().save({ ...note("one", 1, "document"), text: "changed\nfull text", note: "changed" }));
    expect(f.api().notes.map(item => item.id)).toEqual(["one", "three"]);
    expect(f.api().notes[0].note).toBe("changed");
    expect(f.refs()[0].ref).toBe("original");
    expect(f.ordinaryQuote()).toEqual([{ offset: 2, length: 30 }]);
    expect(nextNumber(f.api().notes, "image:1")).toBe(4);
    act(() => f.api().remove("three"));
    expect(nextNumber(f.api().notes, "image:1")).toBe(2);
    const ref = f.refs()[1];
    expect(ref.label).toBe("1. chart · changed");
    act(() => { f.trigger().openReference({ sessionId: "session" }, ref); });
    expect(f.api().editing).toBe("one");
    expect(f.openResourceIn).toHaveBeenCalledWith("session", "dsh-resource://file/session/session/chart.png");
    f.close();
  });

  it("shares only its owned same-target image and restores it when native undo restores the references", async () => {
    const f = fixture(); await f.mount();
    const file = new File(["original"], "chart.png", { type: "image/png" });
    act(() => f.api().save(note("one", 1), file));
    act(() => f.api().save(note("two", 2), file));
    expect(f.conversation.createDrafts).toHaveBeenCalledTimes(1);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image", "owned-1"]);
    const refs = f.snapshot();
    act(() => f.clear());
    expect(f.api().notes).toEqual([]);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image"]);
    expect(f.conversation.releaseDraftAttachment).not.toHaveBeenCalled();
    act(() => f.restore(refs));
    expect(f.api().notes).toHaveLength(2);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image", "owned-1"]);
    act(() => f.clear());
    act(() => f.api().save(note("new", 1), file));
    expect(f.conversation.createDrafts).toHaveBeenCalledTimes(1);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image", "owned-1"]);
    act(() => f.clear());
    f.close();
    expect(f.conversation.releaseDraftAttachment).toHaveBeenCalledWith("owned-1");
  });

  it("keeps adjacent native References as independently parseable historical scientific quotes", async () => {
    const f = fixture(); await f.mount();
    const version = "fa259fcf-674d-47be-859e-dc4ef382a010";
    for (const number of [1, 3]) {
      act(() => f.api().save({ ...note(String(number), number, "document"),
        text: imageQuoteText(undefined, { x: .3, y: .4 }, "full note " + number, "chart.png", version, "image/png", false, number) }));
    }
    const parts = await Promise.all(f.refs().slice(1).map(ref => f.trigger().codec.serialize(ref.ref, new AbortController().signal)));
    const message = "Ordinary text " + parts.join(" ") + " more ordinary text";
    expect([...artifactQuotes(message)].map(match => match.data.pins[0])).toEqual([
      { number: 1, x: .3, y: .4, note: "full note 1" },
      { number: 3, x: .3, y: .4, note: "full note 3" },
    ]);
    expect(message).toContain("\n\n> Open artifacts:");
    expect(message).toContain("Plot source not recorded.\n\n more ordinary text");
    f.close();
  });

  it("releases rejected new attachments and preserves existing notes when reference replacement is rejected", async () => {
    const f = fixture(); await f.mount();
    const file = new File(["image"], "chart.png");
    vi.spyOn(f.input, "addAttachments").mockReturnValueOnce(false);
    expect(() => f.api().save(note("one", 1), file)).toThrow(/add the image attachment/u);
    expect(f.conversation.releaseDraftAttachment).toHaveBeenCalledWith("owned-1");
    vi.spyOn(f.input, "addReferences").mockReturnValueOnce(false);
    expect(() => f.api().save(note("one", 1), file)).toThrow(/update the annotation/u);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image"]);
    expect(f.conversation.releaseDraftAttachment).toHaveBeenCalledWith("owned-2");
    act(() => f.api().save(note("one", 1), file));
    vi.spyOn(f.input, "insertReference").mockReturnValueOnce(false);
    expect(() => f.api().save({ ...note("one", 1), text: "rejected" })).toThrow(/update the annotation/u);
    expect(f.api().notes[0].text).toBe("Annotation 1\none");
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image", "owned-3"]);
    f.close();
  });

  it("rejects an invalid attachment count and restores one explicitly replaced image for its whole exact-target group", async () => {
    const f = fixture(); await f.mount();
    const file = new File(["image"], "chart.png");
    f.conversation.createDrafts.mockReturnValueOnce([{ id: "bad-one" }, { id: "bad-two" }]);
    expect(() => f.api().save(note("one", 1), file)).toThrow(/prepare the image/u);
    expect(f.conversation.releaseDraftAttachment).toHaveBeenCalledWith("bad-one");
    expect(f.conversation.releaseDraftAttachment).toHaveBeenCalledWith("bad-two");
    act(() => f.api().save(note("one", 1), file));
    act(() => f.api().save(note("two", 2)));
    act(() => { f.input.removeAttachment("owned-1"); });
    f.expired("owned-1");
    act(() => f.api().save(note("one", 1), file));
    expect(f.api().notes.map(item => item.attachment)).toEqual(["owned-2", "owned-2"]);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image", "owned-2"]);
    await expect(f.trigger().codec.serialize(f.refs()[2].ref, new AbortController().signal)).resolves.toBe("\n\n> Annotation 2\n> two\n\n");
    f.close();
  });

  it("blocks missing/expired attachments, preserves failed drafts and serializes the captured historical text", async () => {
    const f = fixture(); await f.mount();
    act(() => f.api().save(note("one", 1), new File(["image"], "chart.png")));
    const original = f.refs()[1].ref;
    act(() => f.api().save({ ...note("one", 1), text: "edited" }));
    await expect(f.trigger().codec.serialize(original, new AbortController().signal)).resolves.toBe("\n\n> Annotation 1\n> one\n\n");
    act(() => { f.input.removeAttachment("owned-1"); });
    expect(() => f.trigger().codec.serialize(original, new AbortController().signal)).toThrow(/image attachment is missing/u);
    expect(f.api().notes).toHaveLength(1);
    expect(f.input.state.getSnapshot().attachmentIds).toEqual(["user-image"]);
    act(() => { f.input.addAttachments(["owned-1"]); });
    f.expired("owned-1");
    expect(() => f.trigger().codec.serialize(original, new AbortController().signal)).toThrow(/image attachment is missing/u);
    expect(() => f.api().save(note("two", 2))).toThrow(/image attachment is missing/u);
    act(() => f.phase("sending"));
    expect(() => f.api().save(note("other", 2))).toThrow(/busy/u);
    f.close();
  });
});
