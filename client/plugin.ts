import { registerTypst, type TypstClientContext } from "./index";

import { registerPdb } from "./pdb";
import { registerImageQuote } from "./image";
import { registerScientificFiles } from "./scientific-files";
import { registerImport } from "./Import";
import { registerResearch } from "./research";
import { registerWordQuote } from "./word-quote";

import type { ImageQuoteConversation } from "./image-quote";

export const name = "science";
export const inject = ["slots", "sidebarRight", "uiConversation", "conversation"];

export function apply(ctx: TypstClientContext & { conversation: ImageQuoteConversation }): void {
  registerImport(ctx);
  registerPdb(ctx);
  registerScientificFiles(ctx);
  registerImageQuote(ctx, registerResearch(ctx));
  registerWordQuote(ctx);

  registerTypst(ctx, (sessionId, params) =>
    new URL("api/dsh-science/typst?" + new URLSearchParams({ sessionId, ...params }), document.baseURI).href);
}
