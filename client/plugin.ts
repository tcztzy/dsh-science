import { registerTypst, type TypstClientContext } from "./index";

export const name = "science";
export const inject = ["slots", "sidebarRight", "uiConversation"];

export function apply(ctx: TypstClientContext): void {
  registerTypst(ctx, (sessionId, params) =>
    new URL("api/dsh-science/typst?" + new URLSearchParams({ sessionId, ...params }), document.baseURI).href);
}
