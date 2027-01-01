// @vitest-environment happy-dom
import { expect, it, onTestFinished } from "vitest";
import { createLocale, locale } from "./render";
import { dictionaries, displayError, errorText, LocalizedError } from "../client/locale";

it("registers the Science client under science in every DSH language", async () => {
  const { apply, inject } = await import("../client/index");
  expect(inject).toContain("locale");
  const host = await createLocale();
  apply({
    locale: host,
    effect(install: () => void | (() => void)) {
      const dispose = install();
      if (dispose) onTestFinished(dispose);
    },
    get: (name: string) => name === "inputTriggers" ? { registerSource: () => () => {} } : undefined,
    inject() {},
    slots: { inject() {} },
    uiConversation: { userText: { register() {} } },
  } as unknown as Parameters<typeof apply>[0]);
  const labels = {
    zh: "运行单元格", en: "Run cell", ja: "セルを実行", es: "Ejecutar celda",
    fr: "Exécuter la cellule", de: "Zelle ausführen", ru: "Выполнить ячейку", pt: "Executar célula",
  } satisfies Record<keyof typeof dictionaries, string>;
  const t = host.bind("science");
  for (const [language, label] of Object.entries(labels)) {
    host.setLocale(language);
    expect(t("notebook.run"), language).toBe(label);
  }
});

it("covers every DSH language and keeps each message's placeholders", () => {
  const languages = locale.getSnapshot().locales.map(row => row.id).sort();
  expect(Object.keys(dictionaries).sort()).toEqual(languages);
  const placeholders = (value: string) => value.match(/\{\w+\}/gu)?.sort() ?? [];
  const t = locale.bind("science");
  for (const [language, messages] of Object.entries(dictionaries)) {
    locale.setLocale(language);
    expect(Object.keys(messages).sort()).toEqual(Object.keys(dictionaries.en).sort());
    for (const key of Object.keys(messages) as (keyof typeof messages)[]) {
      expect(messages[key].trim(), language + "." + key).not.toBe("");
      expect(messages[key], language + "." + key).toBe(messages[key].trim());
      expect(placeholders(messages[key]), language + "." + key).toEqual(placeholders(dictionaries.en[key]));
      expect(t(key)).toBe(messages[key]);
    }
  }
});

it("uses the live host preference, common labels and fallback without translating user text", () => {
  const t = locale.bind("science");
  const source = "Notebook {name} · RNA-seq.pdf";
  const failure = "The DSH draft is busy. Try again when it is editable.";
  const prompt = displayError(new LocalizedError("draft.busy"));
  const unregister = locale.addLanguage({ id: "en-GB", label: "English (UK)", fallback: "en" });
  try {
    locale.setLocale("zh");
    expect(t("artifacts.title")).toBe("产物");
    expect(t("copy")).toBe("复制");
    expect(t("import.mergeSourceProjects", { name: source })).toContain(source);
    expect(errorText(t, "Notebook")).toBe("Notebook");
    expect(errorText(t, displayError(new Error(failure)))).toBe(failure);
    expect(errorText(t, prompt)).toBe("DSH 草稿正忙，请在可以编辑后重试。");
    expect(errorText(t, source)).toBe(source);
    locale.setLocale("en-GB");
    expect(t("artifacts.title")).toBe("Artifacts");
    expect(t("copy")).toBe("Copy");
    expect(errorText(t, prompt)).toBe(failure);
  } finally { unregister(); }
});

it("leaves the native plain-text fallback available for both Typst suffixes", async () => {
  const { DocumentPreviewRegistry, binaryDocumentPath } = await import("@deepseek-ai/dsh-client-ui-sidebar-documentpreview/src/client/document/registry.ts");
  const { registerScientificFiles } = await import("../client/scientific-files");
  const registry = new DocumentPreviewRegistry();
  const release = locale.register("sidebarCodePreview", {zh: {title: "代码"}, en: {title: "Code"}});
  try {
    registerScientificFiles({
      locale, documentPreviews: registry,
      effect: (install: () => void) => install(),
      slots: { inject() {} },
    } as unknown as Parameters<typeof registerScientificFiles>[0]);
    for (const path of ["paper.typ", "paper.typst"]) {
      const candidates = registry.candidates(path);
      expect(binaryDocumentPath(registry.getSnapshot(), path)).toBe(false);
      locale.setLocale("zh");
      expect(candidates.map(item => item.title())).toEqual(["Typst", "代码"]);
      locale.setLocale("en");
      expect(candidates.map(item => item.title())).toEqual(["Typst", "Code"]);
      expect(candidates[1]).toMatchObject({ sourceLines: true, wrap: true, loading: "text-pages" });
    }
  } finally { release(); }
});
