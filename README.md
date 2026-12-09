# @tcztzy/dsh-science

A DeepSeek Harness plugin for writing with Typst. Open a `.typ` file in DSH to
see its PDF; save to refresh while staying on the same page and scroll position.
Use the native viewer menu to switch to Code or Plain text. In PDF Preview,
select text and choose **Quote text** to attach a source-linked quote and an
optional comment to your DSH conversation.

## Install

Install [Tinymist](https://myriad-dreamin.github.io/tinymist/) where the DSH host
can find it. Typst CLI is a rendering fallback; source-linked quotes use Tinymist.

```sh
dsh plugin --profile desktop add @tcztzy/dsh-science
```

Use `--profile web` for the Web profile. Restart the host after installation.
GeePilot declares and loads this plugin itself; its users do not install it again.

## Use as a DSH dependency

Declare `@tcztzy/dsh-science` in your bundle’s npm dependencies, then add its
`science` row to your Cordis patch:

```yaml
- insert:
    - id: science
      name: '@tcztzy/dsh-science'
```

The Node entry exposes the DSH host plugin. The client module is bundled for
the DSH module loader; `@tcztzy/dsh-science/runtime` and
`@tcztzy/dsh-science/contracts` are programmatic entry points.

## Development

Run `npm ci`, `npm test`, and `npm pack` in this repository. For local DSH
testing, install the built checkout with
`dsh plugin --profile web add "link:$PWD"`.

## Releasing

Set the same stable version in `package.json` and `package-lock.json`, then commit it and push the matching `vMAJOR.MINOR.PATCH` tag. The [publish workflow](.github/workflows/publish.yml) checks the tag, installs and builds the package, runs tests, and publishes to npm using Trusted Publishing. Run it manually from the Actions tab to check the package without publishing.
