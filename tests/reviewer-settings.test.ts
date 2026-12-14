import { expect,it } from "vitest";
import { defaultReviewer,reviewerBackends,reviewerSettings } from "../src/reviewer-settings";

it("shows an unregistered adapter and a present but incompatible adapter separately", () => {
  const providers = { spawn:{ prepareContinuable() {},capabilities:{agentOptions:true} }, codex:{ start() {} }, acp:{} };
  const entries = reviewerBackends({
    getProvider: id => providers[id as keyof typeof providers],
    list: () => Object.keys(providers), startActivation() {},
  });
  expect(entries.map(({id,status,modelOverride}) => [id,status,modelOverride])).toEqual([
    ["spawn","ready",true],["codex","ready",false],["claude-code","disabled",undefined],["acp","incompatible",undefined],
  ]);
  expect(entries.find(row => row.id === "claude-code")?.detail).toContain("not registered");
  expect(entries.find(row => row.id === "acp")?.detail).toContain("no compatible start");
  expect(reviewerBackends().every(row => row.status === "disabled")).toBe(true);
});

it("defaults to no automatic reviews and represents every turn as one", () => {
  expect(defaultReviewer.every).toBe(0);
  expect(reviewerSettings.parse({backend:"spawn",every:1,model:{provider:"example",model:"actual"}}).every).toBe(1);
  expect(reviewerSettings.safeParse({backend:"codex",every:-1}).success).toBe(false);
});
