# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.51.0"]
# ///
"""Check native DSH style parity in fresh, isolated Chromium contexts."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PROPS = (
    "font-family", "font-size", "font-weight", "line-height", "color",
    "background-color", "border-top-color", "border-top-width", "border-top-left-radius",
    "padding-block-start", "padding-block-end", "padding-inline-start", "padding-inline-end",
    "outline-color", "outline-style", "outline-width", "outline-offset", "box-shadow",
)
VIEWPORTS = [(390, 844), (768, 900), (1440, 1000)]
ORIGIN = "@deepseek-ai/dsh-client-ui-primitives"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def provenance(config):
    files = [Path(p).resolve() for p in config["sources"]]
    require(bool(files) and all(p.is_relative_to(Path.cwd()) and p.suffix in {".ts", ".tsx"} for p in files),
            "Choose repository-local TypeScript sources.")
    text = "\n".join(p.read_text() for p in files)
    named = set()
    for names in re.findall(r'import\s*\{([^{}]+)\}\s*from\s*["\']' + re.escape(ORIGIN) + r'["\']', text):
        for spec in names.split(","):
            terms = spec.split()
            if terms and terms[0] != "type":
                named.add((terms[0], terms[-1]))
    for primitive in set(config["primitives"].values()):
        require(any(original == primitive and re.search(r"<" + re.escape(alias) + r"(?=[\s/>])", text)
                    for original, alias in named), f"Missing JSX use of native {primitive}")
    require(not re.search(r'from\s*["\'][^"\']+\.css(?:\?[^"\']+)?["\']|\bstyle\s*=\s*\{|<style\b', text),
            "New audited surface imports CSS or uses inline style. Audit the actual new component file.")


def visible(page, selector):
    item = page.locator(selector)
    item.wait_for(state="visible", timeout=4000)
    require(item.count() == 1, f"Expected unique visible selector: {selector}")
    return item


def focused(page, selector):
    require(visible(page, selector).evaluate("e => e === document.activeElement"),
            f"Expected focus on {selector}")


def snapshot(page, selector):
    return visible(page, selector).evaluate("""(e, props) => {
        const s = getComputedStyle(e);
        return { height: Math.round(e.getBoundingClientRect().height * 10) / 10,
                 ...Object.fromEntries(props.map(p => [p, s.getPropertyValue(p)])) };
    }""", PROPS)


def surface(browser, config, side, theme, width, height, out):
    case = config[side]
    require(bool(case["open"]) and bool(case["focusOrder"]), f"{side}: declare opener and focus cycle")
    require(set(case["controls"]) == set(config["primitives"]), f"{side}: incomplete control map")
    with browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme) as context:
        page = context.new_page()
        page.goto(config["url"], wait_until="domcontentloaded")
        for selector in config["theme"][theme]["steps"] + case["open"]:
            visible(page, selector).click()
        require(page.locator(config["theme"][theme]["selector"]).count() == 1,
                f"DSH did not enter {theme} theme")
        dialog = visible(page, case["dialog"])
        page.evaluate("document.fonts.ready")
        require(dialog.evaluate("""e => {
            const r = e.getBoundingClientRect();
            return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 &&
                   e.scrollWidth <= e.clientWidth + 1 &&
                   document.documentElement.scrollWidth <= innerWidth + 1;
        }"""), f"{side}: dialog overflows {width}×{height}")
        page.screenshot(path=out / f"{theme}-{width}-{side}.png", animations="disabled")
        order = case["focusOrder"]
        focused(page, order[0])
        normal = {key: snapshot(page, selector) for key, selector in case["controls"].items()}
        styles = {}
        for selector in order[1:] + order[:1]:
            page.keyboard.press("Tab")
            focused(page, selector)
            for key, control in case["controls"].items():
                if visible(page, control).evaluate("e => e === document.activeElement"):
                    styles[key] = snapshot(page, control)
        page.keyboard.press("Shift+Tab")
        focused(page, order[-1])
        page.keyboard.press("Escape")
        dialog.wait_for(state="hidden", timeout=4000)
        focused(page, case["open"][-1])
        require(set(styles) == set(case["controls"]), f"{side}: not all compared controls were reached by Tab")
        return {"default": normal, "keyboard": styles}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("contract", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--chromium", help="Installed Chromium executable; default is Playwright Chromium")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    report = {"checks": []}

    def check(name, run, *args):
        try:
            result = run(*args)
            report["checks"].append({"name": name, "status": "pass"})
            return result
        except Exception as exc:  # noqa: BLE001 - Record every failed check in the final report.
            message = re.sub(r"https?://[^\s]+", "[local URL]", str(exc))
            report["checks"].append({"name": name, "status": "fail", "error": message[:3000]})

    def run_matrix():
        config = json.loads(args.contract.read_text())
        url = urlsplit(config["url"])
        require(url.scheme in {"http", "https"} and url.hostname in {"127.0.0.1", "localhost", "::1"},
                "Use an isolated local DSH development server.")
        require({"primary", "secondary"} <= config["primitives"].keys(), "Need primary and secondary controls.")
        check("native component use; no copied CSS", provenance, config)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chromium)
            for theme in ("light", "dark"):
                for width, height in VIEWPORTS:
                    results = {}
                    for side in ("native", "plugin"):
                        results[side] = check(f"{theme}-{width}-{side}: layout, keyboard, screenshots",
                                              surface, browser, config, side, theme, width, height, args.output)

                    def compare(results):
                        require(all(results.values()), "One or both surfaces failed; comparison cannot pass.")
                        diffs = {f"{mode}.{control}.{prop}": [value, results["plugin"][mode][control][prop]]
                                 for mode, controls in results["native"].items()
                                 for control, props in controls.items() for prop, value in props.items()
                                 if value != results["plugin"][mode][control][prop]}
                        require(not diffs, json.dumps(diffs, ensure_ascii=False))
                    check(f"{theme}-{width}: computed styles match", compare, results)

    check("browser matrix executed", run_matrix)
    report["passed"] = len(report["checks"]) == 20 and all(row["status"] == "pass" for row in report["checks"])
    (args.output / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(f'{sum(c["status"] == "pass" for c in report["checks"])}/20 checks passed; {args.output / "report.json"}')
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
