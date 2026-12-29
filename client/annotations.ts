import { useSyncExternalStore } from "react";
import { z } from "zod";
import { formatQuoteText } from "@deepseek-ai/dsh-client-ui-primitives";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import type { ClientContext } from "./slots";
import type { ImageQuoteConversation } from "./image-quote";

const source = "science-annotation";
const annotationSchema = z.object({
  id: z.string().min(1), kind: z.enum(["image", "document"]), target: z.string().min(1),
  number: z.number().int().positive(), note: z.string(), label: z.string(), text: z.string().min(1),
  location: z.unknown(), attachment: z.string().optional(),
});
export type Annotation = z.infer<typeof annotationSchema>;
const referenceSchema = z.object({ session: z.string(), annotation: annotationSchema });
type Reference = { source: string; ref: string; label: string; clipboardText: string };
type Range = { offset: number; length: number };
type Span = { start: number; end: number; draftRev: number };
export interface AnnotationInput {
  state: ObservableSnapshot<{ draftRev: number; phase: string; attachmentIds: readonly string[] }>;
  // rc.1's semantic snapshot is an internal dependency: public state omits ordinary Quote ranges.
  readonly draftSnapshot: { references: readonly (Reference & Range)[]; quotes?: readonly Range[] };
  addReferences(refs: readonly Reference[]): boolean;
  insertReference(reference: Reference, span: Span): boolean;
  actions: { insertText(text: string, span: Span): boolean };
  addAttachments(ids: readonly string[]): boolean;
  removeAttachment(id: string): boolean;
}
interface Conversation extends ImageQuoteConversation {
  input: { for(scope: unknown): AnnotationInput };
  resolveDraftAttachments(ids: readonly string[]): readonly { id: string }[];
}
interface TriggerSource {
  trigger: "@"; name: string;
  candidates(): Promise<never[]>;
  onPick(): undefined;
  openReference(session: { sessionId: string }, reference: { ref: string }): boolean;
  codec: { clipboardText(ref: string): string; serialize(ref: string, signal: AbortSignal): Promise<string> };
}

/** Both native Reference and ordinary Quote nodes occupy one detect-coordinate character. */
export function annotationSpan(input: AnnotationInput, reference: Range): Span {
  const { references, quotes = [] } = input.draftSnapshot;
  const start = [...references, ...quotes].filter(item => item.offset < reference.offset)
    .reduce((offset, item) => offset - item.length + 1, reference.offset);
  return { start, end: start + 1, draftRev: input.state.getSnapshot().draftRev };
}
export function nextNumber(notes: readonly Annotation[], target: string): number {
  return Math.max(0, ...notes.filter(note => note.target === target).map(note => note.number)) + 1;
}
function decode(ref: string) { return referenceSchema.parse(JSON.parse(ref)); }
function reference(session: string, annotation: Annotation): Reference {
  return { source, ref: JSON.stringify({ session, annotation }), label: [`${annotation.number}. ${annotation.label}`, annotation.note].filter(Boolean).join(" · "),
    clipboardText: annotation.text };
}

type DraftView = { notes: Annotation[]; editing?: string };
class AnnotationDraft {
  private listeners = new Set<() => void>();
  private view: DraftView = { notes: [] };
  private owned = new Map<string, { id: string; detached: boolean }>();
  private changing = false;
  private revision = -1;
  readonly dispose: () => void;
  constructor(readonly session: string, readonly input: AnnotationInput, private conversation: Conversation,
    private open: (note: Annotation) => void) {
    this.dispose = input.state.subscribe(() => this.refresh());
    this.refresh();
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  snapshot = () => this.view;
  private references() { return this.input.draftSnapshot.references.filter(ref => ref.source === source); }
  private refresh() {
    if (this.changing) return;
    const state = this.input.state.getSnapshot();
    if (state.draftRev !== this.revision) {
      this.revision = state.draftRev;
      const notes = this.references().map(ref => decode(ref.ref)).filter(ref => ref.session === this.session).map(ref => ref.annotation);
      this.view = { notes, editing: notes.some(note => note.id === this.view.editing) ? this.view.editing : undefined };
    }
    // Keep detached browser objects alive for native undo; never release a user's attachment.
    // Accepted sends retire their own objects in DSH; expired IDs must never be restored.
    if (state.phase === "plain") {
      this.changing = true;
      for (const [target, attachment] of this.owned) {
        if (!this.conversation.resolveDraftAttachments([attachment.id]).length) { this.owned.delete(target); continue; }
        const used = this.view.notes.some(note => note.target === target && note.attachment === attachment.id);
        if (!used && state.attachmentIds.includes(attachment.id)) {
          if (this.input.removeAttachment(attachment.id)) attachment.detached = true;
        } else if (used && attachment.detached && !state.attachmentIds.includes(attachment.id)) {
          if (this.input.addAttachments([attachment.id])) attachment.detached = false;
        }
      }
      this.changing = false;
    }
    for (const listener of this.listeners) listener();
  }
  edit = (id?: string) => {
    const note = this.view.notes.find(item => item.id === id);
    this.view = { ...this.view, editing: note?.id };
    for (const listener of this.listeners) listener();
  };
  reveal(id: string) {
    this.edit(id);
    const note = this.view.notes.find(item => item.id === id);
    if (note) this.open(note);
  }
  save = (value: Annotation, file?: File) => {
    let note = annotationSchema.parse(value);
    if (this.input.state.getSnapshot().phase !== "plain") throw new Error("The DSH draft is busy. Try again when it is editable.");
    const existing = this.references().find(ref => decode(ref.ref).annotation.id === note.id);
    const group = this.view.notes.find(item => item.target === note.target && item.attachment);
    let created: string | undefined;
    if (note.kind === "image") {
      note = { ...note, attachment: group?.attachment ?? note.attachment };
      if (note.attachment && (!this.conversation.resolveDraftAttachments([note.attachment]).length
        || !this.input.state.getSnapshot().attachmentIds.includes(note.attachment))) {
        if (!file) throw new Error("The image attachment is missing. Restore the original image or remove its annotations before sending.");
        note = { ...note, attachment: undefined };
      }
      const detached = this.owned.get(note.target);
      if (!note.attachment && detached?.detached && this.conversation.resolveDraftAttachments([detached.id]).length) {
        // The same verified image can be attached again after deleting its last pin.
        note = { ...note, attachment: detached.id };
      }
      if (!note.attachment) {
        if (!file) throw new Error("Attach the original image before adding its annotation.");
        const drafts = this.conversation.createDrafts(this.session, [file]);
        if (drafts.length !== 1) {
          for (const draft of drafts) this.conversation.releaseDraftAttachment(draft.id);
          throw new Error("DSH could not prepare the image attachment.");
        }
        created = drafts[0].id;
        note = { ...note, attachment: created };
      }
    }
    this.changing = true;
    try {
      if (created && !this.input.addAttachments([created])) throw new Error("DSH could not add the image attachment.");
      const ref = reference(this.session, note);
      const saved = existing ? this.input.insertReference(ref, annotationSpan(this.input, existing)) : this.input.addReferences([ref]);
      if (!saved) throw new Error("DSH could not update the annotation. Try again when the draft is editable.");
      if (created) {
        this.owned.set(note.target, { id: created, detached: false });
        // A replacement image restores all notes of this exact target, never a same-named file.
        for (const sibling of this.references()) {
          const value = decode(sibling.ref).annotation;
          if (value.target !== note.target || value.id === note.id || value.attachment === created) continue;
          if (!this.input.insertReference(reference(this.session, { ...value, attachment: created }), annotationSpan(this.input, sibling))) {
            throw new Error("DSH could not restore every annotation's image. Check the draft before sending.");
          }
        }
      }
    } catch (error) {
      if (created && !this.references().some(ref => decode(ref.ref).annotation.attachment === created)) {
        this.input.removeAttachment(created);
        this.conversation.releaseDraftAttachment(created);
      }
      throw error;
    } finally { this.changing = false; this.refresh(); }
    this.edit();
  };
  remove = (id: string) => {
    const ref = this.references().find(item => decode(item.ref).annotation.id === id);
    if (!ref) return;
    if (!this.input.actions.insertText("", annotationSpan(this.input, ref))) throw new Error("DSH could not remove the annotation while the draft is busy.");
    this.refresh();
  };
  validate(note: Annotation) {
    if (note.kind === "image" && (!note.attachment
      || !this.input.state.getSnapshot().attachmentIds.includes(note.attachment)
      || !this.conversation.resolveDraftAttachments([note.attachment]).length)) {
      throw new Error("The image attachment is missing. Restore the original image or remove its annotations before sending.");
    }
  }
  release() {
    this.dispose();
    for (const attachment of this.owned.values()) {
      if (attachment.detached) this.conversation.releaseDraftAttachment(attachment.id);
    }
  }
}

let resolveDraft: ((session: string) => AnnotationDraft) | undefined;
export function useAnnotations(sessionId: string) {
  if (!resolveDraft) throw new Error("Science annotations are not registered.");
  const draft = resolveDraft(sessionId);
  const view = useSyncExternalStore(draft.subscribe, draft.snapshot);
  return { ...view, save: draft.save, remove: draft.remove, edit: draft.edit };
}

export function registerAnnotations(ctx: ClientContext & { conversation: ImageQuoteConversation }) {
  const conversation = ctx.conversation as Conversation;
  const sessions = ctx.get!<{ scope(id: string): unknown }>("sessions")!;
  const triggers = ctx.get!<{ registerSource(source: TriggerSource): () => void }>("inputTriggers")!;
  const drafts = new Map<string, AnnotationDraft>();
  const get = (session: string) => {
    const scope = sessions.scope(session);
    if (!scope) throw new Error("Open the annotation's session before editing it.");
    const input = conversation.input.for(scope);
    let draft = drafts.get(session);
    if (draft?.input !== input) {
      draft?.release();
      draft = new AnnotationDraft(session, input, conversation, note => {
        const location = z.object({ address: z.string() }).safeParse(note.location);
        const version = /^image:([0-9a-f-]{36})$/iu.exec(note.target)?.[1];
        if (version) ctx.sidebarRight.openTabIn(session, "science-artifact-preview", { params: { version } });
        else if (location.success) ctx.sidebarRight.openResourceIn(session, location.data.address);
      });
      drafts.set(session, draft);
    }
    return draft;
  };
  ctx.effect(() => {
    resolveDraft = get;
    const unregister = triggers.registerSource({ trigger: "@", name: source,
      candidates: () => Promise.resolve([]), onPick: () => undefined,
      openReference: ({ sessionId }, { ref }) => {
        const value = decode(ref);
        if (value.session !== sessionId) throw new Error("This annotation belongs to another session.");
        get(sessionId).reveal(value.annotation.id);
        return true;
      },
      codec: {
        clipboardText: ref => decode(ref).annotation.text,
        serialize: (ref, signal) => {
          signal.throwIfAborted();
          const value = decode(ref);
          get(value.session).validate(value.annotation);
          return Promise.resolve("\n\n" + formatQuoteText(value.annotation.text) + "\n\n");
        },
      },
    });
    return () => { unregister(); for (const draft of drafts.values()) draft.release(); if (resolveDraft === get) resolveDraft = undefined; };
  }, "science: native draft annotations");
}
