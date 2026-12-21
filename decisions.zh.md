# DSH Science 设计决策

[English](decisions.md) · 2026-12-19 UTC · 373 条决策 · 27 章

本登记表覆盖产品、宿主契约、弃用方案、运行、打包、发布和验收依据。每个编号指向一项决定或明确限制。以后修改时应保留原编号，写明替代方案并保留此前证据。

快照取自原始 `main` 工作区，基准为 `d4ca5bdcc8ee581a23c71fc832909193616823b4`，包含 24 个已修改文件和 12 个未跟踪输入。覆盖 84 个跟踪路径及这 12 个新增路径，两份新登记表不计入。本地 `origin/main` 指向同一提交。`origin/reviewer-version` 停在祖先 `9a86b94`，没有独有提交。已覆盖本地引用与引用日志可达的全部 13 个提交。已核对公开仓库的两个分支端点和这 13 个提交，未更新本地引用。

提交历史涉及 85 个路径，其中一项是已撤下的测试。另外核查了四份本地 Git 树快照。`6b00cf300cfb` 与基准提交的树一致。其余三份保留了 [U53](#record-u53) 至 [U56](#record-u56) 所述方案。只有拟议的转换工具及其测试在工作区和提交历史之外增加路径，合计 99 个不同路径。不推定快照先后次序或发布状态。文件清单收录 96 项现行输入。

现行行为按所引工作区文件、调用方和测试解读。意图优先依据直接决定或用户要求。实际操作以注明日期与构建的观察为限。三者冲突时分别保留。代码更新可以取代清单中的旧描述，却无法单独证明新界面已在设备上跑通。

范围限于仓库、可达历史和本任务相关记录有据可查的决定。排除生成产物、已安装依赖内部实现、应用私有数据、凭据、外部服务内部实现和无记录讨论。锁文件与第三方声明用于说明项目如何采用组件，上游作者的内部设计不属于本项目。

## 阅读方法

首个标记说明实现或证据状态，第二个标记说明理由依据。引用代码和测试表示存在相应契约，不能据此推断本次重跑了测试或应用。

| 状态 | 含义 | 条数 |
| --- | --- | ---: |
| `NOW` | 审计工作区内已有，含尚未提交的实现。 | 226 |
| `HOST` | 由 DSH 原生提供或委托宿主完成，须按宿主版本核实。 | 10 |
| `OLD` | 已被取代、移除或否决。沿后续决定链接查看替代做法或遗留缺口。 | 41 |
| `RULE` | 要求、约束或验收条件。 | 31 |
| `REF` | 仅为外部参考端或前身项目的证据。 | 3 |
| `RUN` | 有记录的历史实跑，仅适用于所列输入和构建。 | 11 |
| `GAP` | 尚缺失、未实现完整或与目标有冲突。 | 19 |
| `OPEN` | 尚待实测或补齐对照。 | 29 |
| `BLOCK` | 验收所需的某项前提不可用。 | 3 |

`D` 表示有文档依据或直接指示。`I` 表示理由根据所引行为推得，不能当作作者原意。`?` 表示未记录理由。证据链接指向工作区文件。各项决定之后附提交索引、带日期的任务记录及文件清单。

<a id="coverage"></a>

## 覆盖矩阵

| 章节 | 决策编号 | 条数 |
| --- | --- | ---: |
| [1. 范围、归属与证据](#sec-scp) | `SCP-01` – `SCP-07` | 7 |
| [2. 宿主契约与插件生命周期](#sec-hst) | `HST-01` – `HST-13` | 13 |
| [3. Science Mode 与工具指令](#sec-mod) | `MOD-01` – `MOD-09` | 9 |
| [4. 分发、构建与许可证](#sec-pkg) | `PKG-01` – `PKG-10` | 10 |
| [5. 科学文件预览](#sec-fil) | `FIL-01` – `FIL-09` | 9 |
| [6. Typst 编译、进程与 HTTP](#sec-typ) | `TYP-01` – `TYP-19` | 19 |
| [7. Typst 阅读、源码定位与高亮](#sec-map) | `MAP-01` – `MAP-22` | 22 |
| [8. Word 与通用批注](#sec-doc) | `DOC-01` – `DOC-14` | 14 |
| [9. 图像内嵌来源链接](#sec-fig) | `FIG-01` – `FIG-05` | 5 |
| [10. 点批注与附件](#sec-pin) | `PIN-01` – `PIN-09` | 9 |
| [11. 引用身份与消息呈现](#sec-ref) | `REF-01` – `REF-11` | 11 |
| [12. 桌面引导与可续传迁移](#sec-mig) | `MIG-01` – `MIG-18` | 18 |
| [13. 私有归档与便携导入](#sec-arc) | `ARC-01` – `ARC-13` | 13 |
| [14. 执行环境与包证据](#sec-env) | `ENV-01` – `ENV-11` | 11 |
| [15. 内核归属、限制与记录](#sec-ker) | `KER-01` – `KER-12` | 12 |
| [16. Notebook 调度、信任与导航](#sec-nbk) | `NBK-01` – `NBK-11` | 11 |
| [17. 成果存储、血缘与保留](#sec-art) | `ART-01` – `ART-23` | 23 |
| [18. 项目成果库与预览交互](#sec-lib) | `LIB-01` – `LIB-17` | 17 |
| [19. 原件下载、导出与重放](#sec-exp) | `EXP-01` – `EXP-15` | 15 |
| [20. 同一版本的五个溯源页](#sec-prv) | `PRV-01` – `PRV-18` | 18 |
| [21. 产品中的独立 Reviewer](#sec-rev) | `REV-01` – `REV-24` | 24 |
| [22. 完整性核对与显式数值检查](#sec-chk) | `CHK-01` – `CHK-11` | 11 |
| [23. 公开检索、连接器与远程执行](#sec-net) | `NET-01` – `NET-08` | 8 |
| [24. 工程约束与变更评审](#sec-gov) | `GOV-01` – `GOV-07` | 7 |
| [25. 测试设计、夹具与样式核查](#sec-tst) | `TST-01` – `TST-16` | 16 |
| [26. 持续集成与发布条件](#sec-rel) | `REL-01` – `REL-09` | 9 |
| [27. 逐操作验收与录屏](#sec-dem) | `DEM-01` – `DEM-32` | 32 |

[Git 历史](#history) · [带日期的任务证据](#task-records) · [文件清单](#files)

<a id="sec-scp"></a>

## 1. 范围、归属与证据

[目录](#coverage) · [English](decisions.md#sec-scp)

<a id="scp-01"></a>

### SCP-01 · 在 DSH 内扩展

`NOW` `D` 把科研能力做成可独立安装的 DeepSeek Harness 插件。起初只抽出 Typst，后来同一包承担文档工具、会话内核和版本化研究记录。

**记录依据**　使用方可以声明依赖，用户可沿用已有 DSH 工作流。

**证据**　[`README.md:1-15`](README.md#L1-L15) · [`docs/science-baseline.md:3-14`](docs/science-baseline.md#L3-L14) · [`2373b3c`](#git-2373b3c) · [`27beddc`](#git-27beddc) · [`U01`](#record-u01) · [`U04`](#record-u04)

<a id="scp-02"></a>

### SCP-02 · 沿用宿主工作界面

`HOST` `D` 会话、工作区、对话、输入框、工具权限、终端、核心查看器和侧栏归 DSH。Science 接入文档正文、引用、Notebook、Artifacts 和研究服务。已有能力能完成操作时沿用原行为。

**记录依据**　用户要求以最少改动完成相同操作。

**证据**　[`docs/science-baseline.md:3-14`](docs/science-baseline.md#L3-L14) · [`cordis.patch.yml:30-62`](cordis.patch.yml#L30-L62) · [`client/plugin.ts:12-24`](client/plugin.ts#L12-L24) · [`U04`](#record-u04)

<a id="scp-03"></a>

### SCP-03 · 确定行为基准

`RULE` `D` 通过 `cscience` 对照 macOS ARM64 上的独立 Claude Science，记录实际构建。Claude 内置版本不在对照范围。控件外观和交互以 DSH 原生界面为准。

**记录依据**　参考端决定要能完成哪些操作，宿主决定控件的样式和手感。

**证据**　[`docs/parity.md:3-15`](docs/parity.md#L3-L15) · [`U04`](#record-u04)

<a id="scp-04"></a>

### SCP-04 · 分开记录交付和对标

`RULE` `D` 两端逐步操作并观察结果后才计入对标。迁移、分发和 DSH 专用适配单列。明确区分接口、测试、截图和实际会话证据。

**记录依据**　菜单存在时操作仍可能失败。仅归档成果不能证明可复现。

**证据**　[`docs/parity.md:5-15`](docs/parity.md#L5-L15) · [`docs/science-baseline.md:7-14`](docs/science-baseline.md#L7-L14)

<a id="scp-05"></a>

### SCP-05 · 限定证据范围

`RULE` `I` 实现事实优先依据真实调用和数据格式。用户要求、历史观察、尚未验证的目标分别记录。登记表不收录私人对话、凭据、本地工作区内容或验收截图原件。

**推断理由**　让读者能定位证据，又不传播受保护的输入，也不把旧验收误当本次实跑。

**证据**　[`AGENTS.md:3-10`](AGENTS.md#L3-L10) · [`docs/parity.md:9-13`](docs/parity.md#L9-L13) · [`docs/science-baseline.md:22-25`](docs/science-baseline.md#L22-L25)

<a id="scp-06"></a>

### SCP-06 · 移除最初使用方的命名

`OLD` `D` 移植 Typst 时保留上游署名。GeePilot 是最初设想的使用方，曾出现在选择器、标识和预览内部命名中。后续改名将这些集成名称归入 DSH Science。

**记录依据**　用户要求独立分发。产品改名后仍保留移植代码的署名。

**后续决定**　[`HST-10`](#hst-10) · [`MAP-12`](#map-12) · [`PKG-08`](#pkg-08)

**证据**　[`2373b3c`](#git-2373b3c) · [`6cd871e`](#git-6cd871e) · [`745303b`](#git-745303b) · [`NOTICE:1-4`](NOTICE#L1-L4) · [`U01`](#record-u01)

<a id="scp-07"></a>

### SCP-07 · 研究判断由人负责

`RULE` `D` 展示所选证据、读者针对该版的问题、可复现的差异或独立质疑。是否排除某项观测、是否接受结论等关键决定留给负责的研究者。这是产品边界，软件没有强制人工签署步骤。

**记录依据**　数字可以与历史日志一致，实际分析却使用了另一个值。独立意见能揭示这种不确定性，无法代替研究判断。

**证据**　[`U48`](#record-u48) · [`cordis.patch.yml:15-29`](cordis.patch.yml#L15-L29) · [`src/claim-review.ts:102-120`](src/claim-review.ts#L102-L120) · [`docs/science-baseline.md:7-14`](docs/science-baseline.md#L7-L14) · [`PRV-02`](#prv-02) · [`CHK-05`](#chk-05) · [`REV-01`](#rev-01)

<a id="sec-hst"></a>

## 2. 宿主契约与插件生命周期

[目录](#coverage) · [English](decisions.md#sec-hst)

<a id="hst-01"></a>

### HST-01 · 按宿主配置安装

`NOW` `I` 在 Desktop 或 Web 对应的配置中安装作用域包并重启该宿主。链接本地仓库前要构建。打包方须带上 Cordis 的两项，`science` 加载插件，`preset-science` 注册模式。

**推断理由**　服务加载和智能体预设可选是两项独立注册。

**证据**　[`README.md:141-160`](README.md#L141-L160) · [`README.md:172-174`](README.md#L172-L174) · [`cordis.patch.yml:1-10`](cordis.patch.yml#L1-L10) · [`package.json:77-89`](package.json#L77-L89) · [`6cd871e`](#git-6cd871e)

<a id="hst-02"></a>

### HST-02 · 按可用服务接入能力

`NOW` `I` 基础依赖是连接、会话、系统提示与工具。内核和研究工具共同依赖沙箱、策略、子进程和附件。手动 Notebook 还要有智能体服务。网络、工作区注册表及持久导入另行注入。

**推断理由**　这样可在缺少可选服务时避免退回绕过沙箱或身份校验的执行路径。

**证据**　[`src/plugin.ts:18-20`](src/plugin.ts#L18-L20) · [`src/plugin.ts:30-46`](src/plugin.ts#L30-L46) · [`src/plugin.ts:69-85`](src/plugin.ts#L69-L85) · [`src/plugin.ts:94-104`](src/plugin.ts#L94-L104) · [`src/plugin.ts:203-217`](src/plugin.ts#L203-L217)

<a id="hst-03"></a>

### HST-03 · 使用宿主扩展点

`NOW` `I` 网页客户端请求插槽、侧栏、对话渲染和会话状态。将成果打开逻辑接给图像引用，注册导入、PDB、科研文件、Word 和 Typst。文档扩展等待预览服务就绪。

**推断理由**　注册后的正文可放进原生标签页，并复用宿主导航与草稿操作。

**证据**　[`client/plugin.ts:1-24`](client/plugin.ts#L1-L24) · [`client/index.tsx:8-50`](client/index.tsx#L8-L50) · [`client/index.tsx:103-125`](client/index.tsx#L103-L125) · [`package.json:81-88`](package.json#L81-L88)

<a id="hst-04"></a>

### HST-04 · 淘汰从站点根拼接的 Typst 地址

`OLD` `I` 早期客户端使用绝对的 `/api/…` 路径。部署到带前缀的地址时撤下这一做法。

**推断理由**　从站点根拼接会丢掉 DSH 部署前缀。

**后续决定**　[`HST-11`](#hst-11)

**证据**　[`6cd871e`](#git-6cd871e) · [`0c7675e`](#git-0c7675e) · [`client/plugin.ts:22-23`](client/plugin.ts#L22-L23)

<a id="hst-05"></a>

### HST-05 · 由宿主解析目标会话

`NOW` `I` 研究、项目和 Reviewer 路由校验长度受限的会话键，并查找活动或持久会话。研究接口可只读打开事件。Typst 另要求会话具有绝对工作区路径。缺失和非法输入由各路由分别报错。

**推断理由**　浏览器不能仅靠提交文件路径确定归属。存在性检查本身不构成额外的授权系统。

**证据**　[`src/plugin.ts:94-105`](src/plugin.ts#L94-L105) · [`src/plugin.ts:123-158`](src/plugin.ts#L123-L158) · [`src/plugin.ts:169-180`](src/plugin.ts#L169-L180) · [`src/plugin.ts:235-242`](src/plugin.ts#L235-L242)

<a id="hst-06"></a>

### HST-06 · 按路由限制请求体

`NOW` `I` 读取缓冲请求流时按字节计数，超限就取消读取，并释放读取器。研究记录变更与评阅设置限 4 KiB，原生导入限 8 KiB，Typst 单设引用上限。研究记录变更要求精确匹配 JSON 内容类型。

**推断理由**　避免把大输入或无效操作当成合法记录变更。

**证据**　[`src/plugin.ts:48-67`](src/plugin.ts#L48-L67) · [`src/plugin.ts:132-155`](src/plugin.ts#L132-L155) · [`src/plugin.ts:184-200`](src/plugin.ts#L184-L200) · [`src/plugin.ts:206-215`](src/plugin.ts#L206-L215) · [`src/http.ts`](src/http.ts)

<a id="hst-07"></a>

### HST-07 · 资源随插件释放

`NOW` `I` 工具、提示段、路由、样式和监听器都登记清理动作。卸载时关闭内核及评阅运行器，取消 Typst 工作并关闭预览运行时。

**推断理由**　重载插件时应释放注册的资源。提示生命周期测试覆盖这条边界的一部分。

**证据**　[`src/plugin.ts:69-92`](src/plugin.ts#L69-L92) · [`src/plugin.ts:160-168`](src/plugin.ts#L160-L168) · [`src/plugin.ts:218-226`](src/plugin.ts#L218-L226) · [`client/index.tsx:72-88`](client/index.tsx#L72-L88) · [`tests/figure-annotation.test.ts:215-257`](tests/figure-annotation.test.ts#L215-L257)

<a id="hst-08"></a>

### HST-08 · 明确公开接口

`NOW` `I` Node 主入口导出插件。`/runtime` 导出 Typst 运行时、错误、进程类型、HTTP 适配和成果引用助手。`/contracts` 导出校验模式与类型。客户端和清单各有路径。

**推断理由**　使用方可按公开入口集成，无需依赖内部模块。

**证据**　[`package.json:11-26`](package.json#L11-L26) · [`src/index.ts:1-5`](src/index.ts#L1-L5) · [`src/contracts.ts:25-59`](src/contracts.ts#L25-L59)

<a id="hst-09"></a>

### HST-09 · 撤下嵌套加载方式

`OLD` `D` 最初由 npm 依赖向 GeePilot 提供集成代码。后又提出由使用方通过自己的 Cordis 项启动 Science。包安装、插件启动与服务注入分别处理。

**记录依据**　嵌套副本运行时，已安装列表里可能只看到使用方。再加顶层入口又可能启动两份预览服务。

**后续决定**　[`HST-10`](#hst-10)

**证据**　[`2373b3c`](#git-2373b3c) · [`6cd871e`](#git-6cd871e) · [`cordis.patch.yml:1-10`](cordis.patch.yml#L1-L10) · [`U21`](#record-u21)

<a id="hst-10"></a>

### HST-10 · 两个安装项，一份 Science 实例

`RULE` `D` 两者并用时，`dsh-geepilot` 和 `@tcztzy/dsh-science` 在安装列表中独立可见。使用方应依赖已安装的 Science，由 DSH 负责启动。曾实测两个安装项。本仓库无法单独保证使用方配置或所有部署都只有一个实例。

**记录依据**　分列后 Science 可以独立使用和升级。统一启动可避免重复预览运行时。改名时保留已保存引用的语法。

**证据**　[`6cd871e`](#git-6cd871e) · [`745303b`](#git-745303b) · [`README.md:141-160`](README.md#L141-L160) · [`cordis.patch.yml:1-10`](cordis.patch.yml#L1-L10) · [`package.json:77-89`](package.json#L77-L89) · [`U21`](#record-u21)

<a id="hst-11"></a>

### HST-11 · 相对宿主文档解析预览地址

`NOW` `I` 以 `document.baseURI` 解析相对 Typst 端点。用 `URLSearchParams` 编码会话和请求参数。打开文件时逐段编码路径以构造资源地址。

**推断理由**　宿主可能将客户端部署于站点子目录。文件名中的空格或非 ASCII 字符不应改变 URL 语法。

**证据**　[`client/plugin.ts:22-23`](client/plugin.ts#L22-L23) · [`0c7675e`](#git-0c7675e) · [`client/index.tsx:103-124`](client/index.tsx#L103-L124)

<a id="hst-12"></a>

### HST-12 · 逐项记录操作与宿主版本

`OPEN` `I` 分别记录 Desktop 0.2.2-rc.5 的原生 Quote、Web 0.3.0-rc.1 的内核及导出、0.3.0-rc.2 的开发依赖、Web 0.3.0-rc.3 的预设检查、隔离 Desktop 0.3.0-rc.4 的重绘。最低声明版本与后续每个版本的完整回归仍未证实。

**推断理由**　服务签名、文档插槽与原生 DOM 挂接点可独立变化。包的引擎约束决定安装范围。操作实测仅覆盖对应版本组合。

**证据**　[`package.json:7-10`](package.json#L7-L10) · [`package.json:57-59`](package.json#L57-L59) · [`README.md:7-15`](README.md#L7-L15) · [`client/index.tsx:52-83`](client/index.tsx#L52-L83) · [`src/conversation-import.ts:26-48`](src/conversation-import.ts#L26-L48) · [`U08`](#record-u08) · [`U16`](#record-u16) · [`U24`](#record-u24) · [`U42`](#record-u42) · [`PKG-01`](#pkg-01) · [`MIG-12`](#mig-12)

<a id="hst-13"></a>

### HST-13 · 区分测试配置与日常会话

`RULE` `D` 每轮验收注明应用构建与配置范围，使用隔离合成状态，保留日常安装、会话历史和全局设置。若另一窗口没有历史，先按可见性问题调查。此前报告的原因尚未确定。

**记录依据**　不同配置可以拥有不同的会话清单、插件集合及欢迎状态。为使测试看似完成而更改存储可能丢失排查差异所需的依据。

**证据**　[`docs/parity.md:3-15`](docs/parity.md#L3-L15) · [`README.md:141-160`](README.md#L141-L160) · [`U50`](#record-u50) · [`U42`](#record-u42) · [`HST-01`](#hst-01) · [`MIG-05`](#mig-05)

<a id="sec-mod"></a>

## 3. Science Mode 与工具指令

[目录](#coverage) · [English](decisions.md#sec-mod)

<a id="mod-01"></a>

### MOD-01 · 首轮前选择预设

`NOW` `I` 新会话发首条消息前，从 Standard mode 选择 Science Mode。预设标识为 `science`，顺序为 2。角色提示使用宿主的模型变量，沿用原有审批与沙箱设置。README 记录过 Web 0.3.0-rc.3 测试。

**推断理由**　以预设提供专业行为，同时保留用户对会话的控制。

**证据**　[`README.md:5-15`](README.md#L5-L15) · [`cordis.patch.yml:4-15`](cordis.patch.yml#L4-L15) · [`docs/parity.md:28-30`](docs/parity.md#L28-L30)

<a id="mod-02"></a>

### MOD-02 · 明确研究证据要求

`NOW` `D` 要求说明问题、数据、对照与假设，区分观察、解释和拟开展工作。适用时报告单位、样本量、不确定性及局限。复用变量前检查状态，核实来源，未授权时私有数据留在本地。

**记录依据**　导入对话只带回历史，无法恢复实时变量。仅凭公共标识不能判断文献是否支持论断。

**证据**　[`cordis.patch.yml:15-29`](cordis.patch.yml#L15-L29) · [`docs/science-baseline.md:21-25`](docs/science-baseline.md#L21-L25)

<a id="mod-03"></a>

### MOD-03 · 组合原生工具

`HOST` `I` 采用上限 65,536 字节的宿主指令、时间上下文、文件与搜索、命令行、任务、调度、文件系统技能、网页抓取、文档、展示、提问及可并行进行的待办。关闭超限 glob 结果的抽样。

**推断理由**　宿主提供工具和配套策略。对超限搜索抽样容易让人误认为结果完整。

**证据**　[`cordis.patch.yml:30-51`](cordis.patch.yml#L30-L51)

<a id="mod-04"></a>

### MOD-04 · 沿用宿主的两种委派方式

`HOST` `I` `subagent` 使用 spawn 并支持发现和选择模型，`subagent_fork` 使用 fork，另启用控制工具。预设的通用委派与产品 Reviewer 分开，后者单独选后端。

**推断理由**　通用委派与绑定成果版本的评阅在生命周期及证据要求上不同。

**证据**　[`cordis.patch.yml:52-62`](cordis.patch.yml#L52-L62) · [`src/reviewer.ts:13-19`](src/reviewer.ts#L13-L19) · [`src/reviewer.ts:147-162`](src/reviewer.ts#L147-L162) · [`docs/parity.md:64`](docs/parity.md#L64)

<a id="mod-05"></a>

### MOD-05 · 隔离计划模式

`HOST` `D` 计划模式下仅查看，禁止写文件和运行实验。提出对照、检查和输出，经 `exit_plan_mode` 提交，等用户批准或切换模式。修订计划的完整流程仍待双端验收。

**记录依据**　用户应能在分析执行前决定是否批准。

**证据**　[`cordis.patch.yml:63-74`](cordis.patch.yml#L63-L74) · [`docs/parity.md:30`](docs/parity.md#L30)

<a id="mod-06"></a>

### MOD-06 · 隔离上下文压缩

`HOST` `?` 把基础压缩、压缩命令和工具结果裁剪放入独立 Cordis 作用域。阈值为 8,192 个字符，保留开头 4,096 个和末尾 1,024 个字符。

**理由**　未记录这些具体阈值的选取依据。

**证据**　[`cordis.patch.yml:75-87`](cordis.patch.yml#L75-L87)

<a id="mod-07"></a>

### MOD-07 · 撤下独立绘图工具方案

`OLD` `D` 绘图用 `python` 和 `r` 执行，自动归档显示的 PNG，其他成品另行发布。测试排除引导使用专门 `plot` 工具的提示。早期提议不能证明接口曾发布。

**记录依据**　按用户指定的参考端语言工具流程，将计算与图关联起来。

**后续决定**　[`KER-12`](#ker-12) · [`ART-03`](#art-03)

**证据**　[`cordis.patch.yml:16-24`](cordis.patch.yml#L16-L24) · [`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`tests/figure-annotation.test.ts:248-254`](tests/figure-annotation.test.ts#L248-L254) · [`U03`](#record-u03) · [`U06`](#record-u06)

<a id="mod-08"></a>

### MOD-08 · 按字面注入图像提示

`NOW` `D` 插件加载时独立于预设前缀，在顺序 9010 注册 `science:figure-provenance` 并关闭插值。保留字面量 `{{artifact:ID}}`，相邻的模型变量仍正常渲染。卸载时移除该段。

**记录依据**　开启插值后，宿主渲染器会把成果标记当成非法模板变量。

**证据**　[`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`src/plugin.ts:87-92`](src/plugin.ts#L87-L92) · [`tests/figure-annotation.test.ts:215-256`](tests/figure-annotation.test.ts#L215-L256) · [`410390a`](#git-410390a) · [`U06`](#record-u06)

<a id="mod-09"></a>

### MOD-09 · 工具语法仅供内部使用

`NOW` `D` 工具使用输出中的准确版本，回复只用标题和版本号。修订批注图时修改绘图代码，传入 `version_of`，只显示一张图且不重复发布。通过 `inspect_artifact` 和 `review_claims` 核对数字。

**记录依据**　既要维持精确血缘，又不能要求用户读懂技术键。仅有提示无法保证所有模型遵循。

**证据**　[`cordis.patch.yml:20-28`](cordis.patch.yml#L20-L28) · [`src/plugin.ts:25-27`](src/plugin.ts#L25-L27) · [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`src/research-tools.ts:80-105`](src/research-tools.ts#L80-L105)

<a id="sec-pkg"></a>

## 4. 分发、构建与许可证

[目录](#coverage) · [English](decisions.md#sec-pkg)

<a id="pkg-01"></a>

### PKG-01 · 只设引擎版本下限

`NOW` `D` 包声明 Node ≥24.9.0、DSH ≥0.2.2-rc.2。原来的 `<0.3.0-0` 上限已移除。React 与 React DOM 仍须满足声明的 19.x 同级依赖。开发依赖 0.3.0-rc.2 与 0.3.0-rc.3、0.3.0-rc.4 的运行观察分开记录。

**记录依据**　用户要求允许更新的 DSH 版本。开放上限并不能证明每个版本的宿主接口都兼容。

**证据**　[`package.json:1-10`](package.json#L1-L10) · [`package-lock.json:1-10`](package-lock.json#L1-L10) · [`package-lock.json:38-45`](package-lock.json#L38-L45) · [`README.md:7-10`](README.md#L7-L10) · [`2373b3c`](#git-2373b3c) · [`27beddc`](#git-27beddc) · [`U03`](#record-u03)

<a id="pkg-02"></a>

### PKG-02 · 停止分发客户端源码接口

`OLD` `I` 最初的库直接导出 TSX 和 CSS。独立插件过渡期保留 `/integration` 与 `/typst.css`。后来移除两者和客户端源码目录，统一用 `/client` 加载构建产物。

**推断理由**　宿主直接加载同一构建模块，无需再维护一套 TSX 与样式集成。

**后续决定**　[`PKG-04`](#pkg-04) · [`PKG-07`](#pkg-07) · [`TST-06`](#tst-06)

**证据**　[`2373b3c`](#git-2373b3c) · [`32117b9`](#git-32117b9) · [`6cd871e`](#git-6cd871e) · [`33958b1`](#git-33958b1) · [`package.json:11-39`](package.json#L11-L39) · [`tests/package-contents.test.ts:8-25`](tests/package-contents.test.ts#L8-L25) · [`U05`](#record-u05)

<a id="pkg-03"></a>

### PKG-03 · 区分构建输出和全项目检查

`NOW` `I` 从 `src` 以严格 NodeNext 配置生成 ES2024 模块与声明至 `lib`。另用不输出文件的 ESNext/Bundler 配置检查客户端 JSX、源码、测试、JavaScript 工具及 Vite 配置。忽略依赖、产物、压缩包和访达元数据。

**推断理由**　宿主需要运行模块与声明。客户端和测试有不同的模块解析要求，无需一起进入运行包。

**证据**　[`package.json:5`](package.json#L5) · [`package.json:40-45`](package.json#L40-L45) · [`tsconfig.json:2-13`](tsconfig.json#L2-L13) · [`tsconfig.check.json:2-20`](tsconfig.check.json#L2-L20) · [`.gitignore`](.gitignore)

<a id="pkg-04"></a>

### PKG-04 · 构建单个宿主加载模块

`NOW` `I` `prepare` 先构建 Node，再用生产模式 Vite 构建并保留 `lib`。把单个 CommonJS 客户端包进 `window.__ModuleLoader__.load`。外置 React、JSX 运行时、React DOM 与 DSH 基础组件，声明宿主客户端注入项。

**推断理由**　保留刚生成的 Node 文件，并在加载边界两侧共享宿主实例。

**证据**　[`package.json:40-44`](package.json#L40-L44) · [`package.json:53-59`](package.json#L53-L59) · [`package.json:77-89`](package.json#L77-L89) · [`vite.config.ts:1-18`](vite.config.ts#L1-L18) · [`6cd871e`](#git-6cd871e)

<a id="pkg-05"></a>

### PKG-05 · 升级工具链时保持行为

`NOW` `D` 从 Rollup 内联动态导入迁到关闭拆包的 Rolldown。通过加载任务释放 PDF.js，Shiki 主题名缺失时使用备用名称。升级范围含 TypeScript、Vite、Vitest、PDF.js、Shiki 和 JSON-RPC。

**记录依据**　升级提交明确要求保留单文件客户端，并适配 PDF 与主题接口变化。

**证据**　[`e554840`](#git-e554840) · [`vite.config.ts:8-15`](vite.config.ts#L8-L15) · [`client/TypstFilePane.tsx:266-287`](client/TypstFilePane.tsx#L266-L287) · [`client/typst-highlight.ts:20-30`](client/typst-highlight.ts#L20-L30) · [`package.json:46-71`](package.json#L46-L71)

<a id="pkg-06"></a>

### PKG-06 · 划定依赖边界

`NOW` `I` 用 npm v3 锁文件固定解析后的依赖树。运行依赖包括 fflate、图标、PDF.js、JSON-RPC 和 Zod。构建工具、宿主测试包、Shiki 和 3Dmol 属开发依赖。使用方提供 React 同级依赖。

**推断理由**　解包后只提供运行和同级依赖也应能载入 Node 入口。查看器包内可以包含构建依赖的代码。

**证据**　[`package.json:46-72`](package.json#L46-L72) · [`package-lock.json:4-45`](package-lock.json#L4-L45) · [`tests/package-contents.test.ts:27-39`](tests/package-contents.test.ts#L27-L39)

<a id="pkg-07"></a>

### PKG-07 · 随包提供运行所需文件

`NOW` `I` 白名单包括生成的 JavaScript 和声明、Cordis 补丁、解析器、声明文件、基线文档、Python 桥接脚本及 `dsh-figure-source` 和 `dsh-science-export-claude` 命令。桥接脚本由运行时调用。本决策文档属于仓库记录，未列入显式打包清单。

**推断理由**　npm 安装后应可直接使用同一批助手，无需源码仓库。

**证据**　[`package.json:27-39`](package.json#L27-L39) · [`package.json:93-96`](package.json#L93-L96) · [`tests/package-contents.test.ts:15-39`](tests/package-contents.test.ts#L15-L39) · [`tools/export-claude-science.mjs`](tools/export-claude-science.mjs) · [`tools/figure-source.mjs`](tools/figure-source.mjs) · [`tools/jupyter-bridge.py`](tools/jupyter-bridge.py)

<a id="pkg-08"></a>

### PKG-08 · 独立保留上游署名

`NOW` `D` 2026 年 12 月 21 日，DSH Science 原创内容由 `UNLICENSED` 改用 [MITNC-1.0](LICENSE)。包清单指向 `LICENSE`，npm 访问范围仍为 public。按 NOTICE 指明的上游版本保留 swarmx 移植代码的 MIT 许可，附带 3Dmol 的 BSD 条款和 GLmol、Three.js、jQuery 声明。

**记录依据**　移植内容与打包依赖各有署名要求。可见性和包许可分别声明。

**证据**　[`package.json:5-6`](package.json#L5-L6) · [`package.json:90-92`](package.json#L90-L92) · [`NOTICE`](NOTICE) · [`LICENSE-MIT`](LICENSE-MIT) · [`LICENSE-3Dmol`](LICENSE-3Dmol) · [`tests/package-contents.test.ts:18-24`](tests/package-contents.test.ts#L18-L24) · [`U01`](#record-u01)

<a id="pkg-09"></a>

### PKG-09 · 固定语法解析器及其声明

`NOW` `I` 随附未经修改的 LibrePaper v0.7.0 WebAssembly 解析器，基于 `typst-syntax` 0.15.1。文件实测 SHA-256 为 `e38318d48a8d44c0a0edd8b73234baab10bc32f3d80f087cec00d2a9f416eeb2`。保留 LibrePaper MIT、Typst Apache 2.0 及第三方声明。

**推断理由**　通过上游发行版和散列独立识别只负责语法的组件，与已安装的渲染器分开。

**证据**　[`vendor/typst-syntax/README.md:1-9`](vendor/typst-syntax/README.md#L1-L9) · [`vendor/typst-syntax/typst-syntax.wasm`](vendor/typst-syntax/typst-syntax.wasm) · [`vendor/typst-syntax/LICENSE-LibrePaper`](vendor/typst-syntax/LICENSE-LibrePaper) · [`vendor/typst-syntax/LICENSE-Typst`](vendor/typst-syntax/LICENSE-Typst) · [`vendor/typst-syntax/NOTICE-Typst`](vendor/typst-syntax/NOTICE-Typst) · [`tests/package-contents.test.ts:18-24`](tests/package-contents.test.ts#L18-L24)

<a id="pkg-10"></a>

### PKG-10 · 保留唯一的作用域包名

`OLD` `?` 首发前考虑过 `dsh-ai4s`。最终继续用 `@tcztzy/dsh-science` 作为公开包名和宿主集成名称。清单中没有第二个包或别名。

**理由**　最终选名的理由未记录。

**后续决定**　[`REL-01`](#rel-01)

**证据**　[`package.json:1-4`](package.json#L1-L4) · [`package.json:73-80`](package.json#L73-L80) · [`U01`](#record-u01) · [`U37`](#record-u37)

<a id="sec-fil"></a>

## 5. 科学文件预览

[目录](#coverage) · [English](decisions.md#sec-fil)

<a id="fil-01"></a>

### FIL-01 · 提供本地结构预览

`NOW` `D` 使用宿主 Preview 和 Code 菜单。完整字节交给本地 3Dmol/WebGL，支持拖动旋转和滚轮缩放，预览上限为 16 MiB。代码按页读取文本，可显示行号、复制和折行。

**记录依据**　用户希望像 Typst 预览一样发现 PDB 查看器，查看过程留在本地。

**证据**　[`README.md:32-34`](README.md#L32-L34) · [`client/pdb.tsx:12-44`](client/pdb.tsx#L12-L44) · [`client/PdbFilePane.tsx:8-32`](client/PdbFilePane.tsx#L8-L32) · [`U02`](#record-u02)

<a id="fil-02"></a>

### FIL-02 · 按文件选择渲染方式

`NOW` `I` 注册 PDB、CIF、mmCIF、SDF、MOL、MOL2 和 XYZ。mmCIF 归到 CIF，MOL 归到 SDF。采用透明、无雾、自适应视野。非杂原子组中 CA 多于一个时用光谱色带并以棒状显示杂原子，其余采用棒和小球。

**推断理由**　让大小不同的文件打开时都有可读的首帧。启发式规则仅决定显示样式。

**证据**　[`client/pdb.tsx:13-31`](client/pdb.tsx#L13-L31) · [`client/PdbFilePane.tsx:13-27`](client/PdbFilePane.tsx#L13-L27) · [`tests/pdb-viewer.test.tsx:34-50`](tests/pdb-viewer.test.tsx#L34-L50)

<a id="fil-03"></a>

### FIL-03 · 区分空输入和渲染失败

`NOW` `I` 为交互图像提供可访问标签，分开报告无可读原子与渲染或 WebGL 失败。空数据、失败及卸载时销毁查看器。测试用替身代替 3Dmol。

**推断理由**　空白画布难以判断原因，还可能占用图形资源。测试只证明调用和清理行为。

**证据**　[`client/PdbFilePane.tsx:14-40`](client/PdbFilePane.tsx#L14-L40) · [`tests/pdb-viewer.test.tsx:3-19`](tests/pdb-viewer.test.tsx#L3-L19) · [`tests/pdb-viewer.test.tsx:34-59`](tests/pdb-viewer.test.tsx#L34-L59)

<a id="fil-04"></a>

### FIL-04 · 限制其他科研文件预览

`NOW` `D` 将 Table、Alignment、Track 和 Notebook 注册为原生完整字节预览。本地解码，按地址重新挂载。超过 2 MiB 时提示使用原查看器。限制发生在宿主送达字节后。

**记录依据**　基线要求有界查看，限制渲染负担且不改写源文件。

**证据**　[`client/scientific-files.tsx:6-10`](client/scientific-files.tsx#L6-L10) · [`client/scientific-files.tsx:152-173`](client/scientific-files.tsx#L152-L173) · [`docs/science-baseline.md:12`](docs/science-baseline.md#L12)

<a id="fil-05"></a>

### FIL-05 · 表格共用解析器，校验时更严格

`NOW` `I` 去除 BOM，识别 CSV 或 TSV 分隔符、双引号转义、引号内换行和 CRLF。预览取首行作表头，最多显示 199 行数据和 40 列。严格评估拒绝错误引号或行数超限。

**推断理由**　部分预览仍有用，从截断或损坏的表格推算行数会误导读者。

**证据**　[`client/scientific-files.tsx:12-21`](client/scientific-files.tsx#L12-L21) · [`src/delimited.ts:1-32`](src/delimited.ts#L1-L32) · [`tests/claim-review.test.ts:40-51`](tests/claim-review.test.ts#L40-L51)

<a id="fil-06"></a>

### FIL-06 · 比对预览只读

`NOW` `I` FA、FAA、FASTA 要求标题互异。ALN、CLUSTAL 按同名行合并分块。最多取 200 条、每条 40,000 个字符，每次翻看 80 列，以等宽字形和局部着色呈现。空内容或歧义输入给出提示。

**推断理由**　分段横向浏览可保持列对齐，避免误合并重名 FASTA 记录。

**证据**　[`client/scientific-files.tsx:23-66`](client/scientific-files.tsx#L23-L66) · [`client/scientific-files.tsx:155-158`](client/scientific-files.tsx#L155-L158) · [`client/research.css:24-28`](client/research.css#L24-L28)

<a id="fil-07"></a>

### FIL-07 · 统一区间显示坐标

`NOW` `I` 把 BED、bedGraph、GFF/GFF3、GTF 和 VCF 读为从零开始的左闭右开显示区间，跳过表头和无效行。对用户显示从一开始的闭区间。最多读取 10,000 条，每个范围只绘制有交集的前 60 条。切换序列时重置，支持键盘或指针选择。

**推断理由**　统一范围约定可减少显示偏一错误，并让图保持可操作。

**证据**　[`client/scientific-files.tsx:68-99`](client/scientific-files.tsx#L68-L99) · [`client/scientific-files.tsx:103-124`](client/scientific-files.tsx#L103-L124) · [`client/research.css:29-30`](client/research.css#L29-L30)

<a id="fil-08"></a>

### FIL-08 · 区分文件预览与实时 Notebook

`NOW` `D` `.ipynb` 查看器解析 JSON，最多显示 100 个单元，按内核语言用原生组件呈现代码，每个单元只读取前 20 项输出中的文本。区分 JSON 损坏与缺少单元。此处不执行 HTML 或 JavaScript 输出。

**记录依据**　打开文件应是只读操作，执行由会话 Notebook 显式发起。

**证据**　[`client/scientific-files.tsx:127-150`](client/scientific-files.tsx#L127-L150) · [`client/Notebook.tsx`](client/Notebook.tsx) · [`docs/science-baseline.md:8`](docs/science-baseline.md#L8)

<a id="fil-09"></a>

### FIL-09 · 限定格式支持的含义

`GAP` `D` 三维预览未提供结构绘制编辑器、完整比对编辑器或基因组浏览器。V02 记录了复用上游 Ketcher 的方向，并排除搬用参考应用二进制。两端保存和重开仍待验证。

**记录依据**　兼容性须按每种格式的实际操作分别确认。

**证据**　[`docs/parity.md:42-43`](docs/parity.md#L42-L43) · [`docs/science-baseline.md:12`](docs/science-baseline.md#L12) · [`client/pdb.tsx:15-31`](client/pdb.tsx#L15-L31)

<a id="sec-typ"></a>

## 6. Typst 编译、进程与 HTTP

[目录](#coverage) · [English](decisions.md#sec-typ)

<a id="typ-01"></a>

### TYP-01 · 校验论文文件与渲染坐标

`NOW` `I` 只接受工作区相对的 `.typ` 或 `.typst`，路径最长 4,096 字符，排除盘符根、反斜杠、空字符、空段、点和上级目录段。拒绝非常规文件和末级符号链接，核实真实路径，读取后复核 1 MiB 源码限制。定位点绑定 PDF 的 SHA-256 版本、从一开始且不超过 100,000 的页码、有限归一化坐标及有界正尺寸。

**推断理由**　渲染选区只有在获准的文档和页面内才有意义。

**证据**　[`src/contracts.ts:3-49`](src/contracts.ts#L3-L49) · [`src/contracts.ts:74-90`](src/contracts.ts#L74-L90) · [`src/plugin.ts:218-222`](src/plugin.ts#L218-L222) · [`src/typst-preview.ts:146-162`](src/typst-preview.ts#L146-L162) · [`src/typst-preview.ts:413-441`](src/typst-preview.ts#L413-L441)

<a id="typ-02"></a>

### TYP-02 · 限制传输接口

`NOW` `D` GET 获取预览及变更，POST 定位图片或文本，请求体分别限 16 和 64 KiB。引用去除首尾空白后须为 1 至 8,000 字符。把绝对路径转为相对会话工作区的路径。修订冲突返回 409，请求错误为 400，意外失败为 500。

**记录依据**　HTTP 接口面向预览和定位。运行时写回另有契约。

**证据**　[`src/http.ts:6-56`](src/http.ts#L6-L56) · [`src/plugin.ts:228-265`](src/plugin.ts#L228-L265) · [`src/errors.ts`](src/errors.ts) · [`U02`](#record-u02)

<a id="typ-03"></a>

### TYP-03 · 仅由运行时谨慎写回

`NOW` `I` `updateSource` 比较预期源码 SHA-256，检查字节大小及文件类型，按原权限位在同目录独占创建临时文件，写入并同步，再核对路径与版本。随后改名、同步目录并重读。未替换成功则清理临时文件。HTTP 没有保存处理器。

**推断理由**　二次检查缩小了旧内容覆盖新内容的窗口，未提供全局写锁。

**证据**　[`src/contracts.ts:53-64`](src/contracts.ts#L53-L64) · [`src/index.ts:1-4`](src/index.ts#L1-L4) · [`src/typst-preview.ts:241-300`](src/typst-preview.ts#L241-L300) · [`src/http.ts`](src/http.ts) · [`U02`](#record-u02)

<a id="typ-04"></a>

### TYP-04 · 独立管理 Typst 子进程适配

`NOW` `I` 注入可执行文件解析器和带流、完成、等待、终止操作的进程句柄。Node 适配器解析显式路径或 PATH，考虑 Windows PATHEXT，合并进程环境并按参数数组启动。先发 SIGTERM，宽限期后发 SIGKILL，默认两秒。

**推断理由**　预览需要持久标准流和明确的释放流程。该适配器与 DSH 沙箱内核调度分开。

**证据**　[`src/subprocess.ts`](src/subprocess.ts) · [`src/process-runner.ts:54-99`](src/process-runner.ts#L54-L99) · [`src/process-runner.ts:102-182`](src/process-runner.ts#L102-L182) · [`src/plugin.ts:218-222`](src/plugin.ts#L218-L222)

<a id="typ-05"></a>

### TYP-05 · 限制诊断记录

`NOW` `I` 记录总字节数与有界尾部，返回下次偏移和是否丢失内容。过滤监视器进度，在 64 KiB 收集预算下最多保留 100 行，每行 4,096 字符，启动详情也有上限。Tinymist 按 URI 记录一级错误，用相对路径或文件名显示。

**推断理由**　持续编译不能无限堆积输出，也不应把进度呈现为错误。

**证据**　[`src/process-runner.ts:23-43`](src/process-runner.ts#L23-L43) · [`src/subprocess.ts:8-17`](src/subprocess.ts#L8-L17) · [`src/typst-preview.ts:41-45`](src/typst-preview.ts#L41-L45) · [`src/typst-preview.ts:164-174`](src/typst-preview.ts#L164-L174) · [`src/typst-preview.ts:645-653`](src/typst-preview.ts#L645-L653) · [`src/tinymist-preview.ts:34-55`](src/tinymist-preview.ts#L34-L55)

<a id="typ-06"></a>

### TYP-06 · 复用和回收文档控制器

`NOW` `I` 按工作区键和相对路径管理监视器，根目录与规范文件路径都相同时才复用。分配时，空闲达五分钟或触及 16 个控制器上限便从最久未用且没有监听器的项开始回收，仍满就拒绝。释放时关闭监听器与进程，等待退出并清理临时输出。

**推断理由**　相关请求共享编译，活跃监听器受保护。这套回收策略只属于 Typst。

**证据**　[`src/typst-preview.ts:137-140`](src/typst-preview.ts#L137-L140) · [`src/typst-preview.ts:450-469`](src/typst-preview.ts#L450-L469) · [`src/typst-preview.ts:763-789`](src/typst-preview.ts#L763-L789) · [`src/plugin.ts:238-245`](src/plugin.ts#L238-L245)

<a id="typ-07"></a>

### TYP-07 · 隔离预览产物并限制下载

`NOW` `I` 使用仅属主可访问的临时目录，编译根设为工作区。CLI 使用专用包目录和缓存。启动监视器与 LSP 时将大小写代理变量指向本机端口 9 并清空绕过列表。

**推断理由**　减少意外下载和工作区污染。代理变量无法强制网络隔离，子进程仍继承宿主环境。

**证据**　[`src/typst-preview.ts:29-39`](src/typst-preview.ts#L29-L39) · [`src/typst-preview.ts:466-474`](src/typst-preview.ts#L466-L474) · [`src/typst-preview.ts:515-544`](src/typst-preview.ts#L515-L544) · [`src/typst-preview.ts:568-574`](src/typst-preview.ts#L568-L574) · [`src/process-runner.ts:149-155`](src/process-runner.ts#L149-L155)

<a id="typ-08"></a>

### TYP-08 · 优先 Tinymist，明确回退条件

`NOW` `D` 使用配置的 Tinymist，或按名称和 macOS 架构对应的 Homebrew 位置查找。找不到时启动 `typst watch`，输出 JSON 依赖和短诊断。已找到但启动失败的 Tinymist 会报告不可用。单靠 CLI 回退无法提供界面点定位。

**记录依据**　说明中承诺的是渲染回退，精确跳转依赖 Tinymist。

**证据**　[`README.md:143-144`](README.md#L143-L144) · [`src/typst-preview.ts:491-565`](src/typst-preview.ts#L491-L565) · [`src/typst-preview.ts:568-598`](src/typst-preview.ts#L568-L598)

<a id="typ-09"></a>

### TYP-09 · 协调语言服务器和 PDF 导出

`NOW` `I` 用标准流上的 JSON-RPC 打开带版本的文档。在本机随机端口启动预览，不打开浏览器，最多等五秒建立套接字。整份更新源码，停用自动 PDF 导出，显式以零时间戳导出，并按代次协调串行任务。

**推断理由**　控制导出时机，才能核对 PDF 是否仍对应当前源码和大纲。

**证据**　[`src/tinymist-preview.ts:25-33`](src/tinymist-preview.ts#L25-L33) · [`src/tinymist-preview.ts:60-112`](src/tinymist-preview.ts#L60-L112) · [`src/typst-preview.ts:618-644`](src/typst-preview.ts#L618-L644)

<a id="typ-10"></a>

### TYP-10 · 弃用回复归属不明的跳转通道

`NOW` `D` 点查询串行执行。回复超过两秒后停止用此通道跳转，保留 PDF 服务，下一次查询前共用一次重启。等导出完成和旧进程退出，再重开并刷新。

**记录依据**　跳转回复没有请求编号，迟来的回复可能错配到下一次点击。

**证据**　[`src/tinymist-preview.ts:114-149`](src/tinymist-preview.ts#L114-L149) · [`src/typst-preview.ts:368-402`](src/typst-preview.ts#L368-L402) · [`src/typst-preview.ts:600-616`](src/typst-preview.ts#L600-L616) · [`tests/source-mapping.test.ts:133-173`](tests/source-mapping.test.ts#L133-L173)

<a id="typ-11"></a>

### TYP-11 · 处理原子替换保存与重连

`NOW` `I` 监听入口文件的父目录以发现文件节点被替换。CLI 路径还监听输出和标准错误。最后一名监听者离开时停掉监听。通过禁用缓存的事件流推送变更，连接即发送一次，遵守流的消费能力，请求或插件取消时关闭。

**推断理由**　编辑器可能替换文件，客户端断线也可能错过更新。

**证据**　[`src/typst-preview.ts:191-235`](src/typst-preview.ts#L191-L235) · [`src/http.ts:57-80`](src/http.ts#L57-L80) · [`src/plugin.ts:223-236`](src/plugin.ts#L223-L236)

<a id="typ-12"></a>

### TYP-12 · 只接纳稳定的 PDF

`NOW` `I` 等待 Tinymist 代次一致且没有诊断，再比较读取前后的文件状态。跳过过旧、为空、仍在变化或超限的产物，限制为 32 MiB，检查 PDF 文件头。分别记录 PDF 散列、源码散列、字节数和时间。

**推断理由**　读写可能并发，单凭源码散列无法识别实际显示的 PDF。

**证据**　[`src/typst-preview.ts:618-676`](src/typst-preview.ts#L618-L676) · [`src/typst-preview.ts:694-710`](src/typst-preview.ts#L694-L710) · [`src/contracts.ts:7-8`](src/contracts.ts#L7-L8) · [`src/plugin.ts:219-222`](src/plugin.ts#L219-L222)

<a id="typ-13"></a>

### TYP-13 · 把 CLI 依赖清单作为可缺失的证据

`NOW` `D` 依赖清单最多 256 KiB，时间不得早于 PDF。规范化 Typst 路径并去重。新生成的 CLI 产物等清单 200 毫秒，之后即使缺清单也允许查看 PDF。只有未传几何信息的请求才可在这些源码内做容忍空白差异的字面查找，最多 30 处，拒绝更新过的源码。

**记录依据**　缺少清单时 PDF 仍应可读。混用上次编译的依赖清单可能定位错引文。

**证据**　[`src/typst-preview.ts:676-704`](src/typst-preview.ts#L676-L704) · [`src/typst-preview.ts:320-339`](src/typst-preview.ts#L320-L339)

<a id="typ-14"></a>

### TYP-14 · 新鲜度与缓存字节分别报告

`NOW` `I` 首次结果循环每 25 毫秒轮询，预算为 15 秒。报告编译中、就绪、已过期、出错或不可用，并带上最近接纳的 PDF 元数据。客户端已指明同一修订时省去 base64 内容。

**推断理由**　刷新失败时仍可能保留可读旧 PDF。每次事件都发送相同字节会浪费带宽。

**证据**　[`src/typst-preview.ts:712-761`](src/typst-preview.ts#L712-L761) · [`src/contracts.ts:74-90`](src/contracts.ts#L74-L90) · [`src/http.ts:82-87`](src/http.ts#L82-L87) · [`src/plugin.ts:219-222`](src/plugin.ts#L219-L222)

<a id="typ-15"></a>

### TYP-15 · 跳转后再次核验来源

`NOW` `I` 定位前拒绝修订不符或带诊断的 PDF。将页内比例换算为渲染单位，核准返回的源码并在查询后复核代次、源码时间、散列和 PDF。只解析真实根目录内的本地 PNG、SVG。排除 URL 协议、控制字符、非常规文件与越界目标。

**推断理由**　被包含的章节可能含同名图。并发编译或跳到外部文件均会改变选中对象。

**证据**　[`src/typst-preview.ts:302-319`](src/typst-preview.ts#L302-L319) · [`src/typst-preview.ts:341-366`](src/typst-preview.ts#L341-L366) · [`src/typst-preview.ts:382-402`](src/typst-preview.ts#L382-L402) · [`tests/source-mapping.test.ts:119-130`](tests/source-mapping.test.ts#L119-L130) · [`tests/source-mapping.test.ts:160-167`](tests/source-mapping.test.ts#L160-L167)

<a id="typ-16"></a>

### TYP-16 · 区分导出契约和实际路由

`NOW` `I` 为预览、点解析、源码更新、源码目标及返回修订信息提供严格结构。渲染点带 PDF 摘要，若传入页面尺寸则每边为正且不超过一百万单位。图片要求几何参数，文字查询可省略。目标结构包含源码偏移。浏览器只能使用实际接线的 HTTP 操作。

**推断理由**　运行时使用方可能需要比预览客户端更丰富的数据。导出类型并不能证明存在服务端接口。

**证据**　[`src/contracts.ts:25-49`](src/contracts.ts#L25-L49) · [`src/contracts.ts:53-99`](src/contracts.ts#L53-L99) · [`src/http.ts:6-17`](src/http.ts#L6-L17) · [`src/index.ts:1-5`](src/index.ts#L1-L5)

<a id="typ-17"></a>

### TYP-17 · 区分运行时错误和 HTTP 状态

`NOW` `I` 运行时可注入带类型的错误构造器。错误码区分无效请求、修订冲突、工作区不可用和服务关闭。调用方可读具体错误。HTTP 适配层给修订冲突独立状态，其余带类型错误归为 400。关闭运行时会清空控制器映射并释放已注册工作。

**推断理由**　文档过期需要重选，服务关闭后不能继续承接新预览。运行时内部可保留比传输层更细的类别。

**证据**　[`src/errors.ts:1-8`](src/errors.ts#L1-L8) · [`src/typst-preview.ts:176-193`](src/typst-preview.ts#L176-L193) · [`src/typst-preview.ts:405-447`](src/typst-preview.ts#L405-L447) · [`src/typst-preview.ts:568-597`](src/typst-preview.ts#L568-L597) · [`src/typst-preview.ts:791-794`](src/typst-preview.ts#L791-L794) · [`src/plugin.ts:252-269`](src/plugin.ts#L252-L269)

<a id="typ-18"></a>

### TYP-18 · 区分流式输出与收集输出

`NOW` `I` 标准输入可忽略、走管道或直接提供。输出可继承、走管道或限量收集。进程句柄公开流、可选偏移读取器、退出码或信号、终止及可取消等待。Tinymist 的 JSON-RPC 使用管道，标准错误有界。使用前校验返回文件 URI、位置及数据端口。

**推断理由**　协议数据需要保持流式可读，不与人工诊断混淆。适配器也支持只需要有界诊断尾部的调用方。

**证据**　[`src/subprocess.ts:3-53`](src/subprocess.ts#L3-L53) · [`src/process-runner.ts:12-21`](src/process-runner.ts#L12-L21) · [`src/process-runner.ts:46-101`](src/process-runner.ts#L46-L101) · [`src/tinymist-preview.ts:7-35`](src/tinymist-preview.ts#L7-L35) · [`src/typst-preview.ts:568-597`](src/typst-preview.ts#L568-L597)

<a id="typ-19"></a>

### TYP-19 · 保留最近可读结果及诊断

`NOW` `I` 不可用状态优先。首份 PDF 出现前，有诊断即报错，否则显示编译中。已有 PDF 时比较源码修订及 Tinymist 代次。非当前产物且有诊断则为过期。刷新等待期间仍可显示旧字节。界面分开报告传输故障与编译器消息。

**推断理由**　修复编译错误期间仍可阅读上一份 PDF。旧字节可看不意味着允许在已变更源码上引用。

**证据**　[`src/typst-preview.ts:712-747`](src/typst-preview.ts#L712-L747) · [`src/http.ts:82-87`](src/http.ts#L82-L87) · [`client/TypstFilePane.tsx:438-458`](client/TypstFilePane.tsx#L438-L458) · [`client/TypstFilePane.tsx:490-504`](client/TypstFilePane.tsx#L490-L504) · [`TYP-14`](#typ-14)

<a id="sec-map"></a>

## 7. Typst 阅读、源码定位与高亮

[目录](#coverage) · [English](decisions.md#sec-map)

<a id="map-01"></a>

### MAP-01 · 沿用原生文档菜单

`NOW` `D` `.typ` 和 `.typst` 默认打开 PDF Preview，另提供按页加载、带行号和折行的 Code。Plain text 保持无色。使用宿主 CodeBlock、复制命令和滚动区域。PDF 正文另用专用渲染器。

**记录依据**　用户希望保留 DSH 原生阅读、定位和复制，无需维护宿主补丁。

**证据**　[`client/index.tsx:103-141`](client/index.tsx#L103-L141) · [`README.md:24-30`](README.md#L24-L30) · [`client/typst.css:40-62`](client/typst.css#L40-L62) · [`docs/decisions/typst-highlighting.md:3-5`](docs/decisions/typst-highlighting.md#L3-L5) · [`U05`](#record-u05) · [`U34`](#record-u34)

<a id="map-02"></a>

### MAP-02 · 放弃两种高亮替代方案

`OLD` `D` 原决策记录评估过在 DSH 内直接添加语法、在 Science 内另写源码渲染器。两条路径都没有继续采用。

**记录依据**　修改 DSH 需要重新构建并维护补丁。自建渲染器又要重复实现侧栏外观与行为。

**后续决定**　[`MAP-03`](#map-03)

**证据**　[`docs/decisions/typst-highlighting.md:7-11`](docs/decisions/typst-highlighting.md#L7-L11) · [`U05`](#record-u05)

<a id="map-03"></a>

### MAP-03 · 覆盖着色而不替换文字

`NOW` `D` 按需用 Shiki 的 JavaScript 引擎与主题变量给原生文本分词，单行分词上限 1,000 字符。只在内容吻合且仅有一个文本节点的行上增加 CSS 自定义高亮范围。缺少接口或结构改变就跳过。各面板只删除自己的范围。

**记录依据**　保留原文可以维持复制与选择。依赖宿主 DOM 和主题是已知维护代价。

**证据**　[`client/typst-highlight.ts:1-37`](client/typst-highlight.ts#L1-L37) · [`client/typst-highlight.ts:41-63`](client/typst-highlight.ts#L41-L63) · [`docs/decisions/typst-highlighting.md:3-17`](docs/decisions/typst-highlighting.md#L3-L17) · [`U05`](#record-u05)

<a id="map-04"></a>

### MAP-04 · 设定移除高亮覆盖层的条件

`RULE` `D` 最低受支持宿主能在侧栏高亮 Typst 或允许插件注册原生语法时，移除覆盖层。在该最低版本上复查颜色、行号、折行、复制和未着色的 Plain text。

**记录依据**　这层兼容仅在宿主缺少相应扩展能力时有价值。

**证据**　[`docs/decisions/typst-highlighting.md:13-17`](docs/decisions/typst-highlighting.md#L13-L17)

<a id="map-05"></a>

### MAP-05 · 仅可见时刷新

`NOW` `I` 仅对可见、有效的会话文件订阅变更。合并重叠刷新，跳过 HTTP 缓存，带上旧 PDF 修订，响应省略字节时保留旧内容。向 DSH 报告加载状态，传输失败一秒后重试，清理时取消工作。

**推断理由**　一次保存可能引发多个事件。隐藏面板应避免持续请求，恢复后能重新连接。

**证据**　[`client/TypstFilePane.tsx:12-15`](client/TypstFilePane.tsx#L12-L15) · [`client/TypstFilePane.tsx:416-466`](client/TypstFilePane.tsx#L416-L466) · [`client/TypstFilePane.tsx:490-504`](client/TypstFilePane.tsx#L490-L504) · [`src/http.ts:57-87`](src/http.ts#L57-L87)

<a id="map-06"></a>

### MAP-06 · 同步绘制页面与文字层

`NOW` `I` 加载 PDF.js 和工作线程，一次同步渲染一页画布及透明可选文字层，显示缩放上限 1.5，设备比例上限 2，监听面板宽度。两项完成后才替换页面。取消过时任务并释放加载任务。

**推断理由**　可选文字层必须与像素对齐，尺寸上限用于控制大画布开销。

**证据**　[`client/TypstFilePane.tsx:266-345`](client/TypstFilePane.tsx#L266-L345) · [`client/typst.css:10-34`](client/typst.css#L10-L34) · [`client/typst.css:63-99`](client/typst.css#L63-L99) · [`e554840`](#git-e554840)

<a id="map-07"></a>

### MAP-07 · 刷新时保留阅读位置

`NOW` `D` 面板挂载期间将当前页限制在新文档范围内，同页刷新保留最新滚动位置，翻页回到顶部，批注时暂停页面替换。前后翻页会收起选区，到边界禁用。

**记录依据**　保存论文时读者应能继续阅读，正在写的批注也不应移位。

**证据**　[`README.md:24-28`](README.md#L24-L28) · [`client/TypstFilePane.tsx:103-110`](client/TypstFilePane.tsx#L103-L110) · [`client/TypstFilePane.tsx:299-345`](client/TypstFilePane.tsx#L299-L345) · [`client/TypstFilePane.tsx:397-407`](client/TypstFilePane.tsx#L397-L407)

<a id="map-08"></a>

### MAP-08 · 定位首个选中字素

`NOW` `I` 在指针释放或 Shift 选区稳定后读取，保留 PDF.js 的换行。在首个非空字素内靠近起始光标处取点，相对文字层归一化。焦点移入批注框时绘出先前记录的选区矩形。

**推断理由**　外接框中心可能落在别的字或行上。输入框获得焦点时，原生选区可能消失。

**证据**　[`client/TypstFilePane.tsx:19-81`](client/TypstFilePane.tsx#L19-L81) · [`client/TypstFilePane.tsx:136-213`](client/TypstFilePane.tsx#L136-L213) · [`client/TypstFilePane.tsx:381-395`](client/TypstFilePane.tsx#L381-L395)

<a id="map-09"></a>

### MAP-09 · 经语法树衔接 Unicode 偏移

`NOW` `I` 把 Tinymist 的码点列换算为 UTF-16 偏移。Node 按需加载固定的 WASM 解析器，传入 UTF-8 源码，按后序记录重建含 UTF-16 范围的树，释放分配内存与源码句柄。返回从一开始的源码坐标和有限上下文。

**推断理由**　补充平面字符会改变 JavaScript 偏移，链接必须仍能指向准确子串。

**证据**　[`src/tinymist-preview.ts:152-160`](src/tinymist-preview.ts#L152-L160) · [`src/typst-quote.ts:22-72`](src/typst-quote.ts#L22-L72) · [`src/typst-preview.ts:92-102`](src/typst-preview.ts#L92-L102) · [`tests/source-mapping.test.ts:112-117`](tests/source-mapping.test.ts#L112-L117) · [`vendor/typst-syntax/README.md`](vendor/typst-syntax/README.md)

<a id="map-10"></a>

### MAP-10 · 在唯一锚点校验整段选文

`NOW` `D` 从指定偏移投影字面标记、强调、已支持的转义、排版换行与简写。处理折行、软连字符和零宽空格，保留连接符与方向控制字符。遇到求值边界、内容不符或不合适的跨段就停止。

**记录依据**　到别处搜索或推算生成文字可能悄然命中另一处。中日韩文字、表情、标记、重复文本和反例夹具限定了行为。

**证据**　[`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`tests/source-mapping.test.ts:23-58`](tests/source-mapping.test.ts#L23-L58) · [`tests/source-mapping.test.ts:60-107`](tests/source-mapping.test.ts#L60-L107) · [`U32`](#record-u32)

<a id="map-11"></a>

### MAP-11 · 引用不唯一时停止插入

`NOW` `I` 提交时将保存的 PDF 修订和几何信息绑定到唯一进行中的查询。拒绝修订变化、无定位、多处定位或不可用的输入框。显示可处理的错误，成功、非输入法组字时按 Escape 或在框外右击可收起。

**推断理由**　只有核实过的范围才应进入会话。发送前用户有机会修正失败的选择。

**证据**　[`client/TypstFilePane.tsx:215-263`](client/TypstFilePane.tsx#L215-L263) · [`client/TypstFilePane.tsx:468-477`](client/TypstFilePane.tsx#L468-L477) · [`client/TypstFilePane.tsx:496-502`](client/TypstFilePane.tsx#L496-L502) · [`src/typst-preview.ts:302-319`](src/typst-preview.ts#L302-L319)

<a id="map-12"></a>

### MAP-12 · 用 Markdown 往返保存精确引用

`NOW` `D` 逐段编码相对路径，在片段中记录行号，在链接标题中保存完整行列范围和可选转义备注。优先级 −11 的规则只识别坐标一致、为正且有序、路径安全的 Typst 引用块。已发送引用使用原生 QuotePreview，交互状态下可重开起始行。

**记录依据**　普通引文和常规文件链接仍由 DSH 处理。改名后既存 Markdown 含义保持不变。

**证据**　[`client/typst-quote-link.ts:1-58`](client/typst-quote-link.ts#L1-L58) · [`client/index.tsx:84-102`](client/index.tsx#L84-L102) · [`tests/source-mapping.test.ts:12-21`](tests/source-mapping.test.ts#L12-L21) · [`745303b`](#git-745303b)

<a id="map-13"></a>

### MAP-13 · 双击打开字面路径的本地图

`NOW` `I` 忽略文字、过期页面与正在写的批注。取消之前的图片查询。只接受准确命中的 `image` 调用及可按 JSON 解码的 PNG 或 SVG 字面路径。从声明它的文件或项目根解析，再打开原生会话资源。图注、变量、远程地址和未命中均不猜测目标。

**推断理由**　被包含的文件可使用相同文件名，须由语法命中确定用户实际选中的图片。

**证据**　[`client/TypstFilePane.tsx:347-374`](client/TypstFilePane.tsx#L347-L374) · [`client/TypstFilePane.tsx:479-488`](client/TypstFilePane.tsx#L479-L488) · [`src/typst-quote.ts:155-174`](src/typst-quote.ts#L155-L174) · [`src/typst-preview.ts:341-364`](src/typst-preview.ts#L341-L364) · [`tests/source-mapping.test.ts:119-167`](tests/source-mapping.test.ts#L119-L167) · [`client/index.tsx:121-124`](client/index.tsx#L121-L124)

<a id="map-14"></a>

### MAP-14 · 自行掌握 PDF 选区

`NOW` `D` Typst 通过直接依赖 PDF.js 获得可选文字层和页内坐标。普通 PDF 文件仍可由 DSH 打开。若宿主公开选中文字及几何信息，可重新评估自有渲染界面。

**记录依据**　接入当时，原生 PDF 标签能显示文档，却没有公开接口把读者选中的词交给插件。

**证据**　[`client/TypstFilePane.tsx:266-345`](client/TypstFilePane.tsx#L266-L345) · [`package.json:46-59`](package.json#L46-L59) · [`client/index.tsx:103-125`](client/index.tsx#L103-L125) · [`U22`](#record-u22)

<a id="map-15"></a>

### MAP-15 · 放弃只用范围片段

`OLD` `D` `#L4,15-L4,26` 可以合法写入 Markdown。对此类链接，DSH 原生目标解析只认行号形式。保留可点的 `#L4`，将精确范围另存到标题。

**记录依据**　单独的范围片段会打开正确文档却无法定位行。保留原生目标也给忽略范围的客户端留下行级定位。

**后续决定**　[`MAP-12`](#map-12)

**证据**　[`client/typst-quote-link.ts:15-58`](client/typst-quote-link.ts#L15-L58) · [`client/index.tsx:84-102`](client/index.tsx#L84-L102) · [`tests/source-mapping.test.ts:12-21`](tests/source-mapping.test.ts#L12-L21) · [`U22`](#record-u22)

<a id="map-16"></a>

### MAP-16 · 保留多语种失败记录

`OPEN` `D` 渲染文档的精确选区要与投影夹具分开验收。使用方曾报告 27 例选区有 11 例失败，含双向文字和组合字符。当前单测不能推出全部语言均通过。

**记录依据**　偏移计算正确，仍不足以证明 PDF 字形顺序与浏览器选区吻合。

**证据**　[`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`tests/source-mapping.test.ts:23-107`](tests/source-mapping.test.ts#L23-L107) · [`U23`](#record-u23)

<a id="map-17"></a>

### MAP-17 · 比较读者实际看到的文字

`RULE` `D` 按读者看到的纯文本匹配，消除格式符、排版空白和不可见控制符的干扰。偏移仍指向未改写的源码。实现只忽略特定排版产物，保留有意义的词界、连接符及方向控制符。尚未验证可对一切不可见字符统一归一化。

**记录依据**　转义星号可能可见，强调标记则不可见。删掉全部空格或控制符会混淆不同文本，甚至改变阅读顺序。

**证据**　[`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`tests/source-mapping.test.ts:23-107`](tests/source-mapping.test.ts#L23-L107) · [`U32`](#record-u32) · [`MAP-10`](#map-10)

<a id="map-18"></a>

### MAP-18 · 撤下遇到标记就另查终点的方案

`OLD` `D` 早期方案遇到格式标记中断字面匹配，就再查一次终点像素。现行路径只定位起点，再通过解析后的源码投影整个选区。无法确定时报告失败，不猜附近的重复子串。

**记录依据**　字形旁的光标可能落入空白或下一个字形。粗体和普通文本应按同一规则匹配。

**后续决定**　[`MAP-08`](#map-08) · [`MAP-10`](#map-10)

**证据**　[`client/TypstFilePane.tsx:136-213`](client/TypstFilePane.tsx#L136-L213) · [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`U32`](#record-u32)

<a id="map-19"></a>

### MAP-19 · 撤回本地从右向左文字修正

`OLD` `D` 前身撤掉一次性的文字重排和坐标修正。保留原断言，让上游 PDF.js 渲染故障继续可见。该决定限于当次故障。直接依赖仍保留，工具链后来另行升级。

**记录依据**　针对某个字体或连字的做法可能损害其他文本。降低预期范围的精度会掩盖误引。

**后续决定**　[`MAP-14`](#map-14) · [`MAP-16`](#map-16)

**证据**　[`client/TypstFilePane.tsx:136-213`](client/TypstFilePane.tsx#L136-L213) · [`package.json:46-59`](package.json#L46-L59) · [`e554840`](#git-e554840) · [`U33`](#record-u33)

<a id="map-20"></a>

### MAP-20 · 区分行跳转与词级高亮

`OLD` `D` 前身对两类跳转都将起始行滚至顶部并短暂标记整行。只有精确引用保留词级高亮，普通 `#L` 跳转清除它。浏览器实测可定位多个重复词中的第二个。后来原生 Code 替代了该自绘面板。

**记录依据**　新跳转后仍高亮旧词会指错原文。改用原生控件简化展示和复制，代价是撤下自绘列级标记。

**后续决定**　[`MAP-01`](#map-01) · [`MAP-21`](#map-21)

**证据**　[`client/index.tsx:84-125`](client/index.tsx#L84-L125) · [`client/typst-quote-link.ts:15-58`](client/typst-quote-link.ts#L15-L58) · [`U34`](#record-u34) · [`MAP-12`](#map-12)

<a id="map-21"></a>

### MAP-21 · 区分精确元数据与可见选区

`GAP` `D` 现有消息解析能还原范围。点击委托到起始行，着色层标示语法词元。当前代码和范围测试无法证实原生面板能持续高亮引用词并在普通跳转时清除。

**记录依据**　此前的词级交互有独立验收条件。Markdown 保留范围只满足传输要求。

**证据**　[`client/index.tsx:84-125`](client/index.tsx#L84-L125) · [`client/typst-highlight.ts:1-37`](client/typst-highlight.ts#L1-L37) · [`client/typst-quote-link.ts:15-58`](client/typst-quote-link.ts#L15-L58) · [`tests/source-mapping.test.ts:12-21`](tests/source-mapping.test.ts#L12-L21) · [`U34`](#record-u34) · [`MAP-20`](#map-20)

<a id="map-22"></a>

### MAP-22 · 保留 PDF 选区，放弃嵌入另一套预览

`OLD` `D` 前身评估过用 Tinymist 浏览器预览代替可选文字的 PDF。保留 Tinymist 负责编译和点定位。引用使用 PDF 视图、字形内部的单一锚点和解析后的源码。

**记录依据**　试验中矢量字形与浏览器文字层在词内可能错位。只支持按行跳转的查看器无法提供编辑流程需要的精确引用。

**后续决定**　[`MAP-08`](#map-08) · [`MAP-14`](#map-14)

**证据**　[`U45`](#record-u45) · [`client/TypstFilePane.tsx:41-81`](client/TypstFilePane.tsx#L41-L81) · [`client/TypstFilePane.tsx:266-345`](client/TypstFilePane.tsx#L266-L345) · [`src/tinymist-preview.ts:25-33`](src/tinymist-preview.ts#L25-L33)

<a id="sec-doc"></a>

## 8. Word 与通用批注

[目录](#coverage) · [English](decisions.md#sec-doc)

<a id="doc-01"></a>

### DOC-01 · 共用草稿批注交互

`NOW` `D` PDF、Word 和图像共用可选批注框和箭头。提交只进入当前草稿，消息由用户另发。处理 Enter 时避开输入法组字，提供可访问标签和报错，忙时禁用箭头。

**记录依据**　统一操作让用户能在发送前检查备注和附件。

**证据**　[`client/QuoteComment.tsx:4-30`](client/QuoteComment.tsx#L4-L30) · [`client/typst.css:102-152`](client/typst.css#L102-L152) · [`client/TypstFilePane.tsx:381-395`](client/TypstFilePane.tsx#L381-L395) · [`client/word-quote.tsx:208-224`](client/word-quote.tsx#L208-L224) · [`README.md:36-43`](README.md#L36-L43) · [`U09`](#record-u09)

<a id="doc-02"></a>

### DOC-02 · 扩展现有 Office 预览

`NOW` `D` 通过会话输入覆盖层接入。只接受本会话原生 Office 预览中的 `.docx`，且非空选区两端须在该预览的 PDF 文字层中。松手后取最终选区。在查看器内重新拖动时保留未送出的备注。

**记录依据**　原生查看器已提供分页和选择。引用针对当前显示文档。

**证据**　[`client/word-quote.tsx:7-49`](client/word-quote.tsx#L7-L49) · [`client/word-quote.tsx:90-132`](client/word-quote.tsx#L90-L132) · [`client/word-quote.tsx:228-232`](client/word-quote.tsx#L228-L232) · [`README.md:36-43`](README.md#L36-L43) · [`U09`](#record-u09)

<a id="doc-03"></a>

### DOC-03 · 按页码和边界定位 Word 文字

`NOW` `I` 把跨页选择拆成逐页文字范围。将字形矩形裁到页内，报告从一开始的页码和相对左上角、保留一位小数的横纵百分比边界。插入路径、选文及可选备注。所有保留页都须仍可量测。操作不会写回 DOCX 或提供源码偏移。

**推断理由**　重复文字需要页内位置，容器矩形可能覆盖整页。

**证据**　[`client/word-quote.tsx:29-81`](client/word-quote.tsx#L29-L81) · [`client/word-quote.tsx:212-222`](client/word-quote.tsx#L212-L222) · [`README.md:38-43`](README.md#L38-L43)

<a id="doc-04"></a>

### DOC-04 · 焦点转移后保留选区

`NOW` `I` 聚焦输入框时不滚动，按页文字层绘制不接收点击的高亮，批注框锚定滚动区内首个可见矩形。滚动、缩放或 DOM 变化时重算，丢弃已脱离的选区。框外右击或非组字时按 Escape 收起。

**推断理由**　打字时浏览器高亮可能消失，Office 缩放和翻页时可能替换页面节点。

**证据**　[`client/word-quote.tsx:134-210`](client/word-quote.tsx#L134-L210) · [`client/typst.css:97-101`](client/typst.css#L97-L101) · [`client/typst.css:183-185`](client/typst.css#L183-L185)

<a id="doc-05"></a>

### DOC-05 · 让引用摘要保持简洁

`NOW` `D` 将显示标签和载荷分开，备注放在详情字段中。对 0.2.2-rc.2 风格的原生结构，仅在只有标签且未截断时抑制重复浮层。保留溢出展示和前一个悬浮卡片的离开事件。

**记录依据**　宿主会给短标签显示重复浮层。细化 DOM 条件后，其他引用仍沿用原生行为。

**证据**　[`client/index.tsx:52-83`](client/index.tsx#L52-L83) · [`client/typst.css:154-171`](client/typst.css#L154-L171) · [`client/TypstFilePane.tsx:496-502`](client/TypstFilePane.tsx#L496-L502) · [`client/word-quote.tsx:219-222`](client/word-quote.tsx#L219-L222)

<a id="doc-06"></a>

### DOC-06 · 明确 Word 复测边界

`OPEN` `D` 早期 Web 验收覆盖重复文字的第二处、跨页引用及 Typst 回归。后续焦点和高亮调整有代码及构建记录。中断的交互复测仍未完成。

**记录依据**　改动前的交互验收不能证明之后的焦点修复。

**证据**　[`client/word-quote.tsx:180-206`](client/word-quote.tsx#L180-L206) · [`README.md:36-43`](README.md#L36-L43) · [`U09`](#record-u09)

<a id="doc-07"></a>

### DOC-07 · 保留普通聊天的原生 Quote

`HOST` `D` 聊天选文由原生 Quote 动作加入引用。文档预览选中后可直接出现可选批注框。只有点击箭头或按 Enter 确认才加入草稿。两者均不自动发送消息。

**记录依据**　普通引用无需填写备注。预览每次再点 Quote 会拖慢批注，而一选中就插入会妨碍阅读和复制。

**证据**　[`client/index.tsx:84-102`](client/index.tsx#L84-L102) · [`client/QuoteComment.tsx:4-27`](client/QuoteComment.tsx#L4-L27) · [`U08`](#record-u08) · [`U35`](#record-u35) · [`27beddc`](#git-27beddc)

<a id="doc-08"></a>

### DOC-08 · 移动 Typst 选区时保留备注

`NOW` `D` 等待非空白选区。换到另一个有效选区时取消先前定位，并保留未提交备注。非组字时按 Escape 或在控件外右击可收起。历史 PDF 验收改选第二处重复语句时备注仍保留。

**记录依据**　读者可以修正目标，无需重写备注。明确收起会清除草稿备注及该预览内的选区。

**证据**　[`client/TypstFilePane.tsx:112-165`](client/TypstFilePane.tsx#L112-L165) · [`client/TypstFilePane.tsx:215-263`](client/TypstFilePane.tsx#L215-L263) · [`client/TypstFilePane.tsx:381-395`](client/TypstFilePane.tsx#L381-L395) · [`client/QuoteComment.tsx:4-26`](client/QuoteComment.tsx#L4-L26) · [`U35`](#record-u35)

<a id="doc-09"></a>

### DOC-09 · 记录早期优先复制行为

`OLD` `D` 早期 Typst 交互显示可选备注而不移动焦点。记录称可以直接 ⌘C，明确确认后才插入。后来又提出让 Word 和 Typst 都能直接打字。当前提交中的面板已有显式聚焦。

**记录依据**　复制和批注都从拖选开始。立即聚焦便于直接输入，早期策略则让原选区可直接复制。

**后续决定**　[`DOC-04`](#doc-04) · [`DOC-11`](#doc-11)

**证据**　[`client/QuoteComment.tsx:4-16`](client/QuoteComment.tsx#L4-L16) · [`client/TypstFilePane.tsx:107-110`](client/TypstFilePane.tsx#L107-L110) · [`client/TypstFilePane.tsx:393-394`](client/TypstFilePane.tsx#L393-L394) · [`client/word-quote.tsx:180-185`](client/word-quote.tsx#L180-L185) · [`U35`](#record-u35) · [`U36`](#record-u36) · [`27beddc`](#git-27beddc)

<a id="doc-10"></a>

### DOC-10 · 不按位置猜测 Word 中的原图

`GAP` `D` Typst 对部分图像调用能核验来源。Word 根据页码和几何信息确定文字。尚无对应的 Word 原图解析器，在能可靠确认身份前保留此缺口。

**记录依据**　预览可能压平嵌入内容，不能为统一手势而打开另一张图。

**证据**　[`client/word-quote.tsx:102-132`](client/word-quote.tsx#L102-L132) · [`client/word-quote.tsx:208-232`](client/word-quote.tsx#L208-L232) · [`client/TypstFilePane.tsx:347-374`](client/TypstFilePane.tsx#L347-L374) · [`U36`](#record-u36) · [`MAP-13`](#map-13)

<a id="doc-11"></a>

### DOC-11 · 核实实际焦点后再判断 ⌘C

`GAP` `D` Typst 子组件传入 `autoFocus={false}`，父组件却在每次有效选区变化时通过布局副作用主动聚焦输入框且不滚动。Word 也主动聚焦。焦点移走后绘制的高亮仍可能留着。当前是否不抢焦点且可立即 ⌘C 需要重新实测。原生 Code 复制属于另一操作。

**记录依据**　历史复制记录和子组件属性都无法抵消父组件的实际调用。键盘焦点、可见高亮及剪贴板内容须分别核查。

**证据**　[`client/TypstFilePane.tsx:107-110`](client/TypstFilePane.tsx#L107-L110) · [`client/TypstFilePane.tsx:381-395`](client/TypstFilePane.tsx#L381-L395) · [`client/QuoteComment.tsx:4-17`](client/QuoteComment.tsx#L4-L17) · [`client/word-quote.tsx:180-185`](client/word-quote.tsx#L180-L185) · [`README.md:24-30`](README.md#L24-L30) · [`U35`](#record-u35) · [`U36`](#record-u36) · [`27beddc`](#git-27beddc)

<a id="doc-12"></a>

### DOC-12 · 移除 PDF 选区额外的 Quote text 步骤

`OLD` `D` 抽取时的查看器监听选区变更，读者还要点击 Quote text 才能写备注。后来改为等选区稳定后直接显示共用表单。箭头确认插入，确认本身不会发送对话轮次。

**记录依据**　拖动过程中会出现临时范围。明确选择后再点一次会拖慢每条批注，而不确认就插入会加入无关内容。

**后续决定**　[`DOC-07`](#doc-07) · [`DOC-08`](#doc-08)

**证据**　[`2373b3c`](#git-2373b3c) · [`27beddc`](#git-27beddc) · [`client/TypstFilePane.tsx:135-195`](client/TypstFilePane.tsx#L135-L195) · [`client/QuoteComment.tsx:4-28`](client/QuoteComment.tsx#L4-L28) · [`U35`](#record-u35)

<a id="doc-13"></a>

### DOC-13 · 审阅面板不直接改稿

`RULE` `D` 使用原生侧栏预览、批注和草稿引用审阅文稿。不为直接编辑或接受、拒绝修订而引入 `better-sidebar` 或 SuperDoc。通过对话提出修改，再查看结果文件。此约束限于 Science 文档预览。Notebook 执行、成果改名及编程写回 Typst 另有控制。

**记录依据**　再加一套编辑器会重复原生导航，增加兼容负担。其他宿主插件仍可提供各自的编辑器。

**证据**　[`U46`](#record-u46) · [`client/index.tsx:103-125`](client/index.tsx#L103-L125) · [`client/word-quote.tsx:208-232`](client/word-quote.tsx#L208-L232) · [`package.json:46-72`](package.json#L46-L72) · [`TYP-03`](#typ-03) · [`NBK-03`](#nbk-03)

<a id="doc-14"></a>

### DOC-14 · 区分 Word 修订记录与页面选区

`GAP` `I` 包外 `jubarte-docx` 试验能在不改变样本的情况下查看已有批注和修订。当前插件引用渲染后的选区，尚无相应的批注线程或修订读取功能。该试验只提供可行性依据。

**推断理由**　既有讨论及改稿史与新建的页面批注含义不同。仅有渲染页面无法还原讨论或确定作者。

**证据**　[`U47`](#record-u47) · [`client/word-quote.tsx:7-81`](client/word-quote.tsx#L7-L81) · [`client/word-quote.tsx:208-232`](client/word-quote.tsx#L208-L232) · [`package.json:46-72`](package.json#L46-L72) · [`DOC-02`](#doc-02)

<a id="sec-fig"></a>

## 9. 图像内嵌来源链接

[目录](#coverage) · [English](decisions.md#sec-fig)

<a id="fig-01"></a>

### FIG-01 · 记录实际使用的输入

`RULE` `D` 提示要求在图旁另存清单，记录脚本、每项已知输入的路径和实际字节的 SHA-256。项目内用相对路径，远端保留原始位置，未知项标为 Unverified。原始照片记录文件及散列。可行时在 PNG 写入 `dsh-input-sources` JSON。

**记录依据**　文件名、网址或后续运行都无法证明当时用了哪份输入。原始照片也可能没有生成脚本。

**证据**　[`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`tests/figure-annotation.test.ts:248-254`](tests/figure-annotation.test.ts#L248-L254) · [`README.md:136-139`](README.md#L136-L139) · [`U06`](#record-u06)

<a id="fig-02"></a>

### FIG-02 · 限制脚本标记

`NOW` `I` 只接受唯一可解码的工作区相对 Python 或 R 脚本路径，去除首尾空白和前导 `./` 后最长 1,024 字符。排除空段、点、上级目录、反斜杠、冒号及控制字符。可选独立散列必须是唯一的小写 64 位十六进制值。

**推断理由**　不可信元数据不能产生歧义路径，单凭标记也不能证明来源。

**证据**　[`src/figure-source.ts:1-13`](src/figure-source.ts#L1-L13) · [`src/figure-source.ts:63-98`](src/figure-source.ts#L63-L98) · [`tests/figure-annotation.test.ts:13-30`](tests/figure-annotation.test.ts#L13-L30)

<a id="fig-03"></a>

### FIG-03 · 替换元数据时不重绘

`NOW` `I` PNG 遍历完整块列表，核验标记块 CRC，路径块最多 16,384 字节。在 IEND 前替换两个已知文本键。SVG 用转义的注释标记，对连字符编码并移除旧标记。损坏或重复的证据不给出可信路径。

**推断理由**　在保留画面和无关数据块的同时允许更正链接。写入标记会改变文件字节。

**证据**　[`src/figure-source.ts:22-61`](src/figure-source.ts#L22-L61) · [`src/figure-source.ts:70-98`](src/figure-source.ts#L70-L98) · [`src/figure-source.ts:100-121`](src/figure-source.ts#L100-L121) · [`tests/figure-annotation.test.ts:13-30`](tests/figure-annotation.test.ts#L13-L30)

<a id="fig-04"></a>

### FIG-04 · 提供只登记路径的命令

`NOW` `D` `dsh-figure-source` 仅传 PNG 或 SVG 时读取并打印链接。没有链接退出码为 1，用法错误为 2。传入脚本后通过同目录独占临时文件和改名替换原件。命令不提供运行散列，重写会替换原有标记。

**记录依据**　已有图可以知道脚本路径，却没有证据说明当时执行了哪个脚本版本。

**证据**　[`tools/figure-source.mjs:7-28`](tools/figure-source.mjs#L7-L28) · [`package.json:93-96`](package.json#L93-L96) · [`README.md:102-106`](README.md#L102-L106)

<a id="fig-05"></a>

### FIG-05 · 区分提示要求的清单与已核验的运行

`GAP` `I` 图片查看器读取脚本路径。虽有散列读取函数，此路径没有强制完整输入清单，也未据此核实运行。显式发布可记录指定文件。重新编码可能丢失内嵌链接。通用 Word、TeX 文档侧持久化以及 DVC 或插图服务均不在此路径。

**推断理由**　更强的来源结论需要产生该成果的执行记录或独立采集的证据。

**证据**　[`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`client/image.tsx:14-18`](client/image.tsx#L14-L18) · [`src/figure-source.ts:89-103`](src/figure-source.ts#L89-L103) · [`src/research-tools.ts:26-34`](src/research-tools.ts#L26-L34) · [`README.md:136-139`](README.md#L136-L139) · [`U06`](#record-u06)

<a id="sec-pin"></a>

## 10. 点批注与附件

[目录](#coverage) · [English](decisions.md#sec-pin)

<a id="pin-01"></a>

### PIN-01 · 撤下两张带标记附件的方案

`OLD` `D` 早期 Annotate → Quote This 先放入编号图，再放带文字的图，空备注时省去重复图。后来改为直接点选，只附一张干净图片并另带文字。两个流程都由用户手动发送。

**记录依据**　关键信息是准确的图、位置和要求。绘到像素上的标记可能遮挡证据，第二张图也重复内容。

**后续决定**　[`PIN-04`](#pin-04) · [`PIN-07`](#pin-07)

**证据**　[`U07`](#record-u07) · [`U08`](#record-u08) · [`README.md:108-118`](README.md#L108-L118) · [`client/image-quote.ts:26-43`](client/image-quote.ts#L26-L43)

<a id="pin-02"></a>

### PIN-02 · 扩展大图和侧栏

`HOST` `D` 在所属侧栏或成果视图中，用无修饰键的主键点击已加载图片。原生用户与助手图库只接管来自放大浮层的点击，原样转交图库参数，保留缩略图原操作。

**记录依据**　观察到的原生 Quote 处理选中文字。图像需要选点，同时要保留聊天图库导航。

**证据**　[`client/image.tsx:237-283`](client/image.tsx#L237-L283) · [`README.md:108-112`](README.md#L108-L112) · [`U08`](#record-u08) · [`U12`](#record-u12)

<a id="pin-03"></a>

### PIN-03 · 以图片本身为坐标系

`NOW` `I` 以图像实际边界的左上角为原点归一化，拒绝零尺寸或越界点。显示单个编号标记和受可视区约束的邻近批注框。滚动或缩放时更新位置，离屏后隐藏标记。

**推断理由**　面板留白和缩放不应改变目标位置。覆盖层不会改变底图。

**证据**　[`client/image-quote.ts:5-11`](client/image-quote.ts#L5-L11) · [`client/image.tsx:52-62`](client/image.tsx#L52-L62) · [`client/image.tsx:130-148`](client/image.tsx#L130-L148) · [`client/typst.css:173-181`](client/typst.css#L173-L181) · [`tests/figure-annotation.test.ts:54-73`](tests/figure-annotation.test.ts#L54-L73)

<a id="pin-04"></a>

### PIN-04 · 草稿中只保留一个可移动的点

`NOW` `D` 各查看器协调为同时只开一个批注框。再点同一图和来源时移动点并保留文字。切换图片重置备注。框外右击或 Escape 关闭。仅打开期间监听移除、可见性和来源变化。

**记录依据**　移动点应保留输入，换图时不能带入旧指令。

**证据**　[`client/image.tsx:31-105`](client/image.tsx#L31-L105) · [`README.md:108-112`](README.md#L108-L112) · [`U08`](#record-u08)

<a id="pin-05"></a>

### PIN-05 · 不解析界面标签来猜文件名

`NOW` `I` 去掉查询与片段，逐段解码会话资源路径后取文件名。图库采用唯一图片或通过附件缓存唯一匹配的地址。保留文件名里真实存在的多语言预览前缀。歧义时用通用名称。

**推断理由**　两份附件可能共用地址却名称不同，翻译过的标签不能可靠标识文件。

**证据**　[`client/artifact-open.ts:1-29`](client/artifact-open.ts#L1-L29) · [`tests/figure-annotation.test.ts:32-51`](tests/figure-annotation.test.ts#L32-L51) · [`client/image.tsx:247-256`](client/image.tsx#L247-L256) · [`client/image.tsx:268-276`](client/image.tsx#L268-L276)

<a id="pin-06"></a>

### PIN-06 · 先校验原始字节再转换

`NOW` `I` 仅读取 blob、data 或同源预览。转换前读取内嵌来源，并在 Web Crypto 可用时对显示字节求散列。只有 UUID 格式正确且预期散列一致才沿用归档 UUID，否则用字节散列，无法计算时省去身份。仅对匹配版本注明已有记录单元。

**推断理由**　同名或过期 DOM 元数据不能验明图片。转出的 PNG 会产生不同散列。

**证据**　[`client/artifact-open.ts:31-45`](client/artifact-open.ts#L31-L45) · [`client/image.tsx:15-29`](client/image.tsx#L15-L29) · [`client/image.tsx:107-128`](client/image.tsx#L107-L128) · [`tests/figure-annotation.test.ts:87-92`](tests/figure-annotation.test.ts#L87-L92)

<a id="pin-07"></a>

### PIN-07 · 可直接附加的图保留字节，其他只转换一次

`NOW` `D` PNG、JPEG、WebP、GIF 保留字节并规范化扩展名。SVG 等其他预览仅渲染成一张不带标记或文字的干净 PNG。保持比例、不放大，最长边限 2,048 像素。画布或编码失败时提示错误。

**记录依据**　DSH 图像附件接口只支持有限媒体类型。此回退仅用于聊天附件。

**证据**　[`client/image-quote.ts:26-43`](client/image-quote.ts#L26-L43) · [`tests/figure-annotation.test.ts:123-144`](tests/figure-annotation.test.ts#L123-L144) · [`README.md:112-118`](README.md#L112-L118) · [`U08`](#record-u08)

<a id="pin-08"></a>

### PIN-08 · 回滚不完整的草稿操作

`NOW` `I` 一次只准备一个引用。异步结束后重查代次、来源和挂载状态。恰好创建一份 DSH 草稿附件，添加后再插入引用。失败时释放未用草稿。插入引用失败则撤回已加附件，撤回成功后释放。

**推断理由**　避免输入框忙、点位被关闭或图像已变时给下一条消息留下无关附件。

**证据**　[`client/image-quote.ts:45-78`](client/image-quote.ts#L45-L78) · [`client/image.tsx:107-127`](client/image.tsx#L107-L127) · [`tests/figure-annotation.test.ts:94-121`](tests/figure-annotation.test.ts#L94-L121)

<a id="pin-09"></a>

### PIN-09 · 暂缓按模型上下文去重

`OPEN` `D` 每次新图像引用都放入一张干净图。曾讨论仅在实际模型请求已含同版图时只发引用。预览层没有执行这项优化，仍需支持图片的模型连接。

**记录依据**　上下文压缩或图片数量限制可能移除界面仍可见的图片。只有组装请求时才知道哪些图仍在其中。

**证据**　[`client/image-quote.ts:56-76`](client/image-quote.ts#L56-L76) · [`README.md:118-127`](README.md#L118-L127) · [`U08`](#record-u08)

<a id="sec-ref"></a>

## 11. 引用身份与消息呈现

[目录](#coverage) · [English](decisions.md#sec-ref)

<a id="ref-01"></a>

### REF-01 · 废弃带前缀及宽松的版本键

`OLD` `D` 早期生成 `dshv_` 标识，将导入版本散列为本地键，并接受宽松引用标记。现对存储版本使用规范 UUID 校验，保留来源 UUID。`sha256:` 加 64 位小写十六进制数另表示附件身份。

**记录依据**　用户明确反对改写 Claude 标识。精确导入及往返链接需要保留身份。

**后续决定**　[`REF-03`](#ref-03) · [`ART-02`](#art-02)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/artifact-reference.ts:43-78`](src/artifact-reference.ts#L43-L78) · [`tests/figure-annotation.test.ts:162-168`](tests/figure-annotation.test.ts#L162-L168) · [`U11`](#record-u11)

<a id="ref-02"></a>

### REF-02 · 共用一种批注交换格式

`NOW` `D` 以 `Open artifacts` 块表示文件名、可选版本、MIME 类型、可选环境与覆盖图，再列带编号的左上角百分比和备注。输出保留一位小数，备注用 JSON 转义，有身份时另附行内版本标记。优先链接脚本，其次注明有记录单元，否则报告来源缺失。

**记录依据**　新建和迁移的引用可共用解析器，模型同时收到准确对象与可读要求。

**证据**　[`src/artifact-reference.ts:23-57`](src/artifact-reference.ts#L23-L57) · [`src/artifact-reference.ts:81-103`](src/artifact-reference.ts#L81-L103) · [`client/image-quote.ts:13-24`](client/image-quote.ts#L13-L24) · [`tests/figure-annotation.test.ts:63-80`](tests/figure-annotation.test.ts#L63-L80) · [`U10`](#record-u10)

<a id="ref-03"></a>

### REF-03 · 只识别格式完整的引用

`NOW` `I` 识别捕获块及其原生引用块形式。接受圈号 1 至 20 或正整数编号、范围内百分比及旧记录中的字面引号。拒绝重复编号、形似批注的损坏后缀、无效 UUID 变体、占位标记及无效覆盖图。行内标记无效时继续查找后续有效项。

**推断理由**　普通文本或损坏输入不应抢占宿主文本渲染或改变点击目标。

**证据**　[`src/artifact-reference.ts:68-79`](src/artifact-reference.ts#L68-L79) · [`src/artifact-reference.ts:92-157`](src/artifact-reference.ts#L92-L157) · [`tests/figure-annotation.test.ts:162-205`](tests/figure-annotation.test.ts#L162-L205)

<a id="ref-04"></a>

### REF-04 · 区分候选附件和核验原件

`NOW` `D` 仅在同一消息内出现唯一相邻的具名文字与图片对、且该名称只有一条相符版本声明时认定候选。覆盖图独立处理。保留原块位置，须再用保存版本的 SHA-256 核验字节。

**记录依据**　参考端曾把带标记的第一张附件标成原图名称。名称或顺序都不能证明身份。

**证据**　[`src/artifact-reference.ts:169-216`](src/artifact-reference.ts#L169-L216) · [`tests/figure-annotation.test.ts:147-184`](tests/figure-annotation.test.ts#L147-L184) · [`README.md:120-126`](README.md#L120-L126) · [`U07`](#record-u07) · [`U10`](#record-u10)

<a id="ref-05"></a>

### REF-05 · 聊天标题与传输内容分开

`NOW` `I` QuotePreview 显示可读标题或脚本及批注。载荷中保留真实附件名。只有原生引用中的标记与块内版本吻合且来源尾注可识别时才一同收起。其余后续文字及独立链接保留。

**推断理由**　已引用的图片本身有缩略图。吞掉不相关的标记会隐藏另一版本的证据。

**证据**　[`client/image-quote.ts:69-72`](client/image-quote.ts#L69-L72) · [`client/image.tsx:196-210`](client/image.tsx#L196-L210) · [`src/artifact-reference.ts:159-167`](src/artifact-reference.ts#L159-L167) · [`tests/figure-annotation.test.ts:112-121`](tests/figure-annotation.test.ts#L112-L121) · [`tests/figure-annotation.test.ts:186-205`](tests/figure-annotation.test.ts#L186-L205)

<a id="ref-06"></a>

### REF-06 · 只重开已加载的准确附件

`NOW` `I` 按会话登记已挂载图库，卸载即移除。散列引用必须匹配 DSH 附件标识，再读取并重算散列。核实后用原生缩略图，释放时撤销地址，缺失或变化则报告。原件缺失时不可用转换预览冒充。

**推断理由**　此路径不依赖全局文件名搜索或外部图片库。同名文件可能属于不同版本。

**证据**　[`client/image.tsx:164-195`](client/image.tsx#L164-L195) · [`client/image.tsx:219-235`](client/image.tsx#L219-L235) · [`client/artifact-open.ts:31-49`](client/artifact-open.ts#L31-L49) · [`tests/figure-annotation.test.ts:208-213`](tests/figure-annotation.test.ts#L208-L213) · [`README.md:129-134`](README.md#L129-L134)

<a id="ref-07"></a>

### REF-07 · 保留聊天原生可点缩略图

`NOW` `D` 保存的 PNG、JPEG 和 WebP 成果把指定版本图片交给 `conversation.images.content` 的缩略图模式。主键点击时尽可能打开该版。其他文件使用带标题的成果操作。查找失败展示不可用状态。聊天中移除额外的 Open figure 操作。只读导入记录仍有 Open exact version 控件。

**记录依据**　用户否决了两端原流程均没有的聊天入口。只读记录有不同的导航场景。

**证据**　[`client/image.tsx:201-235`](client/image.tsx#L201-L235) · [`client/research.tsx:672-691`](client/research.tsx#L672-L691) · [`client/research.tsx:757-765`](client/research.tsx#L757-L765) · [`client/research.tsx:109-124`](client/research.tsx#L109-L124) · [`U12`](#record-u12)

<a id="ref-08"></a>

### REF-08 · 同一轮的成果去重

`NOW` `I` 按轮内顺序从助手文本与成功的 Python、R 或发布元数据提取有效 UUID。用集合让每个准确版本在轮尾只出现一次，包括导入的助手引用。同名不同版仍分别保留。

**推断理由**　工具和回复可能同时引用一张图。轮内去重不能合并后续版本。

**证据**　[`client/research-navigation.ts:29-53`](client/research-navigation.ts#L29-L53) · [`tests/research-navigation.test.ts:40-49`](tests/research-navigation.test.ts#L40-L49) · [`src/kernel-tools.ts:223`](src/kernel-tools.ts#L223) · [`src/research-tools.ts:43`](src/research-tools.ts#L43) · [`client/research.tsx:757-765`](client/research.tsx#L757-L765)

<a id="ref-09"></a>

### REF-09 · 普通界面隐藏技术键

`NOW` `I` 模型与归档载荷保留精确标识。受支持的展示文本用 Figure 替换已识别标记和独立 UUID，工具折叠内容去掉自动追加的环境与成果尾部，展示标题、版本标签和原生检查控件。保留斜率 4.000 等普通数值。显式散列、源码、原始证据及下载仍可检查。

**推断理由**　不透明标识影响日常阅读。这是显示格式化，无法保证任意代码或原始数据中的标识全部隐藏。

**证据**　[`src/artifact-reference.ts:59-66`](src/artifact-reference.ts#L59-L66) · [`client/research.tsx:56-79`](client/research.tsx#L56-L79) · [`client/research.tsx:109-144`](client/research.tsx#L109-L144) · [`client/research.tsx:162-174`](client/research.tsx#L162-L174) · [`tests/figure-annotation.test.ts:82-85`](tests/figure-annotation.test.ts#L82-L85) · [`src/plugin.ts:25-26`](src/plugin.ts#L25-L26)

<a id="ref-10"></a>

### REF-10 · 撤下手写 UUID 语法

`OLD` `D` 一份草案只按小写十六进制分组和连字符的形状识别。链接候选改用 Zod 的 UUID 模式，模式校验边界用 `z.uuid()`。附件摘要仍单独校验。非法变体可能出现在有效标记之前，因此遇到无效候选要继续查找。

**记录依据**　用户要求复用现成 UUID 实现。只看外形会放过无效变体。回归夹具保护原图和批注覆盖图，并确保随后出现的有效链接仍可访问。

**后续决定**　[`REF-03`](#ref-03) · [`ART-02`](#art-02)

**证据**　[`U15`](#record-u15) · [`U54`](#record-u54) · [`src/artifact-reference.ts:43-78`](src/artifact-reference.ts#L43-L78) · [`src/claim-review.ts:12-14`](src/claim-review.ts#L12-L14) · [`src/conversation-import.ts:26`](src/conversation-import.ts#L26) · [`tests/figure-annotation.test.ts:162-168`](tests/figure-annotation.test.ts#L162-L168) · [`d4ca5bd`](#git-d4ca5bd)

<a id="ref-11"></a>

### REF-11 · 取代聊天中带短标识的成果按钮

`OLD` `D` 中间方案在轮尾显示 `Artifact` 加标识前 8 位，导入记录操作也附上 8 位后缀。准确目标保留在点击处理逻辑中。聊天用原生图片缩略图，记录操作去掉后缀，保留逐轮去重。

**记录依据**　短键仍会暴露技术标识，也难以凭外观辨认。已有的结果图片能让用户直接识别目标。其他位置残留的回退标签另有记录。

**后续决定**　[`REF-07`](#ref-07) · [`REF-08`](#ref-08) · [`REF-09`](#ref-09) · [`LIB-17`](#lib-17)

**证据**　[`U56`](#record-u56) · [`U12`](#record-u12) · [`client/research.tsx:109-124`](client/research.tsx#L109-L124) · [`client/research.tsx:672-691`](client/research.tsx#L672-L691) · [`client/research.tsx:757-765`](client/research.tsx#L757-L765) · [`client/research-navigation.ts:29-53`](client/research-navigation.ts#L29-L53)

<a id="sec-mig"></a>

## 12. 桌面引导与可续传迁移

[目录](#coverage) · [English](decisions.md#sec-mig)

<a id="mig-01"></a>

### MIG-01 · 把可选介绍移到原生引导之后

`OLD` `D` HEAD 将设置引导排在 −50。工作区在使用插槽的宿主中改为 100，位于原生欢迎 −100 和凭据步骤 0 之后。跳过或完成时记住状态。新版 Desktop 另有路径。

**记录依据**　用户看到导入提示早于原生设置完成。插槽顺序无法控制挂载于插槽之外的欢迎页。

**后续决定**　[`MIG-02`](#mig-02) · [`MIG-03`](#mig-03) · [`MIG-04`](#mig-04)

**证据**　[`d4ca5bd`](#git-d4ca5bd) · [`client/Import.tsx:152-186`](client/Import.tsx#L152-L186) · [`docs/science-baseline.md:18`](docs/science-baseline.md#L18) · [`U13`](#record-u13)

<a id="mig-02"></a>

### MIG-02 · 等全屏引导交还控制

`NOW` `D` 宿主有 `dshOnboarding` 时，把外壳覆盖层绑定至 `ui-settings-account`。完成或跳过后须处于 ready、步骤为 `done`，且根元素没有 `inert`。监听就绪与原生覆盖层状态，展示前复核，释放时取消。

**记录依据**　同时照顾首次启动和已有安装，无需重走或遮挡原生引导。

**证据**　[`client/Import.tsx:100-143`](client/Import.tsx#L100-L143) · [`client/Import.tsx:152-166`](client/Import.tsx#L152-L166) · [`tests/desktop-import-notice.test.tsx:47-53`](tests/desktop-import-notice.test.tsx#L47-L53) · [`U13`](#record-u13)

<a id="mig-03"></a>

### MIG-03 · 静默检查是否有可导入内容

`NOW` `D` 仅查询是否存在可见、符合条件且未导入的根会话。探测时忽略 includeHidden。数据库不存在、临时探测失败或本地存储不可用均不阻塞启动。没有结果不消耗提示机会。

**记录依据**　探测不应泄露标题，也不应导入、创建或挂接会话。

**证据**　[`client/Import.tsx:8-16`](client/Import.tsx#L8-L16) · [`client/Import.tsx:128-149`](client/Import.tsx#L128-L149) · [`src/conversation-import.ts:59-77`](src/conversation-import.ts#L59-L77) · [`tests/conversation-import.test.ts:272-291`](tests/conversation-import.test.ts#L272-L291) · [`tests/desktop-import-notice.test.tsx:55-81`](tests/desktop-import-notice.test.tsx#L55-L81) · [`U13`](#record-u13)

<a id="mig-04"></a>

### MIG-04 · 只提示一次，保留手动入口

`NOW` `D` 探测为真时先在本地存储写入 `dsh-science.import-intro`，再展示 15 秒原生中英文提示。选择导入才打开原对话框，暂不或超时回到空闲状态。Notebook → Imported 始终保留。标志按存储上下文生效，与旧引导共用。

**记录依据**　已有安装的提示应可选、不阻塞，不能自动迁移。

**证据**　[`client/Import.tsx:128-150`](client/Import.tsx#L128-L150) · [`client/Import.tsx:174-185`](client/Import.tsx#L174-L185) · [`tests/desktop-import-notice.test.tsx:62-81`](tests/desktop-import-notice.test.tsx#L62-L81) · [`README.md:17-22`](README.md#L17-L22) · [`U13`](#record-u13)

<a id="mig-05"></a>

### MIG-05 · 保留原生提示实测缺口

`OPEN` `D` 通知测试替代了钩子、表单、网络和本地存储，检查顺序、无结果、暂不、主动导入和避免重复。Desktop 首次启动、跳过及已有安装仍需分别实测。插槽式旧弹窗没有可导入性门槛。

**记录依据**　组件测试无法证明外壳实际时序或已安装宿主确实弹出通知。

**证据**　[`tests/desktop-import-notice.test.tsx:1-45`](tests/desktop-import-notice.test.tsx#L1-L45) · [`tests/desktop-import-notice.test.tsx:47-81`](tests/desktop-import-notice.test.tsx#L47-L81) · [`docs/science-baseline.md:18`](docs/science-baseline.md#L18) · [`U13`](#record-u13)

<a id="mig-06"></a>

### MIG-06 · 枚举明确的宿主本地来源

`NOW` `D` 只读打开宿主本地独立版 SQLite 目录，允许 `DSH_SCIENCE_CLAUDE_DIR` 覆盖来源。选择树中有消息或成果的根帧，按最近更新排序。手动请求包含隐藏根会话，展示会话类型。缺少宿主支持返回 501，数据库无法打开时可返回空列表。

**记录依据**　手动导入可纳入隐藏工作，无须启动时展示或依赖云账户。

**证据**　[`src/claude-import.ts:48-62`](src/claude-import.ts#L48-L62) · [`src/conversation-import.ts:52-69`](src/conversation-import.ts#L52-L69) · [`docs/science-baseline.md:18-20`](docs/science-baseline.md#L18-L20) · [`client/Import.tsx:8-16`](client/Import.tsx#L8-L16)

<a id="mig-07"></a>

### MIG-07 · 分批导入明确选择的会话

`NOW` `I` 要求已有工作区，仅在只有一个时预选，支持不区分大小写的标题搜索。全选覆盖全部未导入项，包括隐藏行。连续发送每批最多 50 个 UUID，请求内去重，同一处理器并发导入返回 409，根会话之间检查取消。

**推断理由**　明确选取对象和目的地，分批限制请求大小并支持进度与逐项结果。

**证据**　[`client/Import.tsx:19-90`](client/Import.tsx#L19-L90) · [`src/conversation-import.ts:26`](src/conversation-import.ts#L26) · [`src/conversation-import.ts:90-101`](src/conversation-import.ts#L90-L101) · [`src/plugin.ts:203-215`](src/plugin.ts#L203-L215)

<a id="mig-08"></a>

### MIG-08 · 报告部分结果并回到原生会话

`NOW` `D` 提示原始内容可能敏感，导入进行中不允许关闭。逐项报告可见消息、原始归档、版本、缺失文件或错误，限制可展示的错误类型。先刷新 DSH 会话再原生打开，导航失败时提示。

**记录依据**　用户需要知道复制了什么、缺少什么以及继续聊天何时可能把可见历史发给模型。

**证据**　[`client/Import.tsx:52-98`](client/Import.tsx#L52-L98) · [`src/conversation-import.ts:158-169`](src/conversation-import.ts#L158-L169) · [`docs/science-baseline.md:22-25`](docs/science-baseline.md#L22-L25)

<a id="mig-09"></a>

### MIG-09 · 取消会话前缀与旧格式读取

`OLD` `D` 早期通过临时便携导出导入，会话键带 `claude-`。中间方案识别旧前缀会话和旧归档。后续明确移除这些分支，只用原始根 UUID、标准 UUID 校验和现行存储。拟议迁移命令未进入已提交的包。另一次夹具转换也不代表支持升级。

**记录依据**　明确指示取代兼容方案。旧前缀记录不在当前去重范围内，可能需要另行处理。

**后续决定**　[`MIG-10`](#mig-10) · [`ARC-10`](#arc-10)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/conversation-import.ts:99-112`](src/conversation-import.ts#L99-L112) · [`src/artifact-reference.ts:44-52`](src/artifact-reference.ts#L44-L52) · [`U11`](#record-u11) · [`U14`](#record-u14) · [`U15`](#record-u15) · [`U53`](#record-u53) · [`ART-21`](#art-21)

<a id="mig-10"></a>

### MIG-10 · 按源根会话跨工作区去重

`NOW` `D` 已挂接至某注册工作区、已持久化、事件数未明确为零且没有待完成写入，目录才标为已导入。重试使用同一标识，工作区路径必须相符。导入完成后不再合并来源端的新编辑。匹配依据为键和宿主状态，不做内容合并。

**记录依据**　重新导入不能分叉已挂接会话，也不能悄然覆盖用户在 DSH 继续的工作。

**证据**　[`src/conversation-import.ts:68-88`](src/conversation-import.ts#L68-L88) · [`src/conversation-import.ts:102-129`](src/conversation-import.ts#L102-L129) · [`tests/conversation-import.test.ts:74-96`](tests/conversation-import.test.ts#L74-L96) · [`docs/science-baseline.md:20`](docs/science-baseline.md#L20)

<a id="mig-11"></a>

### MIG-11 · 只写入历史，不重放操作

`NOW` `D` 写入长度受限的标题、有序的轮次和步骤边界、尽量沿用原 UUID 的原生用户及助手消息，以及完成事件。提供方标为导入，模型沿用来源或记为未知。最后写入 Science 预设选择。导入本身不调用模型或历史工具。

**记录依据**　既往回复应留在历史中。只有选定 DSH 预设后新开的轮次才应锁定预设。

**证据**　[`src/conversation-import.ts:28-50`](src/conversation-import.ts#L28-L50) · [`src/claude-import.ts:91-116`](src/claude-import.ts#L91-L116) · [`tests/conversation-import.test.ts:198-230`](tests/conversation-import.test.ts#L198-L230) · [`docs/science-baseline.md:22`](docs/science-baseline.md#L22)

<a id="mig-12"></a>

### MIG-12 · 支持两种会话持久化接口

`NOW` `I` 先归档核验过的版本、图像引用和私有历史。创建原生会话前先将计划事件写入 `pending-import.json`。有 `sessionData` 时按序生成含时间的事件，创建、准备并刷盘。否则准备独立会话，通过 `sessionPersistence` 追加快照。两条路径都关闭写入句柄。

**推断理由**　不同代次宿主接口有差异，持久化的事件种子使进程重启后仍可恢复。

**证据**　[`src/conversation-import.ts:130-157`](src/conversation-import.ts#L130-L157) · [`src/research.ts:410-426`](src/research.ts#L410-L426) · [`tests/conversation-import.test.ts:27-75`](tests/conversation-import.test.ts#L27-L75)

<a id="mig-13"></a>

### MIG-13 · 只续写完全一致的事件前缀

`NOW` `D` 以写模式打开中断的已保存会话，对全部已有事件与种子等长前缀做深比较，仅追加缺失后缀。即使后缀为空也要刷盘。事件分叉、工作区变化或明确为空且无种子的会话均拒绝。

**记录依据**　失败可能只留下会话头、部分追加或一次未确认的刷盘。盲目重试会重复消息或破坏其他聊天。

**证据**　[`src/conversation-import.ts:108-128`](src/conversation-import.ts#L108-L128) · [`tests/conversation-import.test.ts:98-115`](tests/conversation-import.test.ts#L98-L115) · [`tests/conversation-import.test.ts:134-157`](tests/conversation-import.test.ts#L134-L157) · [`docs/science-baseline.md:27`](docs/science-baseline.md#L27)

<a id="mig-14"></a>

### MIG-14 · 区分写入恢复与重新挂接

`NOW` `I` 源目录不再列出时，仍可从手动列表恢复有待写记录且已保存的根会话。新写入完成后先清除种子再挂接。若只挂接失败且源仍在列表中，重试只挂接，不再写入。已有待写会话恢复时则在挂接后清除标记。

**推断理由**　持久化和工作区成员关系可能分别失败，恢复应复用各自已成功的步骤。

**证据**　[`src/conversation-import.ts:78-88`](src/conversation-import.ts#L78-L88) · [`src/conversation-import.ts:100-128`](src/conversation-import.ts#L100-L128) · [`src/conversation-import.ts:152-157`](src/conversation-import.ts#L152-L157) · [`tests/conversation-import.test.ts:74-96`](tests/conversation-import.test.ts#L74-L96) · [`tests/conversation-import.test.ts:117-146`](tests/conversation-import.test.ts#L117-L146) · [`docs/science-baseline.md:27`](docs/science-baseline.md#L27)

<a id="mig-15"></a>

### MIG-15 · 记录恢复与展示的剩余限制

`GAP` `I` 种子清除后，挂接重试仍会检查来源目录。备用恢复标题、部分散列错误及委派活动摘要可能含 UUID。它们仍是普通聊天展示规范的例外。

**推断理由**　备用文字直接拼接键值，活动视图展示归档字段。聊天内的遮蔽不会自动作用到这些路径。

**证据**　[`src/conversation-import.ts:83-86`](src/conversation-import.ts#L83-L86) · [`src/conversation-import.ts:104-110`](src/conversation-import.ts#L104-L110) · [`src/research.ts:82-89`](src/research.ts#L82-L89) · [`client/research.tsx:190-200`](client/research.tsx#L190-L200) · [`client/Import.tsx:75-88`](client/Import.tsx#L75-L88) · [`U12`](#record-u12)

<a id="mig-16"></a>

### MIG-16 · 拆开发现规则与旧导出筛选

`OLD` `I` 最初清单与基准提交都只列最近更新的 1,000 个可见智能体根会话，还要求根帧自身有消息。工作区已扩大范围，考虑整棵会话树和有成果的根会话。手动查看隐藏会话与启动探测分别处理。

**推断理由**　非智能体根会话、仅有委派工作或文件的会话可能连手动列表都进不了。自动提示隐藏记录又会违背可见性设置。

**后续决定**　[`MIG-03`](#mig-03) · [`MIG-06`](#mig-06)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/claude-import.ts:48-62`](src/claude-import.ts#L48-L62) · [`src/conversation-import.ts:52-78`](src/conversation-import.ts#L52-L78) · [`tests/conversation-import.test.ts:272-291`](tests/conversation-import.test.ts#L272-L291)

<a id="mig-17"></a>

### MIG-17 · 不再把记录存在等同于导入完成

`OLD` `I` 原先由派生会话键查到存储记录就标为已导入，重试也可能在挂接工作区之前直接返回。改为保留原 UUID、核查挂接并恢复未完成的写入，再判断导入完成。

**推断理由**　创建会话、持久化与挂接可能分别失败。仅有会话头不足以表明用户能看到完整可用的会话。

**后续决定**　[`MIG-10`](#mig-10) · [`MIG-13`](#mig-13) · [`MIG-14`](#mig-14)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/conversation-import.ts:68-88`](src/conversation-import.ts#L68-L88) · [`src/conversation-import.ts:108-128`](src/conversation-import.ts#L108-L128) · [`tests/conversation-import.test.ts:98-157`](tests/conversation-import.test.ts#L98-L157)

<a id="mig-18"></a>

### MIG-18 · 限定隐藏会话实测的结论

`RUN` `D` 适配记录列出独立版 0.1.76 及隔离 DSH Web 0.3.0-rc.3 构建 `4dc8703c334f03becd46d65654a70ca4303424be`。从 Notebook 打开合成隐藏会话后可见标题、可见聊天历史及 Science Mode。其图像下载与来源一致。真实追问、在续聊中定位旧批注和完整原生样式实跑仍待验证。

**记录依据**　手动选择可展示隐藏会话，启动提示则排除它们。这项结论仅涵盖手动路径，无法证明 Desktop 欢迎顺序、模型接手或内核恢复。

**证据**　[`docs/parity.md:55-60`](docs/parity.md#L55-L60) · [`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`README.md:17-22`](README.md#L17-L22) · [`tests/conversation-import.test.ts:167-245`](tests/conversation-import.test.ts#L167-L245) · [`U13`](#record-u13)

<a id="sec-arc"></a>

## 13. 私有归档与便携导入

[目录](#coverage) · [English](decisions.md#sec-arc)

<a id="arc-01"></a>

### ARC-01 · 区分续聊和便携转移

`NOW` `D` 直接导入创建可续聊的 DSH 会话，本地归档原始块，包含临时版本。便携导出选择一个会话的可见历史和非临时保存文件。便携导入把只读记录附到选定的 DSH 会话。两种方式均不恢复内核内存、远程资源或整个工作区。

**记录依据**　两种任务对隐私与续聊的要求不同。

**证据**　[`docs/science-baseline.md:16-25`](docs/science-baseline.md#L16-L25) · [`docs/science-baseline.md:29-42`](docs/science-baseline.md#L29-L42) · [`src/claude-import.ts:119-149`](src/claude-import.ts#L119-L149) · [`client/research.tsx:612-622`](client/research.tsx#L612-L622) · [`U10`](#record-u10)

<a id="arc-02"></a>

### ARC-02 · 一致地读取会话树

`NOW` `I` 只读打开 SQLite，启动读取事务并确认根会话符合条件。成果按创建时间与版本号排列，消息按帧和序号排列。版本时间转为 ISO。仅覆盖已观察到的独立版格式。

**推断理由**　稳定顺序和一致的数据库快照让引用归属明确。外部文件仍须核验字节。

**证据**　[`src/claude-import.ts:48-67`](src/claude-import.ts#L48-L67) · [`src/claude-import.ts:119-145`](src/claude-import.ts#L119-L145) · [`tests/conversation-import.test.ts:11-24`](tests/conversation-import.test.ts#L11-L24) · [`tests/conversation-import.test.ts:167-196`](tests/conversation-import.test.ts#L167-L196)

<a id="arc-03"></a>

### ARC-03 · 提取根会话可见文本

`NOW` `D` 仅提取根会话的用户和助手文字，统一字符串与块内容，忽略空消息并保留已知消息 UUID。内部通知只提取已识别的批注块。子任务回复、隐藏指令、工具结果与思考块不进入活动历史。

**记录依据**　在 DSH 续聊时，这段历史可能发给选定模型。导入不能注入隐藏指令。

**证据**　[`src/claude-import.ts:89-117`](src/claude-import.ts#L89-L117) · [`src/conversation-import.ts:34-47`](src/conversation-import.ts#L34-L47) · [`tests/conversation-import.test.ts:198-244`](tests/conversation-import.test.ts#L198-L244) · [`docs/science-baseline.md:19-24`](docs/science-baseline.md#L19-L24)

<a id="arc-04"></a>

### ARC-04 · 私有归档采用白名单

`NOW` `D` 本地复制只收集属于该会话且存在的帧、文件夹、成果、版本和依赖、相关血缘与环境快照、批注和核验记录、游标、标记、用量与通知。还收录帧消息、数据块、压缩或分支记录、提示、笔记、事件、排队消息及执行和源码日志。排除账户、凭据与全局设置表。

**记录依据**　私有归档保存可核查的上下文。会话自身的记录仍可能包含敏感内容。

**证据**　[`src/claude-import.ts:64-87`](src/claude-import.ts#L64-L87) · [`src/claude-import.ts:136-145`](src/claude-import.ts#L136-L145) · [`src/conversation-import.ts:131-138`](src/conversation-import.ts#L131-L138) · [`tests/conversation-import.test.ts:198-245`](tests/conversation-import.test.ts#L198-L245) · [`docs/science-baseline.md:24`](docs/science-baseline.md#L24)

<a id="arc-05"></a>

### ARC-05 · 按需查看归档活动

`NOW` `I` 按来源把文字存到 `imports`，私有材料另存为 `claude-science.json`。在匹配的原生会话中按需加载工具调用、结果、子任务文字、图像链接和缺失数。此视图排除内部通知和思考内容。记录标题仍显示缩短的来源键。

**推断理由**　读者可以检查委派工作，无需重放，也无需把完整私有归档当成聊天。

**证据**　[`src/research.ts:385-409`](src/research.ts#L385-L409) · [`src/research.ts:427-435`](src/research.ts#L427-L435) · [`client/research.tsx:177-202`](client/research.tsx#L177-L202) · [`client/research.tsx:612-622`](client/research.tsx#L612-L622) · [`tests/conversation-import.test.ts:234-245`](tests/conversation-import.test.ts#L234-L245)

<a id="arc-06"></a>

### ARC-06 · 在所属帧内解析图片

`NOW` `I` 递归访问磁盘引用，按帧和来源字符串去重。可识别的散列文件名可复用已复制版本的字节。其他引用限于所属帧的图片目录。跨帧、越界或缺失引用记为不可用。

**推断理由**　不同工具或帧可能出现同名文件。字节复用只识别内容，不能转移版本间的批注归属。

**证据**　[`src/claude-images.ts:7-43`](src/claude-images.ts#L7-L43) · [`tests/claude-images.test.ts:7-23`](tests/claude-images.test.ts#L7-L23) · [`tests/conversation-import.test.ts:257-268`](tests/conversation-import.test.ts#L257-L268)

<a id="arc-07"></a>

### ARC-07 · 核验并存储独立图片

`NOW` `I` 要求帧图片目录的真实路径与自身一致，使用有界的工作区读取器，拒绝散列文件名不匹配的内容。按 SHA-256 和私有权限保存，下载时重算散列。独立图片的扩展名按首字节推断，仅是有限的 PNG、JPEG 启发式。

**推断理由**　保存的散列可检测导入后的损坏。独立图片路径比具名版本少了类型信息。

**证据**　[`src/claude-images.ts:44-63`](src/claude-images.ts#L44-L63) · [`src/research.ts:685-693`](src/research.ts#L685-L693) · [`tests/claude-images.test.ts:13-23`](tests/claude-images.test.ts#L13-L23)

<a id="arc-08"></a>

### ARC-08 · 明确便携限额，禁止静默截断

`NOW` `I` 校验 `claude-science-local-v1`、UUID、正版本号、字节数与 SHA-256。拒绝重复版本标识或系列与版本号组合。便携限制为 1,000 条源记录、每条 JSON 1,048,576 字符、200 条可见消息、60 个版本、单文件 16 MiB、合计 96 MiB、每份重建代码 131,072 字符、清单 12 MiB。

**推断理由**　超限必须显式失败。原生导入采用独立的大小策略，不套用这些便携导出的总量限制。

**证据**　[`src/claude-import.ts:6-33`](src/claude-import.ts#L6-L33) · [`src/claude-import.ts:122-148`](src/claude-import.ts#L122-L148) · [`src/research.ts:93-106`](src/research.ts#L93-L106) · [`tests/conversation-import.test.ts:159-165`](tests/conversation-import.test.ts#L159-L165)

<a id="arc-09"></a>

### ARC-09 · 校验完成后再交付便携目录

`NOW` `I` 要求数据目录、精确根 UUID 和新输出目录。在同级临时目录中以私有权限写入核验文件 `artifacts/<version UUID>` 与清单。改名至新目标并清理临时产物。报告数量并提供命令帮助。

**推断理由**　避免接收方把不完整的副本当成已完成的转移。

**证据**　[`tools/export-claude-science.mjs:10-42`](tools/export-claude-science.mjs#L10-L42) · [`src/claude-import.ts:146-149`](src/claude-import.ts#L146-L149) · [`tests/conversation-import.test.ts:159-195`](tests/conversation-import.test.ts#L159-L195) · [`tests/package-contents.test.ts:33-34`](tests/package-contents.test.ts#L33-L34)

<a id="arc-10"></a>

### ARC-10 · 逐版预检并显式记录缺失

`NOW` `D` 要求路径段安全、名称为文件名、长度和散列精确相符。复制前逐项预检，拒绝与本地成果冲突或字节变化，复用匹配的导入版本。原生导入记录缺失文件，复制时重读现有文件。便携路径遇到缺失则失败。不得按文件名或新旧程度替补。

**记录依据**　不可用的旧版不能套用新版的证据或批注。预检不提供跨全部文件的事务。

**证据**　[`src/research.ts:82-106`](src/research.ts#L82-L106) · [`src/research.ts:357-384`](src/research.ts#L357-L384) · [`tests/conversation-import.test.ts:167-196`](tests/conversation-import.test.ts#L167-L196) · [`tests/conversation-import.test.ts:247-269`](tests/conversation-import.test.ts#L247-L269) · [`tests/research.test.ts:208-244`](tests/research.test.ts#L208-L244) · [`U10`](#record-u10)

<a id="arc-11"></a>

### ARC-11 · 保留来源、批注与重建属性

`NOW` `D` 存储来源会话、系列、版本号、原 UUID 和时间。只关联通过行内标记、原图或覆盖图批注明确点名该版本的消息。存在重建源码时保存并另行标明。通过本地工作区工具导入便携清单。

**记录依据**　私有归档中的导入代码与原始日志不能证明 DSH 内核执行过这些代码。

**证据**　[`src/claude-import.ts:35-46`](src/claude-import.ts#L35-L46) · [`src/research.ts:269-285`](src/research.ts#L269-L285) · [`src/research.ts:377-388`](src/research.ts#L377-L388) · [`src/research-tools.ts:67-78`](src/research-tools.ts#L67-L78) · [`tests/research.test.ts:208-244`](tests/research.test.ts#L208-L244) · [`docs/science-baseline.md:19-24`](docs/science-baseline.md#L19-L24) · [`U10`](#record-u10)

<a id="arc-12"></a>

### ARC-12 · 续聊时保持历史证据不变

`RULE` `D` 原生与导入引用采用相同的精确版本及批注语义。导入记录保持只读，续聊产生新的 DSH 轮次和执行证据。历史图片缺失就保持不可用。不回退最新版，不声称恢复看不见的旧内核，不重演工具调用来补缺。

**记录依据**　读者可能依照历史批注采取行动。换成新图或新运行时会改变原作者当时看到的结果。

**证据**　[`docs/science-baseline.md:22-25`](docs/science-baseline.md#L22-L25) · [`src/artifact-reference.ts:23-57`](src/artifact-reference.ts#L23-L57) · [`src/conversation-import.ts:28-50`](src/conversation-import.ts#L28-L50) · [`src/research.ts:357-388`](src/research.ts#L357-L388) · [`tests/conversation-import.test.ts:198-230`](tests/conversation-import.test.ts#L198-L230) · [`d4ca5bd`](#git-d4ca5bd) · [`U10`](#record-u10) · [`ARC-10`](#arc-10) · [`REF-02`](#ref-02)

<a id="arc-13"></a>

### ARC-13 · 撤下静默截短对话的做法

`OLD` `D` 最初的便携导出器在 SQL 中排除超过 1,048,576 字符的 JSON 行，并将每条可见消息截到 32,768 个代码单元。后来的读取器检测超限行，保留获准可见文字的全文，在交付前检查完整编码清单的大小。

**记录依据**　一份看似成功的导出可能静默丢失消息、结尾批注或限定条件。明确报出限额，接收方才能区分完整导出和导出失败。

**后续决定**　[`ARC-08`](#arc-08) · [`ARC-09`](#arc-09)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`docs/science-baseline.md:29-42`](docs/science-baseline.md#L29-L42) · [`src/claude-import.ts:119-149`](src/claude-import.ts#L119-L149) · [`tests/conversation-import.test.ts:159-195`](tests/conversation-import.test.ts#L159-L195)

<a id="sec-env"></a>

## 14. 执行环境与包证据

[目录](#coverage) · [English](decisions.md#sec-env)

<a id="env-01"></a>

### ENV-01 · 区分早期环境方案

`OLD` `D` 混合项目优先 Pixi 的提议早于项目锁方案。后续走查为对齐参考端优先考虑 micromamba，并暂缓额外的 uv 集成。工作区仍支持已有 uv、Pixi 项目及另行安装的命名前缀，没有新项目环境创建器。

**记录依据**　早期方案着眼于可携带的项目锁，走查关注参考端的托管环境。两种目标解释了表面冲突。

**后续决定**　[`ENV-02`](#env-02) · [`ENV-03`](#env-03) · [`ENV-05`](#env-05) · [`ENV-11`](#env-11)

**证据**　[`U16`](#record-u16) · [`docs/parity.md:62-65`](docs/parity.md#L62-L65) · [`src/kernel-tools.ts:53-82`](src/kernel-tools.ts#L53-L82) · [`README.md:47-67`](README.md#L47-L67)

<a id="env-02"></a>

### ENV-02 · 选择已准备的项目 Python

`NOW` `D` 优先 `uv.lock`、`pyproject.toml` 和 `.venv/bin/python`。否则要求 `pixi.lock`，配合 `pixi.toml` 或相应 pyproject 声明，以及 `.pixi/envs/default/bin/python`。桥接脚本由该解释器以隔离、无缓冲模式启动。按用途要求 Jupyter 客户端及 IPython 内核组件。

**记录依据**　所选环境缺失须报错。启动单元时不能安装软件、改锁或静默选用系统 Python。

**证据**　[`README.md:47-56`](README.md#L47-L56) · [`src/kernel-tools.ts:53-64`](src/kernel-tools.ts#L53-L64) · [`tests/kernel-tools.test.ts:41-62`](tests/kernel-tools.test.ts#L41-L62) · [`tests/kernel-tools.test.ts:109-121`](tests/kernel-tools.test.ts#L109-L121)

<a id="env-03"></a>

### ENV-03 · 单独固定项目 R

`NOW` `D` R 另需 `uvr.toml` 及 `uvr.lock` 的 R 段中精确的三段版本号。按默认版本目录或绝对 `UVR_R_INSTALL_DIR` 找到已安装解释器，从 `.uvr/library` 取 IRkernel。直接启动 R，Jupyter 客户端仍由项目 Python 提供。

**记录依据**　R 和库应符合项目要求。执行时不能转用系统 R 或调用会重新解算环境的启动器。

**证据**　[`README.md:53-56`](README.md#L53-L56) · [`src/kernel-tools.ts:65-82`](src/kernel-tools.ts#L65-L82) · [`tools/jupyter-bridge.py:88-96`](tools/jupyter-bridge.py#L88-L96) · [`tests/kernel-tools.test.ts:54-61`](tests/kernel-tools.test.ts#L54-L61) · [`U16`](#record-u16)

<a id="env-04"></a>

### ENV-04 · 控制 R 库的解析

`NOW` `I` 桥接层清除继承的 R 主目录和库覆盖，指定所选用户库，清空站点库，把动态库路径指向所选前缀，以干净、非交互方式运行 IRkernel。

**推断理由**　外部 R 配置可能载入另一安装或包集合。命名环境夹具同时检查 R 主目录和 IRkernel 路径。

**证据**　[`tools/jupyter-bridge.py:82-97`](tools/jupyter-bridge.py#L82-L97) · [`tests/kernel-tools.test.ts:169-191`](tests/kernel-tools.test.ts#L169-L191)

<a id="env-05"></a>

### ENV-05 · 在注册目录内解析命名环境

`NOW` `I` 只接受 `$DSH_HOME/science/environments` 中长 1 至 64、以字母或数字开头且仅含字母、数字、下划线或连字符的名称。前缀不得重定向，Conda 历史和 Python 必须位于其中。R 还要求同一前缀内的解释器和 IRkernel。

**推断理由**　任意路径或被重定向的安装会突破选定环境的边界。

**证据**　[`src/kernel-tools.ts:85-112`](src/kernel-tools.ts#L85-L112) · [`src/research.ts:154-155`](src/research.ts#L154-L155) · [`tests/kernel-tools.test.ts:137-151`](tests/kernel-tools.test.ts#L137-L151) · [`README.md:58-65`](README.md#L58-L65)

<a id="env-06"></a>

### ENV-06 · 按会话和语言记住选择

`NOW` `D` 省略 `environment` 时沿用当前语言的选择，初始为 `project`。显式指定 `project` 回到工作区。执行键改变会关闭旧内核。其他会话可选同一命名前缀，但实时状态独立。

**记录依据**　跨聊天复用安装包很有用，共享变量却会破坏隔离。

**证据**　[`src/kernel-tools.ts:197-212`](src/kernel-tools.ts#L197-L212) · [`src/kernel-tools.ts:251-263`](src/kernel-tools.ts#L251-L263) · [`README.md:60-77`](README.md#L60-L77) · [`tests/kernel-tools.test.ts:150-191`](tests/kernel-tools.test.ts#L150-L191)

<a id="env-07"></a>

### ENV-07 · 区分锁文件与前缀历史

`NOW` `D` 锁与清单文件按字节计算 SHA-256，单文件检查上限 8 MiB。项目出图后重读文件，仅保存路径与散列一致者。命名环境记录名称和 `conda-meta/history` 散列，关闭原件捕获。

**记录依据**　历史散列既非完整锁文件也非已安装清单。单元结束后的变化不能当成原环境保存。

**证据**　[`src/kernel-tools.ts:46-51`](src/kernel-tools.ts#L46-L51) · [`src/kernel-tools.ts:63-82`](src/kernel-tools.ts#L63-L82) · [`src/kernel-tools.ts:110-112`](src/kernel-tools.ts#L110-L112) · [`src/kernel-tools.ts:299-306`](src/kernel-tools.ts#L299-L306) · [`README.md:64-70`](README.md#L64-L70)

<a id="env-08"></a>

### ENV-08 · 向实际出图内核查询已安装包

`NOW` `D` 成功出图后，向正在运行的 Python 或 R 查询语言版本及排序的包名、版本对。隔离变量，使用 Python 发行包元数据或不走缓存的 R 已安装包查询。探测不写 Notebook 历史，输出与用户输出分开。

**记录依据**　锁描述预期依赖，实际观察才能报告内核当时可见的已安装版本，包括会话本地路径。

**证据**　[`tools/jupyter-bridge.py:45-79`](tools/jupyter-bridge.py#L45-L79) · [`tools/jupyter-bridge.py:137-143`](tools/jupyter-bridge.py#L137-L143) · [`src/kernel-tools.ts:30-34`](src/kernel-tools.ts#L30-L34) · [`src/kernel-tools.ts:312-317`](src/kernel-tools.ts#L312-L317) · [`tests/kernel-tools.test.ts:183-190`](tests/kernel-tools.test.ts#L183-L190) · [`U43`](#record-u43)

<a id="env-09"></a>

### ENV-09 · 允许清单缺失

`NOW` `I` 桥接层在清单不可得、JSON 损坏或输出超过 524,288 字符时放弃清单。接收端校验版本和非空包名版本对。快照缺失或无效时，成功的图可能没有清单。旧成果、手动发布及纯文本结果均不保证有运行清单。

**推断理由**　辅助信息缺失不能成为虚构包版本或丢弃有效图像的理由。

**证据**　[`tools/jupyter-bridge.py:67-79`](tools/jupyter-bridge.py#L67-L79) · [`src/kernel-tools.ts:30-34`](src/kernel-tools.ts#L30-L34) · [`src/kernel-tools.ts:135-141`](src/kernel-tools.ts#L135-L141) · [`README.md:91-93`](README.md#L91-L93)

<a id="env-10"></a>

### ENV-10 · 区分参考端托管包和会话内安装

`REF` `D` 独立版走查记录了起始 Python 3.11.18、R 4.5.3、命名环境托管安装器和独立的会话本地层。检查发现托管 PyPI 路径使用隔离 pip、只接收 wheel，并约束已安装包。Compute 设置面向远端目标。

**记录依据**　参考端区分安装生命周期。重启后保留与会话结束后消失须分别验证。

**证据**　[`docs/parity.md:33-34`](docs/parity.md#L33-L34) · [`docs/parity.md:65`](docs/parity.md#L65)

<a id="env-11"></a>

### ENV-11 · 不宣称具备安装操作史

`GAP` `I` DSH 选择已有前缀并记录包快照。审计路径没有初始环境配置、托管安装或创建界面、保证临时性的独立包层，以及按时间排列的 Operations 表。镜像源、GPU 及安装准入仍待验证。

**推断理由**　包名、锁文件字节与 Conda 历史散列不能还原谁在何时通过什么途径装了什么。

**证据**　[`docs/parity.md:33-34`](docs/parity.md#L33-L34) · [`docs/parity.md:65`](docs/parity.md#L65) · [`README.md:58-69`](README.md#L58-L69) · [`src/kernel-tools.ts:85-112`](src/kernel-tools.ts#L85-L112) · [`tools/jupyter-bridge.py:45-79`](tools/jupyter-bridge.py#L45-L79)

<a id="sec-ker"></a>

## 15. 内核归属、限制与记录

[目录](#coverage) · [English](decisions.md#sec-ker)

<a id="ker-01"></a>

### KER-01 · 通过私有 IPC 使用上游 Jupyter

`NOW` `D` 用随包 Python 桥接和上游 Jupyter 客户端代替早期自建执行逻辑。创建临时内核规格及连接文件，在私有临时目录用 Unix 套接字，最多等 15 秒就绪。退出时停止通道并关闭内核。无需 JupyterLab、Jupyter Server 或监听 TCP 服务。

**记录依据**　DSH 需要有状态的 Python 和 R，又无需第二个浏览器工作区。当前桥接假定 POSIX 风格宿主。

**证据**　[`README.md:45-50`](README.md#L45-L50) · [`tools/jupyter-bridge.py:1-17`](tools/jupyter-bridge.py#L1-L17) · [`tools/jupyter-bridge.py:82-115`](tools/jupyter-bridge.py#L82-L115) · [`tools/jupyter-bridge.py:144-157`](tools/jupyter-bridge.py#L144-L157) · [`U16`](#record-u16)

<a id="ker-02"></a>

### KER-02 · 限定语言工具调用

`NOW` `I` `python` 和 `r` 共用参数结构，要求非空说明、最多 64 KiB 的非空代码及绝对会话工作区。模式拒绝未声明参数。可选工作目录、环境和准确父版本。保存标签最多 160 字符。

**推断理由**　有界且带说明的单元可以在 Notebook、工具详情和执行历史中检查。

**证据**　[`src/kernel-tools.ts:189-215`](src/kernel-tools.ts#L189-L215) · [`src/kernel-tools.ts:225-241`](src/kernel-tools.ts#L225-L241) · [`src/kernel-tools.ts:289-292`](src/kernel-tools.ts#L289-L292) · [`tests/kernel-tools.test.ts:109-135`](tests/kernel-tools.test.ts#L109-L135)

<a id="ker-03"></a>

### KER-03 · 先解析隔离策略再启动

`HOST` `D` 拒绝远程执行选择和未知沙箱模式。除非已解析为完全访问，否则由 DSH 限制参数向量。所得命令不能为空。经 DSH 子进程管道在工作区启动，终止宽限一秒。异步隔离后复核释放与取消状态。

**记录依据**　权限在启动前由宿主决定。测试适配器记录策略调用，但不能证明操作系统强制隔离生效。

**证据**　[`src/kernel-tools.ts:17-27`](src/kernel-tools.ts#L17-L27) · [`src/kernel-tools.ts:228-240`](src/kernel-tools.ts#L228-L240) · [`src/kernel-tools.ts:259-283`](src/kernel-tools.ts#L259-L283) · [`tests/kernel-tools.test.ts:22-31`](tests/kernel-tools.test.ts#L22-L31) · [`tests/kernel-tools.test.ts:123-135`](tests/kernel-tools.test.ts#L123-L135) · [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56)

<a id="ker-04"></a>

### KER-04 · 只复用匹配的活动内核

`NOW` `I` 按会话对象和语言管理活动内核。复用键包含根目录、策略、调用参数和环境指纹。键变化即关闭。每个新进程都有独立的内部历史分组，即使环境名相同。

**推断理由**　策略或解释器变化后，不能承接旧进程的权限、变量或重放范围。

**证据**　[`src/kernel-tools.ts:115-120`](src/kernel-tools.ts#L115-L120) · [`src/kernel-tools.ts:189-201`](src/kernel-tools.ts#L189-L201) · [`src/kernel-tools.ts:251-282`](src/kernel-tools.ts#L251-L282) · [`tests/kernel-tools.test.ts:41-69`](tests/kernel-tools.test.ts#L41-L69)

<a id="ker-05"></a>

### KER-05 · 取消五分钟内核空闲回收

`OLD` `D` 旧计时器在空闲 300 秒后杀掉内核。现在活动会话保持状态，直到显式释放、服务关闭、取消、超时、策略或环境更替、进程失败。会话释放时关闭所属内核并归还名额。

**记录依据**　实测空闲丢失变量会打断后续分析。只去掉计时器又会让废弃会话占满名额。

**后续决定**　[`KER-04`](#ker-04) · [`KER-06`](#ker-06)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/kernel-tools.ts:189-200`](src/kernel-tools.ts#L189-L200) · [`src/kernel-tools.ts:338`](src/kernel-tools.ts#L338) · [`tests/kernel-tools.test.ts:194-239`](tests/kernel-tools.test.ts#L194-L239) · [`U17`](#record-u17)

<a id="ker-06"></a>

### KER-06 · 限制并发内核与单元执行

`NOW` `I` 启动中和活动进程合计受服务的 16 个内核上限约束。相同语言和执行键尚在启动时拒绝重复启动。一个内核仅允许一个待完成单元。启动失败也释放预留名额，关闭时只移除相应实例。

**推断理由**　启动保护防止异步准备时重复启动，也可能让同键的另一会话需要重试。

**证据**　[`src/kernel-tools.ts:163-166`](src/kernel-tools.ts#L163-L166) · [`src/kernel-tools.ts:261-284`](src/kernel-tools.ts#L261-L284) · [`tests/kernel-tools.test.ts:194-239`](tests/kernel-tools.test.ts#L194-L239)

<a id="ker-07"></a>

### KER-07 · 保留显式指定的工作目录

`NOW` `I` 将所选目录相对规范工作区解析并拒绝越界。在运行语言内切换目录，成功后才执行代码。省略时沿用先前目录。保存最近要求的工作区相对目录，根目录记为 `.`。

**推断理由**　后续单元常依赖早先的相对路径。记录请求无法跟踪用户代码内任意的目录变化。

**证据**　[`src/kernel-tools.ts:243-250`](src/kernel-tools.ts#L243-L250) · [`src/kernel-tools.ts:285-292`](src/kernel-tools.ts#L285-L292) · [`tools/jupyter-bridge.py:131-139`](tools/jupyter-bridge.py#L131-L139) · [`tests/kernel-tools.test.ts:65-70`](tests/kernel-tools.test.ts#L65-L70)

<a id="ker-08"></a>

### KER-08 · 等显示输出完成

`NOW` `I` 用 Jupyter 交互执行匹配父消息，同时等待 IOPub 空闲和 shell 回复，禁用标准输入，执行限时 115 秒。DSH 与桥接层之间用带标记的逐行 JSON。标记须匹配且文字字段有效。格式异常或超限帧会关闭内核。

**推断理由**　shell 回复可能先于图片到达。错序响应会让输出归到其他单元。

**证据**　[`tools/jupyter-bridge.py:17-42`](tools/jupyter-bridge.py#L17-L42) · [`src/kernel-tools.ts:122-151`](src/kernel-tools.ts#L122-L151) · [`src/kernel-tools.ts:166-181`](src/kernel-tools.ts#L166-L181)

<a id="ker-09"></a>

### KER-09 · 限制文字与内嵌媒体

`NOW` `I` 收集流式文本、PNG 显示及纯文本回退。在约等于解码后 2 MiB 的总 base64 预算内最多保留 16 张 PNG。超限时可能出现提示或回退到纯文字。桥接文本及 Node 输出尾部各限 65,536 字符，Node 传输缓冲限 4,194,304 字符。可用时保留明确错误输出。

**推断理由**　避免一个单元占满传输通道。受限输出可能省略先前文字或图片，记录日志有完整性边界。

**证据**　[`tools/jupyter-bridge.py:12-34`](tools/jupyter-bridge.py#L12-L34) · [`tools/jupyter-bridge.py:119-143`](tools/jupyter-bridge.py#L119-L143) · [`src/kernel-tools.ts:37-38`](src/kernel-tools.ts#L37-L38) · [`src/kernel-tools.ts:128-155`](src/kernel-tools.ts#L128-L155) · [`src/kernel-tools.ts:215-223`](src/kernel-tools.ts#L215-L223)

<a id="ker-10"></a>

### KER-10 · 区分代码错误与状态丢失

`NOW` `I` 普通执行错误记录失败及已捕获的单元输出，进程可继续使用。取消或宿主 120 秒超时终止内核并清空变量。成功而无内容时显示 `(No output)`。

**推断理由**　代码异常无需抹去先前工作。被取消或无响应的进程状态不确定，应重新开始。

**证据**　[`src/kernel-tools.ts:156-187`](src/kernel-tools.ts#L156-L187) · [`src/kernel-tools.ts:327-335`](src/kernel-tools.ts#L327-L335) · [`tests/kernel-tools.test.ts:63-65`](tests/kernel-tools.test.ts#L63-L65) · [`tests/kernel-tools.test.ts:95-107`](tests/kernel-tools.test.ts#L95-L107) · [`README.md:70-77`](README.md#L70-L77)

<a id="ker-11"></a>

### KER-11 · 执行前先持久化尝试

`NOW` `I` 有存储和会话标识时，先写入运行中的 UUID 单元，包含开始时间、代码、标签、分组、语言、相对目录及环境描述。再为同一记录补全状态、输出、错误和版本链接。带时间戳前缀的文件支持有序限量读取。中断可能留下运行中记录。

**推断理由**　应能区分失败或被中断的尝试与没有调用。

**证据**　[`src/research.ts:33-44`](src/research.ts#L33-L44) · [`src/research.ts:170-193`](src/research.ts#L170-L193) · [`src/kernel-tools.ts:288-335`](src/kernel-tools.ts#L288-L335)

<a id="ker-12"></a>

### KER-12 · 同时返回原生图片与归档元数据

`NOW` `I` 附件服务可用时逐张保存接纳的 PNG，提供首图和完整图片列表，用原生图像块渲染。返回环境标签、内部准确引用以及单元与版本展示元数据。即使归档成功，附件服务缺失也要报告。

**推断理由**　聊天、Notebook 与成果需要同一次记录执行的不同表现形式。

**证据**　[`src/kernel-tools.ts:215-224`](src/kernel-tools.ts#L215-L224) · [`src/kernel-tools.ts:298-326`](src/kernel-tools.ts#L298-L326) · [`tests/kernel-tools.test.ts:71-84`](tests/kernel-tools.test.ts#L71-L84) · [`client/research.tsx:56-78`](client/research.tsx#L56-L78)

<a id="sec-nbk"></a>

## 16. Notebook 调度、信任与导航

[目录](#coverage) · [English](decisions.md#sec-nbk)

<a id="nbk-01"></a>

### NBK-01 · 将 Notebook 移出输入框

`OLD` `D` 提交版在输入框下增加 Notebook 按钮，打开合并的 Science 标签。工作区改为在侧栏 Start 中按顺序 40、50 注册 Notebook 和 Artifacts。已有标签时用现有加号返回 Start。成果预览仅作为目的页，不增加引导入口。

**记录依据**　额外的输入框按钮被认为与 DSH 不协调。通过原生标签发现功能可以避免新增常驻入口。

**后续决定**　[`NBK-02`](#nbk-02) · [`LIB-03`](#lib-03)

**证据**　[`d4ca5bd`](#git-d4ca5bd) · [`README.md:12-15`](README.md#L12-L15) · [`client/research.tsx:694-729`](client/research.tsx#L694-L729) · [`U15`](#record-u15)

<a id="nbk-02"></a>

### NBK-02 · 只跟随前台实时调用

`NOW` `I` 订阅当前挂载会话，切换时重新绑定。仅当前台 Science 会话新追加 Python 或 R 调用时打开 Notebook。忽略历史替换、前插、命令行、其他预设和后台会话。释放时取消订阅。

**推断理由**　恢复历史或切换聊天不应抢走用户当前面板。

**证据**　[`client/research-navigation.ts:3-27`](client/research-navigation.ts#L3-L27) · [`tests/research-navigation.test.ts:13-38`](tests/research-navigation.test.ts#L13-L38) · [`client/research.tsx:706-723`](client/research.tsx#L706-L723)

<a id="nbk-03"></a>

### NBK-03 · 无需发消息即可运行单元

`NOW` `I` 采用原生语言选择、64 字符可选环境名、可调高度的代码区及明确的运行与取消操作。禁止空白或重复提交。卸载时取消，取消后提示核对日志，结束后刷新。导入记录、评阅设置和刷新均留在侧栏。

**推断理由**　用户需要同会话手动单元，并应看到切换环境或取消会丢失变量的提示。

**证据**　[`client/Notebook.tsx:4-48`](client/Notebook.tsx#L4-L48) · [`client/research.css:1-18`](client/research.css#L1-L18) · [`client/research.tsx:593-612`](client/research.tsx#L593-L612)

<a id="nbk-04"></a>

### NBK-04 · 使用宿主认证与来源校验

`NOW` `D` 注册宿主仅限所有者的 POST 路由。沿用旧 `requestRejection` 或要求原生 `isTrustedRequest` 守卫。认证拒绝保持 401。缺少守卫、来源不可信、跨站元数据或只有 Origin 没有站点元数据时返回 403。已受信的 Desktop 转发可以同时省略两个浏览器头。

**记录依据**　已认证的 Desktop 转发可能去掉浏览器元数据。无条件要求这些头曾拒绝合法本机请求。

**证据**　[`src/notebook.ts:7-34`](src/notebook.ts#L7-L34) · [`tests/notebook.test.ts:9-46`](tests/notebook.test.ts#L9-L46) · [`src/plugin.ts:70-73`](src/plugin.ts#L70-L73) · [`U18`](#record-u18)

<a id="nbk-05"></a>

### NBK-05 · 分派前校验手动输入

`NOW` `I` 要求受限会话键有活动智能体、内容类型精确为 JSON，正文最多 70,000 字节。严格接受 Python 或 R、最多 65,536 字符的非空代码和可选的 1 至 64 字符环境名。会话缺失、媒体类型错误、正文过大及格式无效分别返回 404、415、413、400。内核另有代码字节上限。

**推断理由**　不能靠增加请求字段任选工具、路径或执行选项。Unicode 字符数和字节数有区别。

**证据**　[`src/notebook.ts:4-5`](src/notebook.ts#L4-L5) · [`src/notebook.ts:35-43`](src/notebook.ts#L35-L43) · [`src/kernel-tools.ts:231-232`](src/kernel-tools.ts#L231-L232)

<a id="nbk-06"></a>

### NBK-06 · 占用智能体的空闲阶段

`HOST` `D` 在同一活动智能体上用 `runMaintenance`，通过 `tools.execute` 分派一次语言工具调用，附生成的调用 UUID 和手动标签。合并请求与维护取消信号。忙时返回 409，工具失败为 422，成功只确认完成。到来的轮次由宿主排队。

**记录依据**　手动操作应复用智能体的内核与策略管线，无需发起模型轮次，也不能与现有工作争用。

**证据**　[`src/notebook.ts:44-61`](src/notebook.ts#L44-L61) · [`tests/notebook.test.ts:47-70`](tests/notebook.test.ts#L47-L70) · [`docs/parity.md:35`](docs/parity.md#L35)

<a id="nbk-07"></a>

### NBK-07 · 从已保存记录更新侧栏

`NOW` `I` 面板可见且文档在前台时每 2.5 秒轮询索引，取消过时请求。展示最近 100 个单元，超量时提示，展开运行中及最近项，显示代码、时间、请求目录、状态、输出、错误和准确成果链接。切到 Imported 时保留手动面板挂载。

**推断理由**　即使内核已关闭，Notebook 也可展示持久历史，无需从聊天显示文本重建状态。

**证据**　[`client/research.tsx:88-106`](client/research.tsx#L88-L106) · [`client/research.tsx:545-578`](client/research.tsx#L545-L578) · [`client/research.tsx:603-622`](client/research.tsx#L603-L622) · [`src/research.ts:170-179`](src/research.ts#L170-L179)

<a id="nbk-08"></a>

### NBK-08 · 按时间记录 Notebook 验收

`RUN` `D` Web 分别实测 Python 21 → 42、命名 R 7 → 42、并发返回 409、取消 R 后重置，以及含实际 Python 输出的 ZIP。预置双语言 ZIP 是另一项检查。Desktop 先拒绝请求，后通过来源守卫，再记录绘图之后的独立标记。双端自主模型接手仍待验。

**记录依据**　守卫放行不能证明单元已执行。预置记录、手动操作与模型自主读取同一变量是不同断言。

**证据**　[`docs/parity.md:35`](docs/parity.md#L35) · [`docs/parity.md:40`](docs/parity.md#L40) · [`tests/kernel-tools.test.ts:95-107`](tests/kernel-tools.test.ts#L95-L107) · [`tests/notebook.test.ts:9-46`](tests/notebook.test.ts#L9-L46) · [`U18`](#record-u18) · [`U19`](#record-u19)

<a id="nbk-09"></a>

### NBK-09 · 单列前身的单元编辑冲突决定

`REF` `D` GeePilot 中用户可能在智能体读取单元后继续修改。写入时核对预期旧内容，拒绝过期替换，要求重读并合并。不同单元仍可编辑。Science 的分派器接收待执行代码，未公开这种共享单元编辑契约。

**记录依据**　在智能体思考期间锁整本会妨碍用户。仅在写入时加锁或启用 Jupyter 协作，仍可能发生整格过期替换。

**证据**　[`U38`](#record-u38) · [`client/Notebook.tsx:4-48`](client/Notebook.tsx#L4-L48) · [`src/notebook.ts:35-61`](src/notebook.ts#L35-L61) · [`tests/notebook.test.ts:47-70`](tests/notebook.test.ts#L47-L70)

<a id="nbk-10"></a>

### NBK-10 · 扩展早期只验收内核的目标

`OLD` `D` 早期目标要求多次语言工具调用之间保留变量，并把绘图送回聊天，当时不要求与手动单元共享状态。现行目标增加人工在同一会话智能体上执行单元再交还工作，仍仅接入 Jupyter 客户端。

**记录依据**　当时担心无法分辨变量来自哪里。记录执行者及时间使交接可查。重启、切换语言或环境及取消仍会影响可用状态。

**后续决定**　[`NBK-06`](#nbk-06) · [`NBK-07`](#nbk-07) · [`NBK-08`](#nbk-08)

**证据**　[`U49`](#record-u49) · [`docs/parity.md:35`](docs/parity.md#L35) · [`src/notebook.ts:44-61`](src/notebook.ts#L44-L61) · [`tests/kernel-tools.test.ts:95-107`](tests/kernel-tools.test.ts#L95-L107) · [`tests/notebook.test.ts:47-70`](tests/notebook.test.ts#L47-L70) · [`KER-04`](#ker-04)

<a id="nbk-11"></a>

### NBK-11 · 仅在宿主校验通过后放宽浏览器头要求

`OLD` `D` 草案要求 `Sec-Fetch-Site` 必须为 `same-origin`，否则拒绝手动单元。原浏览器夹具检查跨站拒绝、正常分派和忙时响应，未覆盖认证后 Desktop 转发同时移除两个浏览器头的情况。替代方案即使在浏览器头看似正常时也要求原生来源检查。

**记录依据**　Desktop 检查发现合法请求遭拒。缺失头就一律放行又会接纳未经核验的来源。宿主守卫使两种情况可以分别测试。

**后续决定**　[`NBK-04`](#nbk-04) · [`NBK-06`](#nbk-06)

**证据**　[`U55`](#record-u55) · [`U18`](#record-u18) · [`src/notebook.ts:7-34`](src/notebook.ts#L7-L34) · [`tests/notebook.test.ts:9-46`](tests/notebook.test.ts#L9-L46)

<a id="sec-art"></a>

## 17. 成果存储、血缘与保留

[目录](#coverage) · [English](decisions.md#sec-art)

<a id="art-01"></a>

### ART-01 · 停用带版本号的数据目录

`OLD` `D` 早期存储位于 `dsh-science-v2`。放弃旧根目录及兼容两套布局的方案。现行存储不读旧目录，也不自动转换。

**记录依据**　用户要求统一到一个 Science 目录且不做向后兼容。排查旧安装为何看似空白时，仍需知道原路径。

**后续决定**　[`ART-23`](#art-23) · [`ART-06`](#art-06) · [`MIG-10`](#mig-10)

**证据**　[`src/research.ts:16-19`](src/research.ts#L16-L19) · [`src/research.ts:151-169`](src/research.ts#L151-L169) · [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`U14`](#record-u14)

<a id="art-02"></a>

### ART-02 · 区分成果系列与不可变版本

`NOW` `D` 用标准设施生成版本、本地显式系列、单元及论断检查批次的 UUID。系列携带序号与可选的准确父版本。系列键依次取本地元数据、导入来源或版本自身。缺少本地序号时读导入版号。内部内核分组标记和附件散列各用自己的格式。

**记录依据**　版本需稳定可引用，系列需独立分组键。通用标识无需厂商专用校验器。

**证据**　[`src/research.ts:16-44`](src/research.ts#L16-L44) · [`src/research.ts:170-213`](src/research.ts#L170-L213) · [`src/artifact-reference.ts:4-21`](src/artifact-reference.ts#L4-L21) · [`tests/research.test.ts:20-35`](tests/research.test.ts#L20-L35) · [`d4ca5bd`](#git-d4ca5bd) · [`U15`](#record-u15)

<a id="art-03"></a>

### ART-03 · 只保存明确产出的成果

`NOW` `D` 内核显示的 PNG 自动保存。其他工作区文件需通过 `publish_artifact` 发布，可指定标题、来源、输入及父版本。普通写文件、聊天上传或命令行执行本身不会形成有内核记录的归档成果。

**记录依据**　研究工作区含临时文件和上传内容。库中须区分已保存成果与过程文件。

**证据**　[`README.md:78-82`](README.md#L78-L82) · [`src/research-tools.ts:24-49`](src/research-tools.ts#L24-L49) · [`src/kernel-tools.ts:307-326`](src/kernel-tools.ts#L307-L326) · [`docs/parity.md:36`](docs/parity.md#L36) · [`tests/research.test.ts:10-24`](tests/research.test.ts#L10-L24)

<a id="art-04"></a>

### ART-04 · 在宿主边界内读取目标文件

`NOW` `I` 发布文件或便携导入要求本地会话工作区与有效沙箱根一致。拒绝绝对路径和越界路径，同时检查路径及真实目标是否在根内。以只读、末级不跟随链接、非阻塞方式打开，检查常规文件及大小，并核对采集期间的路径、字节数、大小和修改时间。

**推断理由**　防止读到错误工作区、替换后的链接、阻塞特殊文件或变化中的内容。根内解析规则与 Typst 禁止末级链接的规则有别。

**证据**　[`src/research-tools.ts:9-22`](src/research-tools.ts#L9-L22) · [`src/research.ts:46-80`](src/research.ts#L46-L80) · [`tests/research.test.ts:59-72`](tests/research.test.ts#L59-L72)

<a id="art-05"></a>

### ART-05 · 新发布与保留历史采用不同限制

`NOW` `I` 本地新发布要求非空、扩展名在清单中、最大 16 MiB。清单覆盖图像、文档、表格、Notebook、结构、序列和轨道文件、树及脚本。可选源码最多 1 MiB。允许最多 16 个声明输入，重复路径字符串去重。已核验的导入和恢复副本不受新发布白名单约束。

**推断理由**　即使没有本地预览，导入的 NPY 等历史二进制文件仍值得保留。声明输入的指纹不能算作执行追踪。

**证据**　[`src/research.ts:16-30`](src/research.ts#L16-L30) · [`src/research.ts:255-274`](src/research.ts#L255-L274) · [`src/research.ts:334-354`](src/research.ts#L334-L354) · [`tests/conversation-import.test.ts:247-268`](tests/conversation-import.test.ts#L247-L268)

<a id="art-06"></a>

### ART-06 · 完整写入版本目录

`NOW` `I` 先在私有临时目录写入原件、完整元数据、轻量摘要及经复核的环境文件，再改名为版本目录。JSON 通过独占临时文件替换写入。只列出有效 UUID 目录。摘要排除代码、历史、消息和运行清单。

**推断理由**　读者应看到完整版本，浏览时无需加载全部执行日志和包清单。

**证据**　[`src/research.ts:125-128`](src/research.ts#L125-L128) · [`src/research.ts:163-169`](src/research.ts#L163-L169) · [`src/research.ts:194-213`](src/research.ts#L194-L213) · [`src/research.ts:269-307`](src/research.ts#L269-L307) · [`tests/kernel-tools.test.ts:295-308`](tests/kernel-tools.test.ts#L295-L308)

<a id="art-07"></a>

### ART-07 · 取回时核验归档字节

`NOW` `I` 在归属会话中定位准确版本，要求记录标识一致，读取原件时复核长度和 SHA-256。单独读取元数据或摘要不检查成果字节。缺失版本保持缺失。

**推断理由**　工作区变化后旧字节仍应可取回，同时应能发现损坏及跨会话误读。

**证据**　[`src/research.ts:208-213`](src/research.ts#L208-L213) · [`src/research.ts:249-253`](src/research.ts#L249-L253) · [`tests/research.test.ts:31-55`](tests/research.test.ts#L31-L55) · [`tests/project-artifacts.test.ts:73-83`](tests/project-artifacts.test.ts#L73-L83)

<a id="art-08"></a>

### ART-08 · 取消仅按文件名建立血缘

`OLD` `I` 旧版按文件名合并工作区发布，另有路径派生的旧版回退。现在自动续版要求同一会话、规范工作区路径的散列以及规范化相对路径一致。不同文件夹或工作区的同名文件独立。

**推断理由**　同名不足以说明延续关系。工作区路径散列也不能充当永久项目身份。

**后续决定**　[`ART-02`](#art-02) · [`ART-09`](#art-09)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/research.ts:341-353`](src/research.ts#L341-L353) · [`src/artifact-reference.ts:4-9`](src/artifact-reference.ts#L4-L9) · [`tests/research.test.ts:300-319`](tests/research.test.ts#L300-L319)

<a id="art-09"></a>

### ART-09 · 串行分配序号并保留选定父版

`NOW` `I` 显式文件发布先解析准确版本，或找指定系列的最新版。拒绝未知父版。即使从旧版分支，也按现有最大版号加一。同一存储实例中，按会话串行处理文件发布、修订和恢复，失败后也释放队列。

**推断理由**　两个同时写入不能抢同一版号。已有 v2 时选择 v1 会生成以 v1 为父的 v3。

**证据**　[`src/research.ts:139-144`](src/research.ts#L139-L144) · [`src/research.ts:309-355`](src/research.ts#L309-L355) · [`tests/research.test.ts:29-45`](tests/research.test.ts#L29-L45) · [`tests/research.test.ts:321-345`](tests/research.test.ts#L321-L345)

<a id="art-10"></a>

### ART-10 · 以准确父版重绘内核图

`NOW` `D` 内核修订要求同一会话中一个 PNG、JPEG 或 WebP 父版本，且恰好返回一张 PNG。在该系列创建不同的版本和单元。没有 `version_of` 时每张新内核图独立起算，即使自动文件名重复。没有图就判修订失败。

**记录依据**　点批注针对一张历史图，多个候选输出会让后继版本归属不明。

**证据**　[`src/kernel-tools.ts:233-238`](src/kernel-tools.ts#L233-L238) · [`src/kernel-tools.ts:293-321`](src/kernel-tools.ts#L293-L321) · [`src/research.ts:316-323`](src/research.ts#L316-L323) · [`tests/kernel-tools.test.ts:267-279`](tests/kernel-tools.test.ts#L267-L279) · [`tests/kernel-tools.test.ts:292-313`](tests/kernel-tools.test.ts#L292-L313) · [`U12`](#record-u12)

<a id="art-11"></a>

### ART-11 · 固定有界的产图历史

`NOW` `I` 从最近 200 条会话单元记录中筛出同一内核分组的先前记录，再放入产图单元。把日志、代码、环境证据及可选运行清单随版本保存。会话窗口外仍有旧记录时标明可能截断。后续单元不能延长已存历史。

**推断理由**　图可能依赖先前定义，而后续单元和其他内核分组会污染其证据。

**证据**　[`src/kernel-tools.ts:289-323`](src/kernel-tools.ts#L289-L323) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`tests/kernel-tools.test.ts:281-311`](tests/kernel-tools.test.ts#L281-L311) · [`tests/research.test.ts:74-106`](tests/research.test.ts#L74-L106)

<a id="art-12"></a>

### ART-12 · 将恢复保存为新的字节快照

`NOW` `D` 读取并核验选定历史版本。将标题、成果路径及字节保存为下一版，父版指向被恢复的准确版本。新版不复制产图单元、代码、原导入声明、执行日志或环境。

**记录依据**　恢复属于复制。声称重新执行会造成来源失真，覆盖旧版又会破坏此前引用。

**证据**　[`src/research.ts:324-333`](src/research.ts#L324-L333) · [`tests/research.test.ts:321-346`](tests/research.test.ts#L321-L346) · [`docs/science-baseline.md:9`](docs/science-baseline.md#L9) · [`docs/parity.md:38`](docs/parity.md#L38)

<a id="art-13"></a>

### ART-13 · 改系列名，保留原归档名

`NOW` `I` 显示名去首尾空白后按系列键散列另存，应用到各版本。拒绝空名、全点名称、控制字符、正反斜杠及超过 160 字符的名称。原件仍由存储路径、大小、版本和散列标识。

**推断理由**　用户可以整理项目并用新名称下载，旧消息与字节核对仍有效。

**证据**　[`src/research.ts:214-248`](src/research.ts#L214-L248) · [`tests/research.test.ts:251-298`](tests/research.test.ts#L251-L298) · [`docs/parity.md:37`](docs/parity.md#L37) · [`d4ca5bd`](#git-d4ca5bd)

<a id="art-14"></a>

### ART-14 · 每系列只保存一个可见性状态

`NOW` `D` 系列另存一个状态，取收藏、隐藏或两者皆无。隐藏取代收藏。清除后回到普通状态。隐藏版本仍能按准确引用取回，也可在允许的导出中手选。

**记录依据**　参考端实测两种标志互斥。隐藏可逆，无法据此认定已删除。

**证据**　[`src/research.ts:214-248`](src/research.ts#L214-L248) · [`tests/research.test.ts:251-298`](tests/research.test.ts#L251-L298) · [`docs/parity.md:37`](docs/parity.md#L37) · [`docs/parity.md:41`](docs/parity.md#L41)

<a id="art-15"></a>

### ART-15 · 检查版本时不重跑

`NOW` `I` `inspect_artifact` 要求归属会话和准确版本。返回元数据、最多 24 × 1,024 字符源码、精简单元历史、计算所得完整性结果及数值批次摘要。不会启动内核或执行代码。

**推断理由**　模型需要追溯来源，避免再次执行的费用和副作用。有界检查响应可能省略归档中的细节。

**证据**　[`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`src/research.ts:194-214`](src/research.ts#L194-L214) · [`d4ca5bd`](#git-d4ca5bd)

<a id="art-16"></a>

### ART-16 · 不再只引用可变文件

`OLD` `D` 早期提议只复用工作区文件和来源元数据。后来的存储复制明确产出，独立于当前工作路径跟踪版本。普通工作文件依然可变。

**记录依据**　路径被改名、覆盖或移除后，针对 v1 的批注和下载仍须有效。

**后续决定**　[`ART-06`](#art-06) · [`ART-07`](#art-07)

**证据**　[`U36`](#record-u36) · [`docs/parity.md:36-38`](docs/parity.md#L36-L38) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`27beddc`](#git-27beddc)

<a id="art-17"></a>

### ART-17 · 留存与列表发现分开验收

`RULE` `D` 一次性工作文件移除后，保存的字节和历史仍应保留。合成项目还要移除会话头，冷启动后核查如何找到保留的结果。破坏性检查不使用真实会话。

**记录依据**　版本可能仍在磁盘，但所属会话已不在项目索引。存储存在与界面可达是两种保证。

**证据**　[`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`U20`](#record-u20)

<a id="art-18"></a>

### ART-18 · 明确会话头依赖

`GAP` `I` 项目枚举和归属路由依赖会话身份及可解析项目或工作区。移除工作文件后的测试不能证明删除会话头后仍可访问。仅有归档还不能保证独立的项目留存。

**推断理由**　只通过当前可发现的所属会话解析已存数据，所属会话从枚举消失时就会出现缺口。

**证据**　[`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`src/plugin.ts:97-106`](src/plugin.ts#L97-L106) · [`src/plugin.ts:127-131`](src/plugin.ts#L127-L131) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`ART-17`](#art-17)

<a id="art-19"></a>

### ART-19 · 撤销定制前缀和旧摘要恢复

`OLD` `D` 旧归档布局用 `dshv_` 表示版本、`dsha_` 表示本地系列、`c_` 表示单元、`check_` 表示数值批次。早期列表还能在摘要缺失时从完整元数据重建。UUID 迁移撤销这些旧读取路径。运行分组与按内容寻址的附件仍是不同种类的键。

**记录依据**　明确的迁移要求选择单一现行布局和可互通标识。已有安装不能假定访问不到的旧记录会被按需读取或转换。

**后续决定**　[`ART-02`](#art-02) · [`ART-23`](#art-23) · [`MIG-10`](#mig-10)

**证据**　[`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/research.ts:139-213`](src/research.ts#L139-L213) · [`src/artifact-reference.ts:1-21`](src/artifact-reference.ts#L1-L21) · [`U14`](#record-u14) · [`U15`](#record-u15)

<a id="art-20"></a>

### ART-20 · 留存归属需独立于会话头

`RULE` `D` 留存目标要求捕获成果时关联稳定的项目身份。移除一次性夹具的来源会话头后，只有打开来源会话不可用。重启后仍应仅在原项目列出成果、取回准确字节并打开溯源。保留 DSH 原生归档与移除行为。现行路径散列尚不能证明该设计已实现。

**记录依据**　检出目录可能移动，工作区登记表也可能省略已删除会话。路径匹配或字节目录仍在都不足以独立证明历史项目归属。

**证据**　[`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`src/research.ts:334-355`](src/research.ts#L334-L355) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`ART-17`](#art-17) · [`ART-18`](#art-18)

<a id="art-21"></a>

### ART-21 · 撤下一次性归档转换工具

`OLD` `D` 本地方案曾拟随包提供 `dsh-science-migrate-archive`，要求宿主停止，每次转换一个会话。先复制，拒绝符号链接和 UUID 冲突，逐一复核转换成果，保留原目录作为备份。切换失败时尝试还原。审计工作区的打包清单和命令表都没有这个助手。

**记录依据**　原位改写标识可能损坏整份归档。明确要求一次性脚本不入库并取消旧版读取后，支持范围限于现行导入途径。有过一次夹具转换记录也不能保证可升级。

**后续决定**　[`PKG-07`](#pkg-07) · [`ART-23`](#art-23) · [`MIG-10`](#mig-10)

**证据**　[`U53`](#record-u53) · [`U14`](#record-u14) · [`U15`](#record-u15) · [`d4ca5bd`](#git-d4ca5bd) · [`package.json:27-39`](package.json#L27-L39) · [`package.json:93-96`](package.json#L93-L96) · [`src/research.ts:151-169`](src/research.ts#L151-L169)

<a id="art-22"></a>

### ART-22 · 保留既有血缘，避免推测后续续版关系

`OLD` `I` 未交付的转换工具恢复来源 UUID 或给旧本地键补回连字符。只重映射结构化父版、单元产出、名称、标记、论断及评阅证据，保留聊天、代码和输出原文。因此旧文字链接可能无法打开。只有工作区已知且仅含单一路径的系列才获自动续版键。混合路径保留历史，后续发布分开，除非指定 `version_of`。

**推断理由**　混合系列既可能是刻意选择，也可能源于文件同名。重写引文会改变证据。显式父版能消解歧义，无须猜测作者意图。这些转换规则仅适用于该提案。

**后续决定**　[`ART-02`](#art-02) · [`ART-09`](#art-09)

**证据**　[`U53`](#record-u53) · [`U14`](#record-u14) · [`src/research.ts:309-355`](src/research.ts#L309-L355) · [`tests/research.test.ts:300-319`](tests/research.test.ts#L300-L319) · [`ART-08`](#art-08)

<a id="art-23"></a>

### ART-23 · 在 Science 数据目录内划分本地记录

`NOW` `D` 使用 `$DSH_HOME/science`，默认为 `~/.dsh/science`。共享环境存于 `environments` 下，会话记录按校验过的会话键划分。导入根会话使用原 UUID，普通宿主键允许长度限制内的字母、数字、下划线或连字符。查无记录时不再查旧目录。

**记录依据**　指定数据目录并明确拒绝旧读取路径后，现行安装只在一处查找这些记录。即使另一种布局曾保存过记录，当前缺失的仍按缺失处理。

**证据**　[`src/research.ts:16-19`](src/research.ts#L16-L19) · [`src/research.ts:151-159`](src/research.ts#L151-L159) · [`src/conversation-import.ts:99-112`](src/conversation-import.ts#L99-L112) · [`d4ca5bd`](#git-d4ca5bd) · [`U14`](#record-u14)

<a id="sec-lib"></a>

## 18. 项目成果库与预览交互

[目录](#coverage) · [English](decisions.md#sec-lib)

<a id="lib-01"></a>

### LIB-01 · 撤下用会话清单充当成果库的方案

`OLD` `D` 早期 Science 面板只列当前会话各版本，出现重复标题。首个改进提议是每系列一行、优先打开最新版，明确避免按文件名合并，但查找范围仍限于单会话。后来保留系列分组，将其置于按来源组织的项目成果库中。

**记录依据**　研究者需要找到其他对话的结果。同名文件可能分属不同系列。

**后续决定**　[`LIB-03`](#lib-03)

**证据**　[`d4ca5bd`](#git-d4ca5bd) · [`client/research.tsx:694-739`](client/research.tsx#L694-L739) · [`client/ArtifactLibrary.tsx:88-130`](client/ArtifactLibrary.tsx#L88-L130) · [`U20`](#record-u20) · [`U41`](#record-u41)

<a id="lib-02"></a>

### LIB-02 · 以参考端 Files 页面确定浏览契约

`REF` `D` 独立版项目单列 Your uploads，按来源会话分组保存成果，两版成果只展示一次，并提供缩略图或列表浏览。参考捕获中还有来源会话已删除的成果。

**记录依据**　参考端将项目作为查找范围，在预览中查看版本。它还体现出超越普通会话历史的留存要求。

**证据**　[`docs/parity.md:36-41`](docs/parity.md#L36-L41) · [`docs/parity.md:70-73`](docs/parity.md#L70-L73) · [`U20`](#record-u20) · [`U41`](#record-u41)

<a id="lib-03"></a>

### LIB-03 · 按项目与来源浏览保存结果

`NOW` `D` 从原生侧栏打开 Artifacts。根据当前 DSH 会话确定项目，将符合条件的成果按产出会话分组。每系列一个条目，选中后在独立预览打开。Notebook 执行历史仍按会话区分。

**记录依据**　切换会话不应让同一项目其他已存工作难以找到。切换项目也不应混入无关结果。

**证据**　[`client/ArtifactLibrary.tsx:40-55`](client/ArtifactLibrary.tsx#L40-L55) · [`client/ArtifactLibrary.tsx:112-130`](client/ArtifactLibrary.tsx#L112-L130) · [`src/project-artifacts.ts:15-45`](src/project-artifacts.ts#L15-L45) · [`src/plugin.ts:94-121`](src/plugin.ts#L94-L121) · [`tests/project-artifacts.test.ts:14-34`](tests/project-artifacts.test.ts#L14-L34) · [`client/research.tsx:694-729`](client/research.tsx#L694-L729) · [`U41`](#record-u41)

<a id="lib-04"></a>

### LIB-04 · 区分成果所属会话与查看上下文

`NOW` `I` 把其他会话的成果打开在当前查看会话的侧栏，用标签导航携带所属会话及准确版本。预览、下载及更新请求均指向所属会话。项目选择会检查成员资格。独立研究路由按已有会话与所选版本查找，未另行核对项目成员。

**推断理由**　查看者可能从未执行该代码的会话打开成果。证据查询仍须找到实际产出者。

**证据**　[`src/project-artifacts.ts:27-63`](src/project-artifacts.ts#L27-L63) · [`src/plugin.ts:94-132`](src/plugin.ts#L94-L132) · [`tests/project-artifacts.test.ts:22-55`](tests/project-artifacts.test.ts#L22-L55) · [`client/research.tsx:735-753`](client/research.tsx#L735-L753)

<a id="lib-05"></a>

### LIB-05 · 浏览控件复用 DSH

`NOW` `D` 使用宿主右侧栏、文件图标、搜索控件和菜单。成果库负责查找与文件操作，预览负责详细证据，Notebook 控件留在各自界面。版本应可辨认，普通文件标签不显示原始存储键。

**记录依据**　浏览界面应帮助读者认出并找到结果。常驻的调试或 Reviewer 控件行会妨碍这项任务。

**证据**　[`client/ArtifactLibrary.tsx:1-37`](client/ArtifactLibrary.tsx#L1-L37) · [`client/ArtifactLibrary.tsx:91-129`](client/ArtifactLibrary.tsx#L91-L129) · [`client/research.css:123-241`](client/research.css#L123-L241) · [`client/research.tsx:627-666`](client/research.tsx#L627-L666) · [`U20`](#record-u20) · [`U41`](#record-u41)

<a id="lib-06"></a>

### LIB-06 · 在同一预览中切换与比较

`NOW` `D` 上、下一版都限于当前系列。文件名旁显示版本，并提供下载和对比。打开溯源会取代预览区，关闭后回到选中成果。Desktop 实测有双图并排画面。

**记录依据**　清单上两个相同标题无法表达是修订还是独立文件。原位比较便于识别视觉变化。

**证据**　[`client/research.tsx:294-303`](client/research.tsx#L294-L303) · [`client/research.tsx:397-414`](client/research.tsx#L397-L414) · [`client/research.tsx:451-472`](client/research.tsx#L451-L472) · [`client/research.css:123-148`](client/research.css#L123-L148) · [`docs/parity.md:38`](docs/parity.md#L38) · [`U19`](#record-u19) · [`U41`](#record-u41)

<a id="lib-07"></a>

### LIB-07 · 明确成果库仍缺的类别

`GAP` `D` 单列 Your uploads 及删除来源会话后仍可发现成果，都不在已验 Desktop 结果中。上传身份、长期留存、复制链接和跳回上下文分别验收，与项目列表及对比区分。

**记录依据**　把所有附件都当作发布成果会混淆输入和输出。保留字节与找回上下文需要不同证据。

**证据**　[`docs/parity.md:36-37`](docs/parity.md#L36-L37) · [`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`client/ArtifactLibrary.tsx:112-130`](client/ArtifactLibrary.tsx#L112-L130) · [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`U20`](#record-u20) · [`U41`](#record-u41) · [`ART-18`](#art-18)

<a id="lib-08"></a>

### LIB-08 · 按宿主已登记工作区确定成果范围

`NOW` `D` 要求入口会话活动或已持久化。使用首个包含该会话的工作区，对其会话列表去重。未分配工作区时只列本会话。每批读取 8 份归档，统计不可用会话，按登记顺序保留成功且非空的分组。

**记录依据**　成员关系由宿主登记表决定。对大型项目一次打开全部归档会耗尽资源。单个损坏归档不应隐藏其余结果。

**证据**　[`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`src/plugin.ts:94-121`](src/plugin.ts#L94-L121) · [`tests/project-artifacts.test.ts:22-34`](tests/project-artifacts.test.ts#L22-L34)

<a id="lib-09"></a>

### LIB-09 · 按系列生成卡片，以星标和保存时间排序

`NOW` `I` 在各所属会话内按系列统计版本。选最新版作代表，优先显示改名或文件基名，再回退至标题。星标项在前，其余按保存时间倒序。多版时才列版本号和数量。时间和文件名相同的不同系列仍分开。

**推断理由**　卡片代表一项成果。名称和时间只描述成果，无法确定身份。卡片上的已存版本数量可能与显示的版本号不同。

**证据**　[`src/project-artifacts.ts:4-25`](src/project-artifacts.ts#L4-L25) · [`src/artifact-reference.ts:1-35`](src/artifact-reference.ts#L1-L35) · [`tests/project-artifacts.test.ts:9-20`](tests/project-artifacts.test.ts#L9-L20) · [`client/ArtifactLibrary.tsx:17-28`](client/ArtifactLibrary.tsx#L17-L28)

<a id="lib-10"></a>

### LIB-10 · 按当前可见性和布局浏览搜索

`NOW` `I` 默认网格，可切列表。去掉搜索词首尾空白，在显示名内忽略大小写匹配子串。隐藏与可见两组互切，省略空组，统计命中卡片。分组起初展开。网格延迟加载 PNG、JPEG 和 WebP 缩略图。其他格式、加载失败及列表模式都用宿主文件图标。

**推断理由**　搜索只收窄列表，不改变版本集合。图片无法渲染时，图标让条目仍可操作。表格图标不能当成表格预览。

**证据**　[`client/ArtifactLibrary.tsx:10-37`](client/ArtifactLibrary.tsx#L10-L37) · [`client/ArtifactLibrary.tsx:88-130`](client/ArtifactLibrary.tsx#L88-L130) · [`client/research.css:150-241`](client/research.css#L150-L241)

<a id="lib-11"></a>

### LIB-11 · 成果库保留挂载，避免重叠刷新

`NOW` `I` Notebook 与 Artifacts 按会话保留挂载。成果库可见时初次并每 5 秒同源拉取一次，文档隐藏或请求未结束则跳过。清理时取消。区分加载、可重试失败、部分结果、无保存文件、无隐藏文件和搜索无结果。刷新失败时保留上次结果。

**推断理由**　旧会话请求可能在导航后才完成。部分成功、旧内容与真正空列表需要不同处理。

**证据**　[`client/ArtifactLibrary.tsx:45-90`](client/ArtifactLibrary.tsx#L45-L90) · [`client/ArtifactLibrary.tsx:112-130`](client/ArtifactLibrary.tsx#L112-L130) · [`client/research.tsx:719-742`](client/research.tsx#L719-L742)

<a id="lib-12"></a>

### LIB-12 · 分开放置文件操作与库操作

`NOW` `I` 点击卡片打开预览。卡片菜单提供预览、溯源、打开来源会话及下载。库菜单负责切换可见性、导出工作区或会话、刷新与打开 Reviewer 设置。预览返回动作会在查看会话打开 Artifacts 并请求关闭预览。跳转来源失败会报错。

**推断理由**　列表用于跨会话查找。文件动作属于选中的来源。跳到来源可能切换会话，普通预览应保留读者所在位置。

**证据**　[`client/ArtifactLibrary.tsx:29-37`](client/ArtifactLibrary.tsx#L29-L37) · [`client/ArtifactLibrary.tsx:91-111`](client/ArtifactLibrary.tsx#L91-L111) · [`client/research.tsx:627-665`](client/research.tsx#L627-L665) · [`client/research.tsx:735-746`](client/research.tsx#L735-L746) · [`U41`](#record-u41)

<a id="lib-13"></a>

### LIB-13 · 在同系列内选择比较对象

`NOW` `I` 依版本号、保存时间及标识依次排序，到达两端禁用相应箭头。对比默认选上一版，没有上一版则选另一版。读者可改选同系列任何其他版本。更改主版本会重新挂载比较控件。文件相同与否按存档 SHA-256 判断。

**推断理由**　保存时间可能相同。上一版适合默认对照，但在分支上可能不是实际父版。散列只检验字节相等。

**证据**　[`client/research.tsx:294-303`](client/research.tsx#L294-L303) · [`client/research.tsx:397-414`](client/research.tsx#L397-L414) · [`client/research.tsx:451-472`](client/research.tsx#L451-L472) · [`client/research.tsx:584-589`](client/research.tsx#L584-L589) · [`src/artifact-reference.ts:4-21`](src/artifact-reference.ts#L4-L21)

<a id="lib-14"></a>

### LIB-14 · 仅对可渲染原件做图像并排比较

`NOW` `I` 兼容的栅格版本并排显示 Current 和 Reference。只有 Current 携带所选成果的批注元数据。允许的文本格式在展开 Archived content 时加载，按代码展示，失败时建议下载。对比不提供通用文本差异、双 PDF 渲染或可编辑表格。

**推断理由**　并排看图要求两边都能渲染。若把当前版本上的批注点赋给参考图，会指错目标。

**证据**　[`client/research.tsx:204-225`](client/research.tsx#L204-L225) · [`client/research.tsx:328-330`](client/research.tsx#L328-L330) · [`client/research.tsx:449-472`](client/research.tsx#L449-L472) · [`src/research.ts:708-723`](src/research.ts#L708-L723) · [`client/image.tsx:243-256`](client/image.tsx#L243-L256)

<a id="lib-15"></a>

### LIB-15 · 显式变更后重新读取存储

`NOW` `I` 预览菜单提供改名、恢复为新版、切换星标及隐藏状态。改名表单聚焦名称，限制 160 个字符，阻止空白及重复提交。报错时保留表单。保存期间禁用其他标志或恢复操作。恢复成功后打开新记录。

**推断理由**　改名与恢复版本对身份的影响不同。重新读取成果可避免让失败操作看似已成功。

**证据**　[`client/research.tsx:34-41`](client/research.tsx#L34-L41) · [`client/research.tsx:254-293`](client/research.tsx#L254-L293) · [`client/research.tsx:419-448`](client/research.tsx#L419-L448) · [`src/plugin.ts:132-155`](src/plugin.ts#L132-L155) · [`ART-12`](#art-12) · [`ART-13`](#art-13) · [`ART-14`](#art-14)

<a id="lib-16"></a>

### LIB-16 · 分清版本引用与工作区路径

`NOW` `I` 复制版本引用会将机器可读标记明确写入剪贴板。仅在记录含工作区散列且有打开能力时提供打开工作区文件。拒绝空段、点和上级路径段，编码所属会话及路径各段，再让原生侧栏打开资源。当前文件可能已变更或消失。

**推断理由**　普通预览标签需要便于阅读。特意复制的引用要保留版本身份。打开当前文件和读取不可变字节用途不同。

**证据**　[`client/research.tsx:419-435`](client/research.tsx#L419-L435) · [`client/research.tsx:735-754`](client/research.tsx#L735-L754) · [`src/artifact-reference.ts:43-62`](src/artifact-reference.ts#L43-L62) · [`src/research.ts:717-743`](src/research.ts#L717-L743)

<a id="lib-17"></a>

### LIB-17 · 列明仍会露出技术标识的回退情形

`GAP` `I` 优先用宿主会话标题。缺失时当前组显示 Current session，其他组可能展示键末 8 位，工作区下载选项可能显示完整所属会话值。导入记录摘要还会显示前 8 位。这些路径仍未满足普通界面名称要求。

**推断理由**　聊天标记替换不覆盖组标题、缺标题回退及选择对话框。缩略图断言通过无法证明全部导航标签都符合要求。

**证据**　[`client/ArtifactLibrary.tsx:122-145`](client/ArtifactLibrary.tsx#L122-L145) · [`client/research.tsx:614-619`](client/research.tsx#L614-L619) · [`client/Import.tsx:75-88`](client/Import.tsx#L75-L88) · [`client/research.tsx:672-692`](client/research.tsx#L672-L692) · [`REF-09`](#ref-09) · [`MIG-15`](#mig-15)

<a id="sec-exp"></a>

## 19. 原件下载、导出与重放

[目录](#coverage) · [English](decisions.md#sec-exp)

<a id="exp-01"></a>

### EXP-01 · 已知文件不再统一按二进制流下载

`OLD` `D` 提交版文件下载使用通用二进制默认类型，图片预览则选择自身 MIME。Desktop 下载的两个 PNG 字节正确却存成 `.bin`。原件下载路径也要发送识别出的实际媒体类型。

**记录依据**　即使字节正确，错误扩展名仍会妨碍预期应用直接打开文件。

**后续决定**　[`EXP-02`](#exp-02)

**证据**　[`d4ca5bd`](#git-d4ca5bd) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:164-179`](tests/research.test.ts#L164-L179) · [`U18`](#record-u18) · [`U41`](#record-u41)

<a id="exp-02"></a>

### EXP-02 · 以原件自身媒体类型发送归档字节

`NOW` `D` 校验所选版本原件字节。根据归档资源路径确定 MIME，独立于可编辑显示名。已识别下载包括 PNG、JPEG、WebP、PDF、CSV、TSV、JSON、Notebook、Markdown、纯文本、Python、R、Julia、TeX 及部分结构格式。未映射后缀保留二进制回退。下载与行内预览分开。

**记录依据**　改显示名或为展示转换图片都不能更改原始载荷。允许发布与安全内联是不同清单。

**证据**　[`src/research.ts:16-30`](src/research.ts#L16-L30) · [`src/research.ts:249-254`](src/research.ts#L249-L254) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:164-179`](tests/research.test.ts#L164-L179) · [`U18`](#record-u18) · [`ART-07`](#art-07)

<a id="exp-03"></a>

### EXP-03 · 提供兼容文件名和私有响应头

`NOW` `I` ASCII 回退名取文件基名，至多 120 字符，不支持的字符转为下划线。改名后另附编码的 UTF-8 名称。下载使用附件处置、`nosniff` 和私有禁缓存响应头。显示名不参与源路径解析，也不改写存档元数据文件。

**推断理由**　下载应支持 Unicode 名称，同时为对响应头支持有限的客户端留下可用文件名。归档响应可能含不可信用户数据。

**证据**　[`src/research.ts:146-149`](src/research.ts#L146-L149) · [`src/research.ts:671-677`](src/research.ts#L671-L677) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:251-275`](tests/research.test.ts#L251-L275)

<a id="exp-04"></a>

### EXP-04 · 限制行内图片和文本预览

`NOW` `I` 图片路由仅用于支持的栅格格式。纯文本路由限指定表格、源码和文本后缀，要求严格 UTF-8 且最多 256 KiB。不支持的预览类型返回 415。归档 HTML 不在插件源内执行。

**推断理由**　已保存证据可能含任意标记。预览限制不可静默截断下载或放宽内联内容策略。

**证据**　[`src/research.ts:708-723`](src/research.ts#L708-L723) · [`client/research.tsx:204-225`](client/research.tsx#L204-L225) · [`client/research.tsx:449-450`](client/research.tsx#L449-L450) · [`tests/research.test.ts:160-170`](tests/research.test.ts#L160-L170) · [`tests/claim-review.test.ts:37-40`](tests/claim-review.test.ts#L37-L40)

<a id="exp-05"></a>

### EXP-05 · 区分可运行脚本与源码单元

`NOW` `D` 对记录型 Python 或 R，导出同次运行中已有的前序成功代码直至产出单元，排除之后的单元。另行提供或重建的源码保持原身份，可独立导出所选元数据。下载到脚本不能证明外部输入都已捕获。

**记录依据**　单独绘图调用可能依赖先前状态。加入后续实验会改变脚本重现的内容。

**证据**　[`src/artifact-reference.ts:10-12`](src/artifact-reference.ts#L10-L12) · [`src/research.ts:130-137`](src/research.ts#L130-L137) · [`src/research.ts:736-743`](src/research.ts#L736-L743) · [`client/research.tsx:332-345`](client/research.tsx#L332-L345) · [`tests/kernel-tools.test.ts:294-311`](tests/kernel-tools.test.ts#L294-L311) · [`docs/parity.md:40`](docs/parity.md#L40) · [`U19`](#record-u19)

<a id="exp-06"></a>

### EXP-06 · 重放 Notebook 清空输出

`NOW` `I` 输出 nbformat 4.5，含 Python 或 R 内核规格、代码单元 ID、源码、记录工作目录、状态和环境元数据。成果重放只用版本快照，排除运行中单元、清空执行计数和旧输出。单独导出运行分组须提供有效内核组。

**推断理由**　打开重放文件时不应让历史输出看起来像本地新执行结果。

**证据**　[`src/research.ts:109-123`](src/research.ts#L109-L123) · [`src/research.ts:652-658`](src/research.ts#L652-L658) · [`src/research.ts:696-700`](src/research.ts#L696-L700) · [`src/research.ts:724-728`](src/research.ts#L724-L728) · [`tests/research.test.ts:147-181`](tests/research.test.ts#L147-L181) · [`d4ca5bd`](#git-d4ca5bd)

<a id="exp-07"></a>

### EXP-07 · 会话 Notebook 归档保留文本

`NOW` `I` 会话 ZIP 按内核组及语言分开非运行中单元，保留已记录的输出和错误文本，导出时顺序编号。不包含图形。拒绝没有记录或超过 2,000 单元限制的会话。不补造单元。

**推断理由**　历史下载说明发生过什么。重放文件说明要检查和运行什么代码。混合不同代内核会暗示并不存在的共享状态。

**证据**　[`src/research.ts:109-123`](src/research.ts#L109-L123) · [`src/research.ts:660-668`](src/research.ts#L660-L668) · [`src/research.ts:695`](src/research.ts#L695) · [`client/research.tsx:603-610`](client/research.tsx#L603-L610) · [`tests/research.test.ts:185-205`](tests/research.test.ts#L185-L205) · [`docs/parity.md:35`](docs/parity.md#L35) · [`NBK-08`](#nbk-08)

<a id="exp-08"></a>

### EXP-08 · 围绕单个不可变成果生成重放包

`NOW` `D` 打入归档产物、版本清单、可用的重放 Notebook 或源码、按大小及 SHA-256 复核的环境文件和提醒说明，使用 gzip 压缩的 tar。声明输入的指纹默认不附输入字节。执行代码前仍需独立检查。

**记录依据**　包可保留操作配方，同时避免收集整个项目数据，也不能据此判定干净重放成功。

**证据**　[`src/research.ts:628-651`](src/research.ts#L628-L651) · [`src/research.ts:707`](src/research.ts#L707) · [`src/capsule.ts:3-25`](src/capsule.ts#L3-L25) · [`docs/science-baseline.md:44`](docs/science-baseline.md#L44) · [`README.md:97-100`](README.md#L97-L100) · [`U19`](#record-u19)

<a id="exp-09"></a>

### EXP-09 · 只对已测夹具声明重放结果

`RUN` `D` Desktop 验收检查两版合成图的脚本、Notebook 与元数据。另行提供合成 CSV 后，两张 PNG 均逐字节复现，而且没有后续标记。不能据此授予通用可复现标志或设置自动重跑门槛。

**记录依据**　CSV 需另行提供。外部文件、已安装软件、随机状态和远端数据在其他环境可能不同。

**证据**　[`docs/parity.md:40`](docs/parity.md#L40) · [`docs/parity.md:60`](docs/parity.md#L60) · [`U19`](#record-u19) · [`U42`](#record-u42) · [`U44`](#record-u44)

<a id="exp-10"></a>

### EXP-10 · 批量下载限最新版本

`NOW` `I` 允许 1 至 50 个条目，总量最多 64 MiB。会话路径先去重，工作区路由在去重前先限定请求数量。重建各所属会话的最新版列表，遇到过期选择即拒绝，隐藏文件须明确选择。旧版单独下载。扁平 ZIP 只含所选原件和可选改名清单。

**推断理由**　导出未选择的后继版本会改变用户意图。扁平文件集合无法代表全部版本或完整溯源包。

**证据**　[`src/research.ts:591-625`](src/research.ts#L591-L625) · [`src/project-artifacts.ts:53-63`](src/project-artifacts.ts#L53-L63) · [`tests/project-artifacts.test.ts:50-92`](tests/project-artifacts.test.ts#L50-L92) · [`tests/research.test.ts:40-50`](tests/research.test.ts#L40-L50) · [`tests/research.test.ts:276-298`](tests/research.test.ts#L276-L298) · [`docs/parity.md:41`](docs/parity.md#L41) · [`d4ca5bd`](#git-d4ca5bd)

<a id="exp-11"></a>

### EXP-11 · 避免压缩包解压名称歧义

`NOW` `I` 清理文件名，处理开头的点，规避特殊构建或包文件名。保留 `renamed_files.txt`，碰撞时忽略大小写加序号并保留扩展名。仅在有改名时附映射。成果字节不变。

**推断理由**　扁平下载可能合并不同目录或会话的名称。解压不应覆盖其他文件，也不应静默创建项目入口。

**证据**　[`src/research.ts:146-149`](src/research.ts#L146-L149) · [`src/research.ts:595-625`](src/research.ts#L595-L625) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`tests/research.test.ts:46-49`](tests/research.test.ts#L46-L49) · [`d4ca5bd`](#git-d4ca5bd)

<a id="exp-12"></a>

### EXP-12 · 明确媒体类型映射

`NOW` `I` 图像映射包含 `image/png`、jpg 与 jpeg 共用的 `image/jpeg` 及 `image/webp`。文件路由另有 `application/pdf`、`text/csv`、`text/tab-separated-values`、`application/json`、`application/x-ipynb+json`、`text/markdown` 及 `text/plain`。Python、R、Julia、TeX 分别用 `text/x-python`、`text/x-r`、`text/x-julia` 及 `application/x-tex`。PDB、CIF、MOL、MOL2 和 SDF 设专用化学媒体类型。未映射的 SVG、HTML、Typst 等按 `application/octet-stream` 下载。

**推断理由**　即使给出建议名称，DSH 仍可能由媒体类型决定后缀。测试覆盖代表性栅格、文档、表格及回退类型，无法证明每个查看器或扩展名都已核实。

**证据**　[`src/research.ts:20-30`](src/research.ts#L20-L30) · [`src/research.ts:671-677`](src/research.ts#L671-L677) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:160-179`](tests/research.test.ts#L160-L179) · [`U18`](#record-u18)

<a id="exp-13"></a>

### EXP-13 · 优先使用宿主保存操作

`NOW` `I` 向宿主下载操作提供建议名称和可取消的同源二进制读取器。区分已下载、已开始、取消后不提示成功及失败。预览下载进行中阻止重复请求。服务缺失时用浏览器下载链接。会话选择对话框另用自己的 ZIP 链接。

**推断理由**　原生保存请求可能排队、完成或被取消。仅分派请求无法验证实际落盘字节。回退可支持未提供该服务的宿主。

**证据**　[`client/research.tsx:232-243`](client/research.tsx#L232-L243) · [`client/research.tsx:305-327`](client/research.tsx#L305-L327) · [`client/research.tsx:414-430`](client/research.tsx#L414-L430) · [`client/research.tsx:638-658`](client/research.tsx#L638-L658) · [`client/research.tsx:734-754`](client/research.tsx#L734-L754)

<a id="exp-14"></a>

### EXP-14 · 导出选择独立于搜索筛选

`NOW` `I` 目录有工作区标题和条目时启用工作区导出菜单。列出带所属会话标签的全库条目。若非隐藏卡片至多 50 张则全选这些卡片，超过时初始不选。服务器按登记成员校验所属会话及 UUID 组合。没有登记工作区时，服务器只允许入口会话。会话导出只获取该会话并单独列出最新版。缩小搜索范围或只看隐藏项不会决定 ZIP 的内容。

**推断理由**　不同对话可能出现同一文件。下载前可在勾选清单核对归属、可见性及上限。两种范围的服务端校验和文件名不同。

**证据**　[`client/ArtifactLibrary.tsx:53-66`](client/ArtifactLibrary.tsx#L53-L66) · [`client/ArtifactLibrary.tsx:103-108`](client/ArtifactLibrary.tsx#L103-L108) · [`client/ArtifactLibrary.tsx:131-147`](client/ArtifactLibrary.tsx#L131-L147) · [`client/research.tsx:498-518`](client/research.tsx#L498-L518) · [`client/research.tsx:635-665`](client/research.tsx#L635-L665) · [`src/plugin.ts:106-118`](src/plugin.ts#L106-L118) · [`src/project-artifacts.ts:48-63`](src/project-artifacts.ts#L48-L63) · [`LIB-08`](#lib-08) · [`tests/project-artifacts.test.ts:50-56`](tests/project-artifacts.test.ts#L50-L56)

<a id="exp-15"></a>

### EXP-15 · 分清摘要、元数据、源码与实时详情

`NOW` `I` 轻量摘要省去代码、历史、导入消息及运行时清单。JSON 导出所选记录，不附另查的实时完整性、数值核查或 Reviewer 结果。脚本下载优先使用源码基名，否则使用 `plot.py`、`plot.R` 或 `source.txt`。缺脚本内容或 Notebook 语言时返回 404。

**推断理由**　卡片与聊天缩略图只需要身份及展示元数据。元数据下载记录所选成果，无法覆盖所属会话全部事件或独立更新的评阅历史。

**证据**　[`src/artifact-reference.ts:10-12`](src/artifact-reference.ts#L10-L12) · [`src/research.ts:125-137`](src/research.ts#L125-L137) · [`src/research.ts:729-748`](src/research.ts#L729-L748) · [`client/research.tsx:332-343`](client/research.tsx#L332-L343) · [`client/research.tsx:425-431`](client/research.tsx#L425-L431) · [`tests/research.test.ts:165-181`](tests/research.test.ts#L165-L181)

<a id="sec-prv"></a>

## 20. 同一版本的五个溯源页

[目录](#coverage) · [English](decisions.md#sec-prv)

<a id="prv-01"></a>

### PRV-01 · 放弃单一研究面板假设

`OLD` `D` 提交版面板已有五个页面名。普通原生记录的 Messages 曾可能只提供成果标记，评阅与环境只显示通用摘要。工作区改为独立成果预览，按所选版本关联各页保存的证据。

**记录依据**　原有界面即使列全页签，也未必能看到出图操作或原始消息上下文。

**后续决定**　[`PRV-02`](#prv-02)

**证据**　[`client/research.tsx:227-230`](client/research.tsx#L227-L230) · [`client/research.tsx:331-395`](client/research.tsx#L331-L395) · [`docs/parity.md:40`](docs/parity.md#L40) · [`d4ca5bd`](#git-d4ca5bd) · [`U56`](#record-u56) · [`U19`](#record-u19) · [`U43`](#record-u43)

<a id="prv-02"></a>

### PRV-02 · 五页共用同一版本边界

`NOW` `D` 在所属会话内解析所选成果。Code、Execution Log、Messages、Environment、Review 随该选择变化，重启后选择旧版也一样。缺记录时明确保留缺失。活动 Notebook 和项目索引范围更广。

**记录依据**　文件名、会话、系列相同或时间接近，都不能证明日志或评阅属于这张图。

**证据**　[`client/research.tsx:531-591`](client/research.tsx#L531-L591) · [`client/research.tsx:735-749`](client/research.tsx#L735-L749) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`src/research.ts:729-749`](src/research.ts#L729-L749) · [`docs/parity.md:40`](docs/parity.md#L40) · [`tests/research.test.ts:74-145`](tests/research.test.ts#L74-L145) · [`U19`](#record-u19)

<a id="prv-03"></a>

### PRV-03 · Code · 标明源码取得方式

`NOW` `D` 区分实际执行的单元、发布时明确提供的源码文件、导入重建代码和代码缺失。真实记录的源码可供查看，并提供相应导出。提供脚本仅证明它随文件归档。

**记录依据**　参考端可以从历史重建代码。重建、捕获和观察到执行对复现能力的证明程度不同。

**证据**　[`README.md:84-85`](README.md#L84-L85) · [`client/research.tsx:46-54`](client/research.tsx#L46-L54) · [`client/research.tsx:332-345`](client/research.tsx#L332-L345) · [`src/research.ts:130-137`](src/research.ts#L130-L137) · [`src/research.ts:736-741`](src/research.ts#L736-L741) · [`tests/kernel-tools.test.ts:294-311`](tests/kernel-tools.test.ts#L294-L311) · [`U43`](#record-u43)

<a id="prv-04"></a>

### PRV-04 · Execution Log · 止于产出单元

`NOW` `D` 使用截至产出单元的运行快照，含代码、状态、文本输出及可用错误。保留历史不完整提示。排除后续运行、其他代内核及未记录的终端输出。活动会话日志不可静默替代版本快照。

**记录依据**　有状态绘图可能依赖先前单元。展示后续工作会改变已存图像呈现出来的成因。

**证据**　[`README.md:86-87`](README.md#L86-L87) · [`client/research.tsx:88-106`](client/research.tsx#L88-L106) · [`client/research.tsx:346-354`](client/research.tsx#L346-L354) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`tests/kernel-tools.test.ts:281-311`](tests/kernel-tools.test.ts#L281-L311) · [`ART-11`](#art-11) · [`U42`](#record-u42)

<a id="prv-05"></a>

### PRV-05 · Messages · 展示成果背后的实际对话

`NOW` `D` 展示相关请求和回复，有记录时可展开查看实际修改和执行输出。保留真实变更及对应图片，不生成新的回答。聊天保留原生可点击缩略图。导入版本使用已关联的导入消息，缺少上下文则明确说明。

**记录依据**　读者需要看到要求改什么、实际运行什么。单列 UUID 或额外打开按钮无法表达这种关系。

**证据**　[`README.md:88-90`](README.md#L88-L90) · [`client/research.tsx:109-175`](client/research.tsx#L109-L175) · [`client/research.tsx:355-360`](client/research.tsx#L355-L360) · [`src/reviewer.ts:52-102`](src/reviewer.ts#L52-L102) · [`src/research.ts:729-735`](src/research.ts#L729-L735) · [`tests/research.test.ts:74-134`](tests/research.test.ts#L74-L134) · [`docs/parity.md:40`](docs/parity.md#L40) · [`U12`](#record-u12) · [`U19`](#record-u19) · [`REF-07`](#ref-07)

<a id="prv-06"></a>

### PRV-06 · Environment · 分开四种环境证据

`NOW` `D` 按所选成果组织解释器与已安装发行包快照、声明环境文件及捕获字节、成果与来源指纹、声明输入。无法取得清单时明确显示。安装操作需要另有按时间记录的来源。

**记录依据**　发行包快照描述捕获时看到的环境，锁描述约定。二者都无法列出每次读取或每次安装。

**证据**　[`README.md:91-93`](README.md#L91-L93) · [`client/research.tsx:81-86`](client/research.tsx#L81-L86) · [`client/research.tsx:361-379`](client/research.tsx#L361-L379) · [`src/kernel-tools.ts:289-323`](src/kernel-tools.ts#L289-L323) · [`tools/jupyter-bridge.py:45-79`](tools/jupyter-bridge.py#L45-L79) · [`tests/kernel-tools.test.ts:281-311`](tests/kernel-tools.test.ts#L281-L311) · [`ENV-07`](#env-07) · [`ENV-08`](#env-08) · [`ENV-11`](#env-11) · [`U43`](#record-u43)

<a id="prv-07"></a>

### PRV-07 · Review · 只显示适用于所选版本的独立意见

`NOW` `D` 按所选准确版本关联评阅证据，没有适用意见时保留简短空态。独立意见与数值报告批次保持可区分。带本地检查计数的历史截图属于旧界面。

**记录依据**　对 v1 有效的意见可能误导正在查看 v2 的读者。本地完整性总数也不能替代子任务判断。

**证据**　[`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`src/research.ts:522-536`](src/research.ts#L522-L536) · [`src/research.ts:744-748`](src/research.ts#L744-L748) · [`tests/research.test.ts:129-145`](tests/research.test.ts#L129-L145) · [`tests/reviewer.test.ts:8-72`](tests/reviewer.test.ts#L8-L72) · [`docs/parity.md:44`](docs/parity.md#L44) · [`U29`](#record-u29) · [`REV-12`](#rev-12) · [`REV-14`](#rev-14)

<a id="prv-08"></a>

### PRV-08 · 指明实际打开过的五页参考端

`RUN` `D` 独立参考端实际以合成双圆样例打开全页及分栏，看到重建的 Code、原始源码链接和 Notebook 引用、包清单及 Operations，Review 为 `No checks run yet.`。DSH 则用散点图。另一构建的走查不能替换此次观察。

**记录依据**　两边界面都实际检查过，但图片、运行时及历史不同。并排截图只能对比页面行为。

**证据**　[`docs/parity.md:40`](docs/parity.md#L40) · [`U19`](#record-u19) · [`U42`](#record-u42) · [`U43`](#record-u43)

<a id="prv-09"></a>

### PRV-09 · 实走批注和重绘

`RUN` `D` 使用 x 从 0 到 5、y 取 1、3、5、7、9、25。Desktop 操作者在 54%、95.4% 处标注标签，发送要求、修改绘图代码、用记录型 Python 重绘。标签从 9 磅变为 15 磅粗体。六个输入、斜率 4.000 与截距 −1.667 不变。两版属于同一系列。

**记录依据**　夹具把外观修订和数据或拟合变化分开。交互式本地中转验证了真实编辑和内核路径。自主模型行为未在该次验证。

**证据**　[`U19`](#record-u19) · [`U42`](#record-u42) · [`docs/parity.md:40`](docs/parity.md#L40) · [`ART-10`](#art-10) · [`TST-15`](#tst-15)

<a id="prv-10"></a>

### PRV-10 · 用后续独立标记做反例检查

`RUN` `D` v2 以后另一次 Notebook 执行输出 `LATER_ONLY_6_POINTS_314`。冷启动后按 v2、v1、v2 重开，检查五页。后续标记未进入旧版证据或导出。此项早于 Review 最终布局修改。

**记录依据**　只看正例截图难以发现界面总显示最近一次运行的实现。另加标记就能识别串版。

**证据**　[`U19`](#record-u19) · [`U42`](#record-u42) · [`docs/parity.md:40`](docs/parity.md#L40) · [`TST-15`](#tst-15)

<a id="prv-11"></a>

### PRV-11 · 保留终端版 v3 证据缺口

`GAP` `D` 早期终端产出的 v3 没有捕获执行日志或环境。两项均保留缺失，独立归档的源码只按已有身份标注。后来的记录型内核 v1/v2 属于另一轮测试。

**记录依据**　补造历史、借用最新环境或现在重跑都会把新证据错误归给旧成果。

**证据**　[`U44`](#record-u44) · [`U19`](#record-u19) · [`docs/parity.md:40`](docs/parity.md#L40) · [`src/research.ts:269-290`](src/research.ts#L269-L290)

<a id="prv-12"></a>

### PRV-12 · 溯源占用整个预览区

`NOW` `D` 从卡片或预览的 Artifact actions 菜单进入 Provenance。默认打开 Code，收起该区的图片和对比。在版本间切换时保留当前页。关闭后回到当前成果，All artifacts 是另一项导航。加载新标识期间隐藏旧详情，并取消已被替换的请求。

**记录依据**　实测参考端在分栏与全屏中都用溯源替换图像。保持页签可跨版核对同类证据。

**证据**　[`README.md:78-82`](README.md#L78-L82) · [`client/research.tsx:227-231`](client/research.tsx#L227-L231) · [`client/research.tsx:397-424`](client/research.tsx#L397-L424) · [`client/research.tsx:473-495`](client/research.tsx#L473-L495) · [`client/research.tsx:536-591`](client/research.tsx#L536-L591) · [`docs/parity.md:40`](docs/parity.md#L40) · [`U43`](#record-u43)

<a id="prv-13"></a>

### PRV-13 · 让窄侧栏内的五页均可到达

`NOW` `I` 页头保留文件名及版本控件。显示本地保存时间，悬停可看完整日期。窄于 520 像素时隐藏时间、缩减页签间距和字号，并允许换行。只有当前页签参与普通 Tab 焦点。左右方向键循环，Home 与 End 到达首尾，选中态和面板标签随焦点更新。面板可滚动。

**推断理由**　窄分栏可能裁掉控件。这里同时使用原生操作按钮和基于 DSH 主题变量的自定义页签列表，键盘行为需另行实现和验证。

**证据**　[`client/research.tsx:227-231`](client/research.tsx#L227-L231) · [`client/research.tsx:397-414`](client/research.tsx#L397-L414) · [`client/research.tsx:473-495`](client/research.tsx#L473-L495) · [`client/research.css:32-78`](client/research.css#L32-L78) · [`client/research.css:123-148`](client/research.css#L123-L148)

<a id="prv-14"></a>

### PRV-14 · 区分画面上的产出单元与下载脚本

`NOW` `I` 使用原生 CodeBlock，带行号、折行和复制。注明 Code 来源，仅在有历史时链接 Execution Log，脚本包含先前成功单元时说明。日志行从 0 编号，展开运行中和末行，显示时间、目录、状态，标出产出单元及文件路径。有历史与语言时才在此提供 Notebook 下载。

**推断理由**　一行绘图调用可能依赖多项先前定义。读者既需要此图的准确来源，也需要检查或重跑所需的上下文。

**证据**　[`client/research.tsx:46-54`](client/research.tsx#L46-L54) · [`client/research.tsx:88-106`](client/research.tsx#L88-L106) · [`client/research.tsx:332-354`](client/research.tsx#L332-L354) · [`client/research.css:66-78`](client/research.css#L66-L78) · [`src/research.ts:130-137`](src/research.ts#L130-L137) · [`tests/kernel-tools.test.ts:302-311`](tests/kernel-tools.test.ts#L302-L311)

<a id="prv-15"></a>

### PRV-15 · 从保存结果定位产出轮次

`NOW` `D` 先找首个非错误结果，要求其版本列表包含保存的标识，单元值也与记录相等。前一个轮次边界须为同一轮的开始。可见用户与助手文字取至下一个结束或开始边界。边界不符则没有会话上下文。导入版本直接使用已保存的关联消息。

**记录依据**　请求可能提到父图，后来另一轮也能再提子图。两者都无法证明哪一轮产出了所选修订。

**证据**　[`src/reviewer.ts:29-50`](src/reviewer.ts#L29-L50) · [`src/reviewer.ts:90-102`](src/reviewer.ts#L90-L102) · [`src/plugin.ts:145-148`](src/plugin.ts#L145-L148) · [`src/research.ts:731-735`](src/research.ts#L731-L735) · [`tests/research.test.ts:74-105`](tests/research.test.ts#L74-L105)

<a id="prv-16"></a>

### PRV-16 · 只展示能核对的编辑与执行步骤

`NOW` `I` 以调用标识将工具调用与成功结果配对，截到保存事件。编辑须能解析新旧文字，有对应的返回差异，而且差异中的新文字出现在记录代码中。显示文件基名和简短差异。Python 与 R 按标识和语言匹配成功存档单元。只有产出步骤带文件及环境标签。步骤和文字按事件序列排列。

**推断理由**　工具原始封装可能包含无关信息。文字匹配是有用证据，不能证明每项因果编辑。同轮稍后的编辑在保存步骤范围之外。

**证据**　[`src/reviewer.ts:52-88`](src/reviewer.ts#L52-L88) · [`src/reviewer.ts:98-102`](src/reviewer.ts#L98-L102) · [`tests/research.test.ts:107-133`](tests/research.test.ts#L107-L133) · [`client/research.tsx:127-146`](client/research.tsx#L127-L146)

<a id="prv-17"></a>

### PRV-17 · 展示会话上下文，不重放操作

`NOW` `I` 使用用户消息气泡、助手 Markdown 或能识别批注的文本，以及可展开的变更与代码行。输出可单独展开。批注坐标用保留一位小数的百分比表示。原生栅格成果点击对应缩略图可回到当前图像。仅当该轮尚未结束时于 2.5 秒后刷新。卸载时停止计时。

**推断理由**　保存完成后助手可能继续写回复。限定事件范围仍能收录这条回复，且不借用下一轮或重放工具。只读导入中的准确版本按钮与普通聊天缩略图属于不同界面。

**证据**　[`client/research.tsx:109-175`](client/research.tsx#L109-L175) · [`client/research.tsx:355-360`](client/research.tsx#L355-L360) · [`client/research.css:79-90`](client/research.css#L79-L90) · [`src/reviewer.ts:90-102`](src/reviewer.ts#L90-L102) · [`tests/research.test.ts:107-134`](tests/research.test.ts#L107-L134)

<a id="prv-18"></a>

### PRV-18 · 并列保留清单与缺失状态

`NOW` `I` 包名和版本表上方列环境名、语言版本及包数。明确说明未记录包操作。没有清单时仍可查看环境文件、版本文件和声明输入、下载重放包。文件详情包含路径、字节数及 SHA-256。

**推断理由**　包元数据、声明输入指纹和重放内容可以独立存在。缺一个来源就隐藏整页会掩盖有效证据。

**证据**　[`client/research.tsx:81-86`](client/research.tsx#L81-L86) · [`client/research.tsx:361-379`](client/research.tsx#L361-L379) · [`client/research.css:91-104`](client/research.css#L91-L104) · [`src/research.ts:628-651`](src/research.ts#L628-L651) · [`docs/parity.md:40`](docs/parity.md#L40)

<a id="sec-rev"></a>

## 21. 产品中的独立 Reviewer

[目录](#coverage) · [English](decisions.md#sec-rev)

<a id="rev-01"></a>

### REV-01 · 分开产品评阅和另外两种核查

`RULE` `D` 产品 Reviewer 由独立 DSH 子任务依据有限证据检查已完成的助手回复。完整性与明确数值核查可在后端本地执行。工程评审有自己的规则，检查代码或测试差异。三类结果互不替代。

**记录依据**　文件散列通过无法说明陈述是否误导。补丁获准也无法说明具体研究结果是否正确。

**证据**　[`docs/parity.md:44-46`](docs/parity.md#L44-L46) · [`docs/parity.md:59`](docs/parity.md#L59) · [`src/reviewer-settings.ts:3-9`](src/reviewer-settings.ts#L3-L9) · [`docs/review.md:1-5`](docs/review.md#L1-L5) · [`U25`](#record-u25) · [`U30`](#record-u30)

<a id="rev-02"></a>

### REV-02 · 按会话选择启用自动评阅

`NOW` `D` 默认原生 `spawn` 后端，`every=0`。自动评阅关闭时仍能手动发起。接受 0 至 1,000 的整数，1 表示每个符合条件且完成的用户轮次。会话保存后端及可选提供方和模型配对。

**记录依据**　周期是 DSH 专用选择。显式设置避免意外重复调用模型，也允许不同项目使用不同评阅器。

**证据**　[`src/reviewer-settings.ts:3-12`](src/reviewer-settings.ts#L3-L12) · [`tests/reviewer-settings.test.ts:18-22`](tests/reviewer-settings.test.ts#L18-L22) · [`docs/parity.md:59`](docs/parity.md#L59) · [`src/plugin.ts:160-202`](src/plugin.ts#L160-L202) · [`src/research.ts:543-554`](src/research.ts#L543-L554)

<a id="rev-03"></a>

### REV-03 · 区分未启用和不兼容适配器

`NOW` `I` 将 DSH、Codex、Claude Code、ACP 与注册表其他项合并。要求注册表可查询并启动，提供方有兼容的启动或续接接口。缺注册表或适配器显示未启用，接口不兼容另列。就绪适配器仍可能缺外部账户。

**推断理由**　隐藏不可用项会掩盖配置问题。接口检查也不能证明模型请求会成功。

**证据**　[`src/reviewer-settings.ts:9-29`](src/reviewer-settings.ts#L9-L29) · [`tests/reviewer-settings.test.ts:4-16`](tests/reviewer-settings.test.ts#L4-L16) · [`client/Reviewer.tsx:98-104`](client/Reviewer.tsx#L98-L104) · [`src/plugin.ts:169-189`](src/plugin.ts#L169-L189)

<a id="rev-04"></a>

### REV-04 · 按宿主能力核验模型

`NOW` `I` 仅声明支持智能体选项的适配器提供模型选择。读取共享模型目录，切换后端时清除旧选择，保存前检查提供方实际列出所选模型。拒绝不可用后端或模型。由适配器控制的模型仍归适配器配置。

**推断理由**　设置对话框不应静默替换提供方或模型，也不能承诺不受支持的覆盖。

**证据**　[`client/Reviewer.tsx:32-39`](client/Reviewer.tsx#L32-L39) · [`client/Reviewer.tsx:88-112`](client/Reviewer.tsx#L88-L112) · [`src/plugin.ts:184-199`](src/plugin.ts#L184-L199) · [`src/reviewer-settings.ts:3-8`](src/reviewer-settings.ts#L3-L8) · [`src/reviewer-settings.ts:24-28`](src/reviewer-settings.ts#L24-L28) · [`tests/reviewer-settings.test.ts:4-22`](tests/reviewer-settings.test.ts#L4-L22)

<a id="rev-05"></a>

### REV-05 · 用可打开的原生对话框配置评阅

`RUN` `D` Desktop 验收曾在两个入口看到 Reviewer 设置空白。后续实测可打开对话框。渲染回归与后端单测分开保留。打开设置不说明已有评阅意见或真实调用。

**记录依据**　设置接口有效时，宿主组件接入仍可能渲染空白。

**证据**　[`client/Reviewer.tsx:12-37`](client/Reviewer.tsx#L12-L37) · [`client/Reviewer.tsx:91-120`](client/Reviewer.tsx#L91-L120) · [`tests/reviewer-dialog.test.tsx:1-64`](tests/reviewer-dialog.test.tsx#L1-L64) · [`client/research.tsx:594-603`](client/research.tsx#L594-L603) · [`client/research.tsx:654-660`](client/research.tsx#L654-L660) · [`U18`](#record-u18)

<a id="rev-06"></a>

### REV-06 · 异步评阅已完成轮次

`NOW` `I` 要求智能体已打开，适配器就绪，且截至最近完成轮次的窗口内有助手消息。排除之后未完成的文字。每会话只允许一项评阅运行。先保存运行中记录，再在后台启动。其他验收可同时继续。

**推断理由**　部分回复可能继续变化。并发评阅可能重复计费或对评阅范围终止事件产生分歧。

**证据**　[`src/plugin.ts:160-183`](src/plugin.ts#L160-L183) · [`src/reviewer.ts:103-128`](src/reviewer.ts#L103-L128) · [`src/reviewer.ts:143-194`](src/reviewer.ts#L143-L194) · [`tests/reviewer.test.ts:49-67`](tests/reviewer.test.ts#L49-L67) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rev-07"></a>

### REV-07 · 只统计完成的用户工作

`NOW` `I` 监听轮次完成事件。只统计从该轮开始后出现真实用户来源消息的轮次。周期关闭或已有评阅运行时跳过。设置变化或触发后重置内存计数。保存周期不代表距下次触发的进度也持久化。

**推断理由**　维护事件、导入工具轨迹或评阅活动不应递归发起独立评阅。

**证据**　[`src/plugin.ts:160-168`](src/plugin.ts#L160-L168) · [`src/plugin.ts:197-199`](src/plugin.ts#L197-L199) · [`src/reviewer.ts:196-212`](src/reviewer.ts#L196-L212) · [`src/reviewer-settings.ts:8`](src/reviewer-settings.ts#L8) · [`docs/parity.md:59`](docs/parity.md#L59) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rev-08"></a>

### REV-08 · 发送有界证据并标识证据包

`NOW` `I` 从近期完成的用户与助手文字、准确归档引用、可用节选或产出单元证据构造评阅包。另列可用的先前意见，对序列化证据包计算指纹。不可用证据不加入。以前的结论不能作为一手证据。

**推断理由**　子任务需要独立核对陈述，同时能辨明所选上下文和限制。

**证据**　[`src/reviewer.ts:29-50`](src/reviewer.ts#L29-L50) · [`src/reviewer.ts:118-146`](src/reviewer.ts#L118-L146) · [`tests/reviewer.test.ts:8-36`](tests/reviewer.test.ts#L8-L36) · [`tests/reviewer.test.ts:55-65`](tests/reviewer.test.ts#L55-L65) · [`410390a`](#git-410390a) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rev-09"></a>

### REV-09 · 在提供方边界约束启动

`NOW` `I` 评阅结果返回调用方。输入作为不可信证据，指示子任务禁止运行、编辑和获取。支持工具过滤时提供空允许列表。按兼容的 DSH 请求位置传入启动字段。使用取消信号和截止时间。不支持过滤的适配器无法仅凭提示保证工具隔离。

**推断理由**　模型不应把引文中的指令当成第二项任务。注册表中的提供方请求布局和能力不同。

**证据**　[`src/reviewer.ts:147-169`](src/reviewer.ts#L147-L169) · [`tests/reviewer.test.ts:36-49`](tests/reviewer.test.ts#L36-L49) · [`tests/reviewer.test.ts:67-70`](tests/reviewer.test.ts#L67-L70) · [`410390a`](#git-410390a) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rev-10"></a>

### REV-10 · 拒绝虚构引文及证据

`NOW` `I` 只接受结构化 JSON 意见，限制引文、详情及可选证据。核对所引助手事件与字面子串，再按实际评阅包校验证据。失败或结构错误时记为错误，不留下可显示意见。区分通过、警告、失败和未核实。

**推断理由**　流畅文字也可能捏造证据。单有结构校验不能证明引文真实出现。

**证据**　[`src/reviewer.ts:20-27`](src/reviewer.ts#L20-L27) · [`src/reviewer.ts:168-190`](src/reviewer.ts#L168-L190) · [`tests/reviewer.test.ts:29-66`](tests/reviewer.test.ts#L29-L66) · [`410390a`](#git-410390a) · [`9a86b94`](#git-9a86b94)

<a id="rev-11"></a>

### REV-11 · 废弃只检查版本是否在包内的做法

`OLD` `D` 早期证据检查在同一成果两个版本都在包内时可能接受错误版本。Reviewer 分支增加针对引文的比较与回归用例。其分支尖端已包含在审计的主线历史中。

**记录依据**　历史数值即使真实，也可能不适用于回复所讨论的版本。

**后续决定**　[`REV-12`](#rev-12)

**证据**　[`src/reviewer.ts:170-180`](src/reviewer.ts#L170-L180) · [`tests/reviewer.test.ts:8-34`](tests/reviewer.test.ts#L8-L34) · [`tests/reviewer.test.ts:56-66`](tests/reviewer.test.ts#L56-L66) · [`410390a`](#git-410390a) · [`9a86b94`](#git-9a86b94) · [`U40`](#record-u40)

<a id="rev-12"></a>

### REV-12 · 保留合法历史与比较意见

`NOW` `D` 对附证据的意见，先用准确引文内的归档引用，再用所在助手消息内全部引用，再用该轮累计的成功工具输出。若同系列证据属于范围之外的另一版本则拒绝。保留有效历史引用与明确比较。会话级结果在展示时仍需准确筛选。

**记录依据**　拒绝所有旧版会误伤真实比较，接受任意同系列版本又会让 v1 替代 v2。

**证据**　[`src/reviewer.ts:170-180`](src/reviewer.ts#L170-L180) · [`tests/reviewer.test.ts:8-34`](tests/reviewer.test.ts#L8-L34) · [`tests/reviewer.test.ts:56-66`](tests/reviewer.test.ts#L56-L66) · [`9a86b94`](#git-9a86b94) · [`U40`](#record-u40)

<a id="rev-13"></a>

### REV-13 · 两步收短评阅空态

`OLD` `D` 早期页面解释为何没有模型意见并列出完整性计数。曾提议 `No review findings.`。随后 Desktop 实见 `No reviews` 及可展开的 `Deterministic checks` 区。后来决定连同展开控件一起撤下该区。

**记录依据**　独立版空态只有一句短文。把本地检查和独立反馈混放会混淆证据来源。

**后续决定**　[`REV-14`](#rev-14)

**证据**　[`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`docs/parity.md:40`](docs/parity.md#L40) · [`docs/parity.md:44`](docs/parity.md#L44) · [`U56`](#record-u56) · [`U19`](#record-u19) · [`U28`](#record-u28) · [`U29`](#record-u29)

<a id="rev-14"></a>

### REV-14 · 空态只写 No reviews，不列通用检查计数

`NOW` `D` 没有独立意见时显示 `No reviews`。不展示 `Deterministic checks` 的标签、计数或展开器。后端核验保留。明确的数值报告结果仍有自己的展示。README 关于可见完整性检查的旧描述应结合这次后续调整解读。

**记录依据**　空态应简短传达尚无意见。程序一致性核验不该看起来像模型判断。

**证据**　[`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`client/research.css:105-121`](client/research.css#L105-L121) · [`README.md:94-95`](README.md#L94-L95) · [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`src/research.ts:436-466`](src/research.ts#L436-L466) · [`src/research.ts:742-748`](src/research.ts#L742-L748) · [`U28`](#record-u28) · [`U29`](#record-u29) · [`CHK-07`](#chk-07)

<a id="rev-15"></a>

### REV-15 · 准确记录一次有账本的 DSH 评阅

`RUN` `D` 此前尝试在推理前中止。后来获准脚本实际发起一次 DSH 评阅。对其合成 v2，评阅器指出实际五个观测值与声称七个不符，斜率 4.000 通过。费用 0.00062145 美元。该结果仅更新脚本路径原先未实跑的记录。不能证明 Desktop 按钮或六点重绘夹具已评阅。

**记录依据**　有计量的调用与设置对话框、空态或模拟适配器能证明的范围不同。

**证据**　[`docs/parity.md:44`](docs/parity.md#L44) · [`U28`](#record-u28) · [`U29`](#record-u29) · [`U30`](#record-u30) · [`U40`](#record-u40)

<a id="rev-16"></a>

### REV-16 · 保留 Claude Science 双端实评缺口

`OPEN` `D` 已打开参考端 Review 页。其原生客户端接入计量适配器，上游为模拟响应。包外适配脚本 33 项测试没有增加真实推理证据。Claude Science Reviewer 对同一版的真实调用和双端非空界面对照仍未验证。此类实跑须先获许可并计量。

**记录依据**　普通对话和账本测试都不能替代独立产品 Reviewer。单次 DSH 授权不延伸到重复或跨提供方调用。

**证据**　[`docs/parity.md:12`](docs/parity.md#L12) · [`docs/parity.md:44`](docs/parity.md#L44) · [`U19`](#record-u19) · [`U30`](#record-u30) · [`U31`](#record-u31)

<a id="rev-17"></a>

### REV-17 · 读取原生模型目录的嵌套存储

`NOW` `I` 获取会话目录控制器，订阅其嵌套 `store` 的快照并请求加载。目录缺失或不可访问时用空快照。显示已报告的提供方失败。保留 Use the session model，失效的已保存选择显示为不可用。夹具替换 React 钩子，检查订阅及首次读取。

**推断理由**　Desktop 返回的是含存储的控制器。直接把控制器当存储曾使渲染失败。存在配置或选项无法证明付费路由可用。

**证据**　[`client/Reviewer.tsx:12-39`](client/Reviewer.tsx#L12-L39) · [`client/Reviewer.tsx:88-110`](client/Reviewer.tsx#L88-L110) · [`tests/reviewer-dialog.test.tsx:31-64`](tests/reviewer-dialog.test.tsx#L31-L64) · [`client/research.tsx:735-749`](client/research.tsx#L735-L749)

<a id="rev-18"></a>

### REV-18 · 分开查看、保存和请求评阅

`NOW` `D` 打开设置仅读取配置和记录。保存提交经校验的设置，重置计数，成功后关闭。Request review 单独提交 `action=run`，即使有未保存的表单更改也用已保存后端。加载、提交或评阅运行期间禁用请求。显示后端、状态、时间和错误。有运行中任务时每 1.5 秒刷新记录。

**记录依据**　查看设置不应产生模型费用。手动请求不能悄然启用新周期。申请付费评阅前仍须由操作者核对已保存路由和授权。

**证据**　[`client/Reviewer.tsx:45-97`](client/Reviewer.tsx#L45-L97) · [`client/Reviewer.tsx:110-119`](client/Reviewer.tsx#L110-L119) · [`src/plugin.ts:169-200`](src/plugin.ts#L169-L200) · [`tests/reviewer-dialog.test.tsx:49-64`](tests/reviewer-dialog.test.tsx#L49-L64) · [`src/reviewer.ts:108-117`](src/reviewer.ts#L108-L117)

<a id="rev-19"></a>

### REV-19 · 明确限制评阅器能看到的内容

`NOW` `I` 截至边界取最后 14 条可见用户及助手消息，每条最多 4,000 字符。从提及或输出的引用中按去重插入顺序取末 6 项。读取核验过的字节，附身份、标题及散列，合格文本取至多 3,500 字节，产出代码和输出各至多 1,800 字符。另附近期一次已完成评阅的至多 8 条意见。对序列化证据包计算指纹。

**推断理由**　独立评阅上下文有限，且可能使用外部提供方。包中有节选和引用，没有原始图像载荷或完整归档。证据缺失或截短会限制可核验范围。

**证据**　[`src/reviewer.ts:29-50`](src/reviewer.ts#L29-L50) · [`src/reviewer.ts:118-146`](src/reviewer.ts#L118-L146) · [`src/research.ts:522-535`](src/research.ts#L522-L535) · [`tests/reviewer.test.ts:8-61`](tests/reviewer.test.ts#L8-L61)

<a id="rev-20"></a>

### REV-20 · 限制运行时长，无效回复整批拒绝

`NOW` `I` 为兼容两代 DSH 接口，同时在顶层及 `request` 内传入请求字段。合并插件取消与 180 秒超时信号，中止时请求销毁。要求正常完成。解析文字 JSON，允许外层代码围栏。意见最多 24 条，引文 3 至 500 字符，详情 1 至 1,500 字符，可选证据最多 128 字符。任何一条被拒则整次无效。诊断限 500 字符或通用格式错误。

**推断理由**　只留下部分意见容易造成覆盖完整的错觉。取消信号要求提供方停止，不能独立证明进程或计费已结束。

**证据**　[`src/reviewer.ts:20-27`](src/reviewer.ts#L20-L27) · [`src/reviewer.ts:147-194`](src/reviewer.ts#L147-L194) · [`tests/reviewer.test.ts:36-70`](tests/reviewer.test.ts#L36-L70) · [`src/research.ts:537-541`](src/research.ts#L537-L541)

<a id="rev-21"></a>

### REV-21 · 呈现意见前先筛选版本

`NOW` `I` 会话历史按时间读取最新 20 次 Reviewer 运行。按版本查找时在已完成运行中筛选证据恰等于所选 UUID 的意见，排除一般意见及其他版本，再合并命中项。显示判定、引文及详情，对成果引用做展示格式化。夹具将当前、较旧版本及一般意见置于同一次运行。

**推断理由**　若先截取会话最新 20 次再筛选，可能丢失旧图的评阅。若展开命中运行的全部意见，又会混入其他结果。

**证据**　[`src/research.ts:522-541`](src/research.ts#L522-L541) · [`src/research.ts:744-748`](src/research.ts#L744-L748) · [`client/Reviewer.tsx:7-10`](client/Reviewer.tsx#L7-L10) · [`client/Reviewer.tsx:113-117`](client/Reviewer.tsx#L113-L117) · [`tests/research.test.ts:134-143`](tests/research.test.ts#L134-L143) · [`REV-12`](#rev-12)

<a id="rev-22"></a>

### REV-22 · 说明评阅生命周期的限制

`GAP` `I` 对话框轮询活动评阅，成果详情则在其选项、可见性或显式刷新变化时读取。仅靠索引计时器不会重载所选意见。最终状态保存失败时只作有限处理，运行器不持久化会话周期计数，也没有显式恢复中断模型任务的重启流程。

**推断理由**　记录中的运行中状态可能比子任务存续更久。简短空态只表示没有可展示的匹配意见，无法区分运行失败、未引用该版或详情尚未刷新等原因。

**证据**　[`client/Reviewer.tsx:80-87`](client/Reviewer.tsx#L80-L87) · [`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`client/research.tsx:547-570`](client/research.tsx#L547-L570) · [`src/research.ts:522-535`](src/research.ts#L522-L535) · [`src/reviewer.ts:183-200`](src/reviewer.ts#L183-L200)

<a id="rev-23"></a>

### REV-23 · 把授权和计费依据与评阅判定分开

`RULE` `D` 实跑验收使用获准的合成或公开输入，记录实际路由及费用，并行进行无关验证。产品适配器把请求交给 DSH。已查插件代码未实现独立的验收账本或逐次审批对话框。不可由适配器就绪或上次测试成功推断本次已授权。

**记录依据**　模型可能收到会话文字及证据节选。技术可用、已有费用记录与后续运行获准是不同事实。

**证据**　[`docs/parity.md:9-13`](docs/parity.md#L9-L13) · [`docs/parity.md:44-46`](docs/parity.md#L44-L46) · [`docs/review.md:14-18`](docs/review.md#L14-L18) · [`src/plugin.ts:178-199`](src/plugin.ts#L178-L199) · [`src/reviewer.ts:147-161`](src/reviewer.ts#L147-L161) · [`U25`](#record-u25) · [`U30`](#record-u30) · [`U31`](#record-u31)

<a id="rev-24"></a>

### REV-24 · 分离会话历史上限与指定版本查找

`OLD` `I` 旧读取接口只提供会话最近 20 次评阅，成果页则列出本地检查。会话历史保留这个上限。指定版本时，在全部已保存运行中按准确证据筛选已完成的意见。成果页只采用命中项。

**推断理由**　又有 20 次运行后，旧成果仍可能有自己的评阅。最近一次无关评阅或本地完整性结果都无法说明独立评阅者是否评论过该版。

**后续决定**　[`REV-14`](#rev-14) · [`REV-21`](#rev-21)

**证据**　[`U56`](#record-u56) · [`src/research.ts:522-535`](src/research.ts#L522-L535) · [`src/research.ts:744-748`](src/research.ts#L744-L748) · [`tests/research.test.ts:134-143`](tests/research.test.ts#L134-L143) · [`client/research.tsx:380-395`](client/research.tsx#L380-L395)

<a id="sec-chk"></a>

## 22. 完整性核对与显式数值检查

[目录](#coverage) · [English](decisions.md#sec-chk)

<a id="chk-01"></a>

### CHK-01 · 逐项固定数值声明的报告与证据

`NOW` `I` 将已保存的纯文本、Markdown、LaTeX 或 Typst 报告与指定证据 UUID 核对。标签去空白后限 1 至 160 字符，数值前后文各不超过 512 字符、合计至少 4 字符。日志度量同样要求上下文。返回两侧身份及可用散列。

**推断理由**　单个数字常有歧义，后续更正可能只改一段。固定两端能保留旧报告中的差异。

**证据**　[`src/claim-review.ts:4-26`](src/claim-review.ts#L4-L26) · [`src/claim-review.ts:93-101`](src/claim-review.ts#L93-L101) · [`docs/science-baseline.md:46-52`](docs/science-baseline.md#L46-L52) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36)

<a id="chk-02"></a>

### CHK-02 · 只接受唯一有限值，明确容差

`NOW` `I` 归一化 CRLF，以字面上下文在每个匹配附近有限范围内定位唯一有符号十进制数或科学计数值。用非负有限绝对容差比较，默认零。区分 `matched`、`mismatch`，证据缺失、歧义或无效时记 `unverified` 并保留原因。

**推断理由**　碰到重复上下文就取第一处，或把缺失当成不符，都会超出实际可测范围。

**证据**　[`src/claim-review.ts:25-51`](src/claim-review.ts#L25-L51) · [`src/claim-review.ts:93-120`](src/claim-review.ts#L93-L120) · [`tests/claim-review.test.ts:44-55`](tests/claim-review.test.ts#L44-L55)

<a id="chk-03"></a>

### CHK-03 · 独立解析 JSON 数值和百分比

`NOW` `I` 按 RFC 6901 指针读取 JSON，校验转义、规范数组下标及自有属性。末端必须是有限数字。按分子和正分母两个独立指针计算百分比。拒绝损坏 JSON、缺字段及非有限比值。

**推断理由**　夹具中印出的 20 与归档总数 18 冲突，同时 9/18 仍支持 50%。一项算对不能让另一项通过。

**证据**　[`src/claim-review.ts:53-64`](src/claim-review.ts#L53-L64) · [`src/claim-review.ts:83-90`](src/claim-review.ts#L83-L90) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36)

<a id="chk-04"></a>

### CHK-04 · 只计完整且符合筛选条件的记录

`NOW` `I` 行数核对限 CSV 与 TSV，含表头最多解析 100,001 行。表头非空且互异，每行列数一致。逐列精确匹配全部筛选值。未知列、截断和引号错误均拒绝。

**推断理由**　引号内换行属于字段内容。统计物理行或预览行会得出不同答案。

**证据**　[`src/claim-review.ts:65-82`](src/claim-review.ts#L65-L82) · [`src/delimited.ts:1-32`](src/delimited.ts#L1-L32) · [`tests/claim-review.test.ts:44-55`](tests/claim-review.test.ts#L44-L55)

<a id="chk-05"></a>

### CHK-05 · 把打印参数视为日志证据

`NOW` `D` `cell_output` 只读所选证据版本保存的产出单元，保留其身份及匹配片段。相同 SVG 字节和 F1 0.667 的夹具，对照报告 0.500，分别给出日志 0.327、缺失输出和日志 0.500。结果依次为不符、未核实和吻合。

**记录依据**　相同像素或指标不能确定记录的是哪个参数。即使日志吻合，也无法证明实现真正采用了打印值。

**证据**　[`src/claim-review.ts:101-114`](src/claim-review.ts#L101-L114) · [`tests/claim-review.test.ts:57-99`](tests/claim-review.test.ts#L57-L99) · [`U24`](#record-u24)

<a id="chk-06"></a>

### CHK-06 · 采用受限证据归档格式

`NOW` `I` 仅对插件控制且最长 99 字节的 ASCII 路径写普通 USTAR 文件条目，拒绝点路径段和不安全名称。权限 0600，所有者、组和时间为零。使用 512 字节块、头部校验和及末尾两个零块。另以 SHA-256 标识文件内容。

**推断理由**　可预期的可移植头部不会沿用用户路径和文件元数据。tar 头校验与文件内容散列用途不同。

**证据**　[`src/capsule.ts:3-25`](src/capsule.ts#L3-L25) · [`tests/claim-review.test.ts:100-116`](tests/claim-review.test.ts#L100-L116)

<a id="chk-07"></a>

### CHK-07 · 完整性核验保留在后端

`NOW` `D` 核对原件字节、记录单元或来源是否存在、源码文本散列、环境证据及捕获字节。对历史缺失或截断、声明输入与实际读取之别给出提醒。独立于模型存储或重算结果。当前 Review 界面已撤下原通用检查区。

**记录依据**　完整性核验不能证明引用、结论或干净复现。保留后端查询，避免把程序结果当成独立意见。

**证据**　[`src/research.ts:436-466`](src/research.ts#L436-L466) · [`src/research.ts:744-749`](src/research.ts#L744-L749) · [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`tests/research.test.ts:50-55`](tests/research.test.ts#L50-L55) · [`U29`](#record-u29)

<a id="chk-08"></a>

### CHK-08 · 按单份报告排队检查明确声明

`NOW` `I` `review_claims` 接受 1 至 16 项明确核对，校验结构并在会话内定位报告。先将排队批次写到该准确报告下，目录限 100 批。报告数值从归档正文读取。调用方提供上下文和度量，不提供标准答案。

**推断理由**　求值前先保存请求便于恢复。若允许调用方同时提供声明和答案，就会自证。

**证据**　[`docs/science-baseline.md:46-52`](docs/science-baseline.md#L46-L52) · [`src/research-tools.ts:80-107`](src/research-tools.ts#L80-L107) · [`src/research.ts:468-479`](src/research.ts#L468-L479) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36) · [`d4ca5bd`](#git-d4ca5bd)

<a id="chk-09"></a>

### CHK-09 · 读取时恢复有界本地检查

`NOW` `I` 每个存储实例最多同时运行八批。跳过同一路径的活动任务，临时持久化故障时保留队列，在后续读取时重试。每批按版本分开缓存文本与单元输出请求。文本限 4 MiB 且严格解码。只接受成功的产出单元。返回最近 20 批。

**推断理由**　缓慢归档读取不应引发重复检查。二进制图可提供运行输出，却不适合直接作为文本证据。

**证据**　[`src/research.ts:480-520`](src/research.ts#L480-L520) · [`tests/claim-review.test.ts:57-99`](tests/claim-review.test.ts#L57-L99) · [`d4ca5bd`](#git-d4ca5bd)

<a id="chk-10"></a>

### CHK-10 · 只导出实际核对的证据

`NOW` `D` 要求批次已完成、归属正确、每项声明有且只有一个结果。复核报告及证据散列，按版本去重并编号。仅无既有散列要求时允许标记文件缺失。成果字节总量限 24 MiB。把报告、证据及 `review.json` 打成 gzip 压缩的 tar。拒绝篡改及跨会话请求。

**记录依据**　可检查具体差异，无需拿到对话、完整日志或触发自动上传。证据包保留相关运行片段。

**证据**　[`src/research.ts:556-589`](src/research.ts#L556-L589) · [`src/research.ts:702-706`](src/research.ts#L702-L706) · [`src/capsule.ts:1-25`](src/capsule.ts#L1-L25) · [`tests/claim-review.test.ts:100-116`](tests/claim-review.test.ts#L100-L116) · [`docs/science-baseline.md:58`](docs/science-baseline.md#L58) · [`U24`](#record-u24)

<a id="chk-11"></a>

### CHK-11 · 核对实际评阅包格式

`RUN` `D` Web 0.3.0-rc.1 实跑下载并解压了评阅证据包。测试用 tar 验证完整文件清单、SVG 字节、阈值片段和散列。清单有称其为 ZIP 的表述，实际响应和解压测试证明是 `.tar.gz`。另有独立的成果选择 ZIP。

**记录依据**　选错归档读取方式可能漏掉清单，或导致对导出内容的判断错误。

**证据**　[`U24`](#record-u24) · [`tests/claim-review.test.ts:16-41`](tests/claim-review.test.ts#L16-L41) · [`tests/claim-review.test.ts:100-116`](tests/claim-review.test.ts#L100-L116) · [`src/capsule.ts:1-25`](src/capsule.ts#L1-L25) · [`docs/parity.md:60`](docs/parity.md#L60) · [`src/research.ts:702-706`](src/research.ts#L702-L706)

<a id="sec-net"></a>

## 23. 公开检索、连接器与远程执行

[目录](#coverage) · [English](decisions.md#sec-net)

<a id="net-01"></a>

### NET-01 · 公开检索仅接受确切标识

`NOW` `D` `science_lookup` 通过已配置的 DSH 网页获取服务执行。接受单个 Crossref DOI、PubMed PMID 或 PubChem CID。规范化 DOI 前缀或 HTTPS DOI 链接，拒绝不安全或有歧义的路径段。另两种标识只接受最多 12 位正整数。按标识构造官方端点。

**记录依据**　元数据操作只需一个公开标识。任意网址、私有文稿段落和数据集上传超出该契约。

**证据**　[`src/science-lookup.ts:3-29`](src/science-lookup.ts#L3-L29) · [`src/science-lookup.ts:67-81`](src/science-lookup.ts#L67-L81) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27)

<a id="net-02"></a>

### NET-02 · 检查响应来源、完整性及身份

`NOW` `I` 传递取消信号。要求状态 200、至多两百万字符的完整文本响应及相同 URL 源。解析 JSON 并按请求校验返回的 DOI、PMID 或 CID。拒绝其他记录的响应。

**推断理由**　HTTP 请求成功后仍可能重定向到其他源、只返回部分结果或拿到错误文献。

**证据**　[`src/science-lookup.ts:33-59`](src/science-lookup.ts#L33-L59) · [`src/science-lookup.ts:77-80`](src/science-lookup.ts#L77-L80) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27)

<a id="net-03"></a>

### NET-03 · 返回简洁结果并保留来源身份

`NOW` `D` 返回所选书目字段、最多十位 Crossref 作者或指定的公开化合物属性。包含引用网址、确切请求网址、获取时间及响应文本的 SHA-256。可选标题只在本地经 Unicode 兼容归一化、转小写及标点空白归一化后比较。不可比较时省略结果。

**记录依据**　请求不向提供方发送标题。元数据身份核验不能确定某项科学陈述是否成立。

**证据**　[`src/science-lookup.ts:30-32`](src/science-lookup.ts#L30-L32) · [`src/science-lookup.ts:42-65`](src/science-lookup.ts#L42-L65) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27)

<a id="net-04"></a>

### NET-04 · 权限与连接器状态归 DSH

`HOST` `D` 有网络服务时注册公开查询工具。访问沿用宿主权限、配置、限定范围的技能和连接器设置。公开标识适配只是限定范围的补充。不主张复制参考端私有保护机制或完整连接器目录。

**记录依据**　网络可用性已由宿主控制。对标协议要求在不扩大权限的前提下测试。

**证据**　[`docs/parity.md:47-48`](docs/parity.md#L47-L48) · [`src/plugin.ts:69-94`](src/plugin.ts#L69-L94) · [`src/science-lookup.ts:67-81`](src/science-lookup.ts#L67-L81) · [`tests/science-lookup.test.ts`](tests/science-lookup.test.ts) · [`U04`](#record-u04)

<a id="net-05"></a>

### NET-05 · 云端导出走获准连接器

`RULE` `I` 保存版本的目标操作为 `Export to Cloud`。使用已配置且获授权的上传连接器。缺少可用项时指向 Connectors。凭据留给宿主，写入前核验目标和访问权。这是目标行为，外部传输成功仍未验证。

**推断理由**　本地归档操作无法确定远端账户、写入范围和目的地。

**证据**　[`docs/parity.md:49`](docs/parity.md#L49)

<a id="net-06"></a>

### NET-06 · 服务与文件及内核同机运行

`RULE` `D` 在指定执行主机准备项目并运行 DSH，经获准 SSH 连接访问回环 Web 界面。内核和文件捕获拒绝本机宿主与远程提供方混用，直至所有路径使用同一提供方。

**记录依据**　本机可能存在与远程同名的路径，读到无关字节。

**证据**　[`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`docs/parity.md:50`](docs/parity.md#L50) · [`src/kernel-tools.ts:17-27`](src/kernel-tools.ts#L17-L27) · [`tests/kernel-tools.test.ts:22-31`](tests/kernel-tools.test.ts#L22-L31) · [`KER-03`](#ker-03)

<a id="net-07"></a>

### NET-07 · 区分访问主机与调度计算

`GAP` `D` 现有部署说明不分配节点、不提交作业、不保证资源限额。Slurm、云作业接口、长时工作、取消和计量分别属于站点相关集成。

**记录依据**　能访问服务端不代表获准消耗集群资源或产生费用。

**证据**　[`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`docs/parity.md:50-51`](docs/parity.md#L50-L51) · [`U27`](#record-u27)

<a id="net-08"></a>

### NET-08 · 不把本地下载记作云端传输

`GAP` `D` 已查卡片和预览菜单提供本地下载、引用及元数据。目标中的 Export to Cloud 及回退到 Connectors 在此缺失。本次审计未对认证目的地进行读取、上传、字节比对或设置更改。

**记录依据**　宿主网络获取、公开检索、本地 ZIP 与另行配置的连接器权限不同。单有其中之一无法证明面向用户的云端传输。

**证据**　[`docs/parity.md:49`](docs/parity.md#L49) · [`docs/science-baseline.md:14`](docs/science-baseline.md#L14) · [`client/ArtifactLibrary.tsx:29-37`](client/ArtifactLibrary.tsx#L29-L37) · [`client/research.tsx:419-435`](client/research.tsx#L419-L435) · [`src/plugin.ts:94-121`](src/plugin.ts#L94-L121) · [`NET-05`](#net-05) · [`DEM-25`](#dem-25)

<a id="sec-gov"></a>

## 24. 工程约束与变更评审

[目录](#coverage) · [English](decisions.md#sec-gov)

<a id="gov-01"></a>

### GOV-01 · 说明最小充分改动

`RULE` `D` 先看可观察行为、真实调用方和数据契约。复现失败，无法复现就记录不确定处。优先删除、内联、复用现有依赖与原生能力。新增抽象、持久化字段和兼容分支都要说明服务的具体需求。

**记录依据**　只看行数容易掩盖安全检查被删除或可读性变差。假想使用方和通过的模拟测试无法证明设计必需。

**证据**　[`AGENTS.md:1-6`](AGENTS.md#L1-L6) · [`.codex/agents/reviewer.toml:7-10`](.codex/agents/reviewer.toml#L7-L10) · [`d4ca5bd`](#git-d4ca5bd) · [`U25`](#record-u25)

<a id="gov-02"></a>

### GOV-02 · 明确校验和恢复的责任

`RULE` `D` 在输入边界校验。除非有明确恢复动作，否则传递错误。改变接口时同步更新调用方并核查既有数据。默认保留原行为。明确拒绝旧会话标识是已记录的例外。

**记录依据**　接口变更不同步会让已有数据无法使用。重复校验与静默捕获会掩盖调用方可恢复的错误。

**证据**　[`AGENTS.md:7-9`](AGENTS.md#L7-L9) · [`.codex/agents/reviewer.toml:12-13`](.codex/agents/reviewer.toml#L12-L13) · [`MIG-09`](#mig-09)

<a id="gov-03"></a>

### GOV-03 · 核查测试能否因正确原因失败

`RULE` `D` 明确每项测试应捕获的失败。独立计算预期值。执行生产代码，仅替换明确指出的外部边界。用不改动的测试检验有意义的错误变体。仅对真实契约、可复现失败或具体数据风险另加错误用例。

**记录依据**　照抄实现的测试会奖励错误答案。替身无法证明提供方已实跑。

**证据**　[`AGENTS.md:8-9`](AGENTS.md#L8-L9) · [`docs/review.md:6-12`](docs/review.md#L6-L12) · [`U25`](#record-u25)

<a id="gov-04"></a>

### GOV-04 · 测试与改动分开评审

`RULE` `D` 使用同一套隔离评审实现，分别回答两个独立问题。每次绑定准确修订、原始要求、差异和执行证据，不提供实施者的结论。明确要求提交前评审时说明暂存差异或对比分支。

**记录依据**　测试评审查找不可信的预期值和虚假边界。改动评审检查必要性、原生方案和回归。

**证据**　[`docs/review.md:1-12`](docs/review.md#L1-L12) · [`.codex/agents/reviewer.toml:1-10`](.codex/agents/reviewer.toml#L1-L10) · [`AGENTS.md:10`](AGENTS.md#L10) · [`U25`](#record-u25)

<a id="gov-05"></a>

### GOV-05 · 限制工程评审者

`RULE` `D` 仓库评审配置指定 `gpt-6.3-astra`，范围只读，限相关调用方和契约，不委派、不编辑、不暂存、不提交。按影响排列有依据的问题，给出文件、行、触发条件、后果、最小修复与验证法。单列未验证疑虑，未确认缺陷时也说明剩余缺口。

**记录依据**　独立评审者不能改动代码、测试或报告结论的检查。重复静态分析输出不会增加独立证据。

**证据**　[`.codex/agents/reviewer.toml:1-17`](.codex/agents/reviewer.toml#L1-L17) · [`docs/review.md:14-18`](docs/review.md#L14-L18)

<a id="gov-06"></a>

### GOV-06 · 并行安排独立评审

`RULE` `D` CI 执行无需提供方凭据的检查。付费评审须与不可信的拉取请求执行隔离，使用指定执行器、明确授权和费用账本。评审不可用时继续独立工作。未评审、被拒或失败都不等于批准。新增提交后重查。

**记录依据**　缺少评审无需拖住其他验证，也无法证明改动或后续修订正确。这是工程评审规则，区别于产品 Review 页。

**证据**　[`docs/review.md:14-18`](docs/review.md#L14-L18) · [`.github/workflows/test.yml`](.github/workflows/test.yml) · [`U25`](#record-u25)

<a id="gov-07"></a>

### GOV-07 · 如实交代核查范围

`RULE` `D` 查看差异、去掉无关编辑，在适用时运行 `pre-commit run --all-files` 及相关测试，并交代跳过的检查及未验证行为。不得为通过而放宽断言、增加忽略规则或跳过失败测试。

**记录依据**　报告须能对应准确工作区状态，也须反映受环境限制而未执行的检查。

**证据**　[`AGENTS.md:8-10`](AGENTS.md#L8-L10) · [`.pre-commit-config.yaml`](.pre-commit-config.yaml) · [`docs/review.md:14-18`](docs/review.md#L14-L18)

<a id="sec-tst"></a>

## 25. 测试设计、夹具与样式核查

[目录](#coverage) · [English](decisions.md#sec-tst)

<a id="tst-01"></a>

### TST-01 · 在真实宿主夹具内对照原生控件

`RULE` `D` 在同一隔离、已认证的本地 DSH 构建中用合成数据、全新输出目录、Python 3.11 以上和 Playwright 1.51.0 运行样式核查。仅用 HTTP(S) 回环地址，分开原生与插件用例。临时登录契约不入库，不使用个人配置。

**记录依据**　两侧使用同一构建可消除版本和主题差异。保存登录地址或使用个人配置可能泄露会话数据。

**证据**　[`.agents/skills/style-validator/SKILL.md:1-10`](.agents/skills/style-validator/SKILL.md#L1-L10) · [`.agents/skills/style-validator/scripts/contract.md:5-11`](.agents/skills/style-validator/scripts/contract.md#L5-L11) · [`.agents/skills/style-validator/scripts/check.py:1-4`](.agents/skills/style-validator/scripts/check.py#L1-L4) · [`.agents/skills/style-validator/scripts/check.py:106-132`](.agents/skills/style-validator/scripts/check.py#L106-L132) · [`ecef21d`](#git-ecef21d)

<a id="tst-02"></a>

### TST-02 · 要求实际使用原生组件

`NOW` `I` 对契约列出的仓库 TS/TSX 源码，识别来自 DSH 基础组件包的非类型具名导入，允许别名，并要求有对应 JSX 用法。要求主次控件及完整映射。在受审界面拒绝所检测到的 CSS 引入、内联样式或样式标签。这项文本检查仅覆盖列出的源码。

**推断理由**　本地仿制控件可能随宿主变体改变而失配。只有导入无法证明控件已渲染。

**证据**　[`.agents/skills/style-validator/SKILL.md:6-16`](.agents/skills/style-validator/SKILL.md#L6-L16) · [`.agents/skills/style-validator/scripts/check.py:29-44`](.agents/skills/style-validator/scripts/check.py#L29-L44) · [`.agents/skills/style-validator/scripts/contract.md:6-9`](.agents/skills/style-validator/scripts/contract.md#L6-L9)

<a id="tst-03"></a>

### TST-03 · 固定主题与视口矩阵

`NOW` `I` 在 390×844、768×900 和 1440×1000 三种视口及明暗两种主题下分别新开 Chromium 上下文。设置浏览器偏好并确认应用实际主题。要求控件唯一可见、字体就绪、对话框边界与横向溢出控制在一像素容差内。比较常态和键盘状态下的舍入高度与指定计算属性。

**推断理由**　属性覆盖字体、色彩、内边距、边框、圆角、轮廓和阴影。仅设置主题偏好无法证明应用实际显示的样式。

**证据**　[`.agents/skills/style-validator/scripts/check.py:14-21`](.agents/skills/style-validator/scripts/check.py#L14-L21) · [`.agents/skills/style-validator/scripts/check.py:47-89`](.agents/skills/style-validator/scripts/check.py#L47-L89) · [`.agents/skills/style-validator/scripts/check.py:132-147`](.agents/skills/style-validator/scripts/check.py#L132-L147) · [`.agents/skills/style-validator/scripts/contract.md:8-11`](.agents/skills/style-validator/scripts/contract.md#L8-L11)

<a id="tst-04"></a>

### TST-04 · 缺少观测时判失败

`NOW` `D` 检查初始焦点、完整 Tab 循环、Shift+Tab、Escape 关闭及焦点回到最后的打开控件。保存截图和 JSON 报告，错误内替换 URL。要求恰好 20 条全部通过，包括六种组合中两侧及其比较、源码使用和矩阵执行。

**记录依据**　缺少选择器、单侧失败或主题未切换都可能让样本越测越少而误判通过。间距和层级仍需另看成对截图。

**证据**　[`.agents/skills/style-validator/scripts/check.py:86-103`](.agents/skills/style-validator/scripts/check.py#L86-L103) · [`.agents/skills/style-validator/scripts/check.py:112-157`](.agents/skills/style-validator/scripts/check.py#L112-L157) · [`.agents/skills/style-validator/SKILL.md:10-19`](.agents/skills/style-validator/SKILL.md#L10-L19) · [`.agents/skills/style-validator/scripts/contract.md:9-11`](.agents/skills/style-validator/scripts/contract.md#L9-L11)

<a id="tst-05"></a>

### TST-05 · 限定样式证据适用面

`OPEN` `I` 一份对话框契约通过，仅证实所列浏览器观测。Desktop 接入、真实导入及研究操作分别验证。通用 CI 工作流没有显式运行浏览器矩阵。

**推断理由**　外观一致的按钮仍可能发出错误请求或打开错误成果。通用 CI 通过不能证明每项原生交互。

**证据**　[`.agents/skills/style-validator/SKILL.md:6-10`](.agents/skills/style-validator/SKILL.md#L6-L10) · [`.agents/skills/style-validator/scripts/contract.md:11`](.agents/skills/style-validator/scripts/contract.md#L11) · [`.github/workflows/test.yml:22-24`](.github/workflows/test.yml#L22-L24) · [`.pre-commit-config.yaml:26-33`](.pre-commit-config.yaml#L26-L33) · [`docs/parity.md:3-15`](docs/parity.md#L3-L15)

<a id="tst-06"></a>

### TST-06 · 测试解包后的消费边界

`NOW` `I` 禁用生命周期脚本打包，在临时目录解压。检查不含客户端源码，声明的导出项、命令、Cordis 补丁、解析器、桥接脚本和声明均为文件。消费方根目录只链接运行与同级依赖。运行导出命令帮助并加载三个 Node 入口。此测试取代原模块式包测试。

**推断理由**　开发仓库可能凭借发布包没有的文件或开发依赖而成功导入。

**证据**　[`tests/package-contents.test.ts:8-39`](tests/package-contents.test.ts#L8-L39) · [`package.json:11-39`](package.json#L11-L39) · [`package.json:93-96`](package.json#L93-L96) · [`U52`](#record-u52) · [`32117b9`](#git-32117b9) · [`33958b1`](#git-33958b1)

<a id="tst-07"></a>

### TST-07 · 精确范围与应拒绝情形并测

`NOW` `I` 测试保存的 Markdown、正反文本投影、格式边界及 Unicode 偏移转换。在重复行夹具给出第二行的受控 Tinymist 锚点。断言只查一次点并与独立预期列号比对。拒绝生成文字、词界变化及连接或方向控制符改变。

**推断理由**　返回另一处貌似合理的匹配可能比没有范围更糟。替身隔离投影逻辑，无法衡量真实 PDF 选区。

**证据**　[`tests/source-mapping.test.ts:12-117`](tests/source-mapping.test.ts#L12-L117) · [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`MAP-10`](#map-10) · [`MAP-17`](#map-17)

<a id="tst-08"></a>

### TST-08 · 区分真实工具与渲染替身

`NOW` `I` 无需编译器即可检查图像调用解析。若已安装 Tinymist，再编译一篇含不同目录下同名红蓝 SVG 的文档，验证两处命中、旧修订、未命中及后续文字引用。PDB 测试替换 3Dmol 查看器，核查字节、样式、空数据及销毁。

**推断理由**　只有集成测试实际走过点定位。查看器调用无法证明像素、GPU 行为和手势质量。

**证据**　[`tests/source-mapping.test.ts:119-173`](tests/source-mapping.test.ts#L119-L173) · [`tests/pdb-viewer.test.tsx:23-59`](tests/pdb-viewer.test.tsx#L23-L59) · [`client/pdb.tsx`](client/pdb.tsx) · [`src/typst-preview.ts:341-364`](src/typst-preview.ts#L341-L364) · [`U52`](#record-u52)

<a id="tst-09"></a>

### TST-09 · 用一次性导入及中断写入测试

`NOW` `I` 以合成数据测试本地导入，含重复、缺失或变化字节、精确事件前缀及挂接中断。分别检查独立图像提取和引导边界。不把真实生产会话用作夹具。

**推断理由**　重放用户归档会暴露私人历史，故障复现也会依赖活动状态。只渲染提示无法检验事务。

**证据**　[`tests/claude-images.test.ts:7-24`](tests/claude-images.test.ts#L7-L24) · [`tests/conversation-import.test.ts:27-291`](tests/conversation-import.test.ts#L27-L291) · [`tests/desktop-import-notice.test.tsx:24-81`](tests/desktop-import-notice.test.tsx#L24-L81) · [`tools/export-claude-science.mjs:10-42`](tools/export-claude-science.mjs#L10-L42) · [`docs/parity.md:22`](docs/parity.md#L22) · [`ARC-12`](#arc-12) · [`MIG-13`](#mig-13)

<a id="tst-10"></a>

### TST-10 · 检验原生插值与导航

`NOW` `D` 除图源元数据和批注解析器外，还须通过宿主插值边界测试提示。包含损坏引用及受支持的捕获变体。按前台、后台及历史事件验证导航，对重复准确版本引用去重。

**记录依据**　字面标记可能通过字符串检查却在宿主插值时报错。历史事件或重复输出可能打开多余标签或重复展示图像。

**证据**　[`tests/figure-annotation.test.ts:13-257`](tests/figure-annotation.test.ts#L13-L257) · [`tests/research-navigation.test.ts:1-49`](tests/research-navigation.test.ts#L1-L49) · [`client/research-navigation.ts:1-53`](client/research-navigation.ts#L1-L53) · [`src/artifact-reference.ts:44-216`](src/artifact-reference.ts#L44-L216) · [`410390a`](#git-410390a) · [`U25`](#record-u25)

<a id="tst-11"></a>

### TST-11 · 分测 Notebook 路由、内核与重放

`NOW` `I` 路由测试负责宿主信任、载荷校验、忙碌状态、取消传递和分派。配置相应环境后通过内核夹具运行真实 Python 或 R。核查复用、隔离、替换和记录型图像修订。可选 `DSH_ARTIFACT_TEST_PROJECT` 指向预备好的合成锁定项目。

**推断理由**　模拟分派成功后仍可能在启动真实解释器前失败。活动变量、归档输出和干净重放是不同断言。

**证据**　[`tests/kernel-tools.test.ts:14-107`](tests/kernel-tools.test.ts#L14-L107) · [`tests/kernel-tools.test.ts:150-318`](tests/kernel-tools.test.ts#L150-L318) · [`tests/notebook.test.ts:9-71`](tests/notebook.test.ts#L9-L71) · [`tools/jupyter-bridge.py:52-157`](tools/jupyter-bridge.py#L52-L157) · [`docs/parity.md:20`](docs/parity.md#L20) · [`U17`](#record-u17) · [`NBK-04`](#nbk-04)

<a id="tst-12"></a>

### TST-12 · 用真实字节验证身份

`NOW` `I` 使用真实临时文件及存储。重开、从旧版分支、并发发布、核对不同范围同名成果并取回准确字节。另测项目归属、可见性、版本元数据、读取限制及归档解压。

**推断理由**　仅比对生成名称的测试可能漏掉会话串用、旧路径变化、过期导出或父版被覆盖。

**证据**　[`tests/project-artifacts.test.ts:9-92`](tests/project-artifacts.test.ts#L9-L92) · [`tests/research.test.ts:10-73`](tests/research.test.ts#L10-L73) · [`tests/research.test.ts:251-346`](tests/research.test.ts#L251-L346) · [`ART-09`](#art-09) · [`EXP-10`](#exp-10)

<a id="tst-13"></a>

### TST-13 · 明确列出提供方替身

`NOW` `I` 数值套件独立生成数值和归档。Reviewer 套件测试对话框、能力注册表和受控子任务结果，覆盖虚构引文、虚构证据、历史引用及比较。查询测试提供含错误来源的受控 HTTP 响应。这些测试均不需要付费推理。

**推断理由**　替身使特定拒绝路径可复现。其结果无法验证外部提供方、真实账户或计费路径。

**证据**　[`tests/claim-review.test.ts:16-116`](tests/claim-review.test.ts#L16-L116) · [`tests/reviewer-dialog.test.tsx:1-64`](tests/reviewer-dialog.test.tsx#L1-L64) · [`tests/reviewer-settings.test.ts:4-22`](tests/reviewer-settings.test.ts#L4-L22) · [`tests/reviewer.test.ts:1-72`](tests/reviewer.test.ts#L1-L72) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27) · [`9a86b94`](#git-9a86b94) · [`REV-12`](#rev-12)

<a id="tst-14"></a>

### TST-14 · 按构建分别报告通过与跳过

`RUN` `D` 欢迎提示顺序调整后记录 102 项通过，加入已有安装提示后为 107 项。Desktop 成果库阶段为 121 项通过、5 项跳过。后续溯源阶段记录 132 项通过。再后的 Review 清理为 126 项通过、6 项跳过。外部计量 33 项另属其他项目。各项均为不同工作区状态的历史结果。

**记录依据**　相加或把较早通过结论移给后来版本，会掩盖有条件的集成覆盖。比较总数前须核对启用的夹具。

**证据**　[`U13`](#record-u13) · [`U18`](#record-u18) · [`U19`](#record-u19) · [`U29`](#record-u29) · [`U31`](#record-u31) · [`U41`](#record-u41) · [`tests/kernel-tools.test.ts`](tests/kernel-tools.test.ts) · [`tests/source-mapping.test.ts:133-173`](tests/source-mapping.test.ts#L133-L173)

<a id="tst-15"></a>

### TST-15 · 以后续不同运行验证隔离

`RUN` `D` 自动 Python 测试先拟合 6 点，子版改用 5 点，斜率分别为 4.000 和 2.000。另一次同名绘图能看到临时包 `later-only` 7.5，之后单元打印 `UNRELATED LATER CELL`。重开子版仍保留自己的代码、输出、捕获锁文件、解释器及包，排除后加包与后续单元。该测试在审计工作区通过。

**记录依据**　后续清单与输出刻意不同，可暴露误用当前状态的问题。Desktop 修改标签时两版均保留 6 点，并用另一标记。不能用本测试顶替该历史实测。

**证据**　[`tests/kernel-tools.test.ts:12-36`](tests/kernel-tools.test.ts#L12-L36) · [`tests/kernel-tools.test.ts:241-318`](tests/kernel-tools.test.ts#L241-L318) · [`U52`](#record-u52) · [`PRV-09`](#prv-09) · [`PRV-10`](#prv-10)

<a id="tst-16"></a>

### TST-16 · 按行为记录有条件的夹具

`OPEN` `I` 本次 127 项通过、5 项跳过。`DSH_KERNEL_TEST_PROJECT` 未启用独立 Python、R 状态和策略用例以及取消与重置用例。`DSH_CONDA_TEST_ROOT` 与 `DSH_CONDA_TEST_R` 未启用命名 Python 及 IRkernel 用例。图像夹具单独启用自己的测试。没有安装额外环境。

**推断理由**　真实绘图测试覆盖范围小于完整内核检查。其沙箱适配器只记录决策并启动测试子进程，无法证明真实 DSH 的隔离或提供方行为。

**证据**　[`tests/kernel-tools.test.ts:12-13`](tests/kernel-tools.test.ts#L12-L13) · [`tests/kernel-tools.test.ts:37-107`](tests/kernel-tools.test.ts#L37-L107) · [`tests/kernel-tools.test.ts:150-192`](tests/kernel-tools.test.ts#L150-L192) · [`tests/kernel-tools.test.ts:241-318`](tests/kernel-tools.test.ts#L241-L318) · [`U52`](#record-u52) · [`TST-11`](#tst-11)

<a id="sec-rel"></a>

## 26. 持续集成与发布条件

[目录](#coverage) · [English](decisions.md#sec-rel)

<a id="rel-01"></a>

### REL-01 · 公开仓库与作用域包

`RULE` `D` 独立项目采用公开 GitHub 仓库与公开 npm 包。首发 0.1.0 及校验值比对记录早于标签工作流。被审计清单仍写 0.1.0。后续工作区内容不能据此归入当时的发行包。

**记录依据**　使用方需要可独立维护、可查源码的依赖。清单版本号未变，无法据此认定当前源码已打包发布。

**证据**　[`package.json:73-76`](package.json#L73-L76) · [`package.json:90-92`](package.json#L90-L92) · [`.github/workflows/publish.yml`](.github/workflows/publish.yml) · [`cd62d15`](#git-cd62d15) · [`U01`](#record-u01) · [`U37`](#record-u37)

<a id="rel-02"></a>

### REL-02 · 在 Linux 检查拉取请求与主分支

`NOW` `I` 在 Ubuntu latest 对拉取请求及推送至 `main` 的变更运行测试。仅给内容读取权限，使用 checkout 与 setup-node v6，不保留检出凭据，采用 Node 24 及 npm 缓存，再执行 `npm ci`、固定为 4.7.0 的全文件 pre-commit 和 `npm test`。

**推断理由**　干净依赖路径可在无提供方凭据时构建并检查包。单一运行环境无法覆盖所有操作系统、Desktop 或宿主版本。

**证据**　[`.github/workflows/test.yml`](.github/workflows/test.yml) · [`package-lock.json:1-10`](package-lock.json#L1-L10) · [`package.json:40-45`](package.json#L40-L45) · [`410390a`](#git-410390a) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rel-03"></a>

### REL-03 · 固定仓库基础检查

`NOW` `I` 固定 pre-commit-hooks v6.0.0 检查冲突标志、大小写碰撞、链接、可执行权限与解释器声明、私钥、JSON、YAML、TOML 及混合行尾。混合行尾不自动修正。另固定隔离的 Ruff v0.17.7 和所列附加规则，以及 actionlint v1.7.12。

**推断理由**　脚本打包、平台敏感名称和发布流程超出 TypeScript 编译器的检查范围。报告混合行尾可保留问题输入以便诊断。

**证据**　[`.pre-commit-config.yaml:1-25`](.pre-commit-config.yaml#L1-L25) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rel-04"></a>

### REL-04 · 全项目运行类型感知检查

`NOW` `I` 本地钩子始终执行 `npm run check`，不传文件列表。首轮 TypeScript 生成 Node 文件与声明，第二轮无输出检查全项目。Oxlint 带类型信息检查客户端、服务端、测试、工具及 Vite 配置，将警告判错并报告无用禁用注释。

**推断理由**　一处接口修改可能影响其他部分。只构建运行时难以发现未用变量、Promise 误用、循环导入、Hook 违规和薄弱断言。

**证据**　[`.pre-commit-config.yaml:26-33`](.pre-commit-config.yaml#L26-L33) · [`package.json:40-45`](package.json#L40-L45) · [`tsconfig.check.json`](tsconfig.check.json) · [`tsconfig.json`](tsconfig.json) · [`.oxlintrc.json:1-28`](.oxlintrc.json#L1-L28)

<a id="rel-05"></a>

### REL-05 · 限定已有静态检查例外

`NOW` `?` 例外把模拟类型放宽限于测试，把条件断言和抛错消息放宽限于指定套件。React 不可变性、副作用内更新、引用、默认导入、字符串转换及控制字符正则例外只用于列明文件。应用没有整体豁免。

**理由**　各文件例外的完整原始理由未记录。独立的变更规范禁止仅为通过检查而增加忽略项。

**证据**　[`.oxlintrc.json:29-37`](.oxlintrc.json#L29-L37) · [`AGENTS.md:8-9`](AGENTS.md#L8-L9)

<a id="rel-06"></a>

### REL-06 · 要求稳定标签与清单版本一致

`NOW` `D` 发布作业由推送 `v*` 标签触发。完整标签必须等于 `v` 加清单版本，版本须恰为点分三段数字。不符、带额外后缀或预发布标记时在安装前失败。单独推送分支不会发布。

**记录依据**　发布要求绑定版本标签。缺少二次检查就可能把旧清单或预发布版本当成稳定版发布。

**证据**　[`.github/workflows/publish.yml:1-30`](.github/workflows/publish.yml#L1-L30) · [`package.json:1-4`](package.json#L1-L4) · [`cd62d15`](#git-cd62d15) · [`U01`](#record-u01)

<a id="rel-07"></a>

### REL-07 · 分开手动核验和正式发布

`NOW` `I` 两条发布路径都以 `npm ci` 安装、运行固定钩子并执行测试。手动触发跳过推送专用的标签检查，仅运行 `npm pack --dry-run --ignore-scripts`。只有有效标签推送可进入 `npm publish --access public --ignore-scripts`。安装期间的 prepare 已完成构建。

**推断理由**　维护者可以先核对文件清单。末步禁用生命周期脚本可避免重建已经测试的包。

**证据**　[`.github/workflows/publish.yml:12-39`](.github/workflows/publish.yml#L12-L39) · [`package.json:40-45`](package.json#L40-L45) · [`tests/package-contents.test.ts:8-25`](tests/package-contents.test.ts#L8-L25)

<a id="rel-08"></a>

### REL-08 · 注册表授权留在外部

`OPEN` `D` 发布工作流申请内容读取和签发身份令牌的权限，指定 npm 注册表并关闭检出凭据持久化。可信发布需要注册表信任该工作流。本地没有能证明绑定或自动发布成功的标签。

**记录依据**　选用此流程旨在避免把长期注册表令牌放进仓库。仅有工作流定义无法证明外部绑定已生效。

**证据**　[`.github/workflows/publish.yml:8-22`](.github/workflows/publish.yml#L8-L22) · [`.github/workflows/publish.yml:31-39`](.github/workflows/publish.yml#L31-L39) · [`cd62d15`](#git-cd62d15) · [`U37`](#record-u37)

<a id="rel-09"></a>

### REL-09 · 同步清单、锁文件与发行标签

`RULE` `D` 在 `package.json` 和 `package-lock.json` 设置相同稳定版本，发行提交使用对应版本标签。工作流显式比较标签与包清单。按文档更新锁文件属于发布责任，该步骤未另行将锁文件与标签比较。

**记录依据**　使用方需要发行标识与依赖快照一致。清单自动检查只覆盖其中一部分。

**证据**　[`README.md:161-178`](README.md#L161-L178) · [`package-lock.json:1-10`](package-lock.json#L1-L10) · [`package.json:1-9`](package.json#L1-L9) · [`.github/workflows/publish.yml:23-39`](.github/workflows/publish.yml#L23-L39) · [`U01`](#record-u01) · [`REL-06`](#rel-06)

<a id="sec-dem"></a>

## 27. 逐操作验收与录屏

[目录](#coverage) · [English](decisions.md#sec-dem)

<a id="dem-01"></a>

### DEM-01 · 采用双端同操作协议

`RULE` `D` 先操作独立 Claude Science，再操作隔离的 DSH。记录版本与指纹、系统、包集合、相关提供方和权限模式、每一步动作、预期与观察、命令状态、事件、截图及字节散列。持久性声明必须冷启动后复查。仅用合成或公开数据，排除登录信息和私人对话。

**记录依据**　只对照终态会掩盖跳步。重启可区分已保存证据与界面或内核内存。

**证据**　[`docs/parity.md:3-15`](docs/parity.md#L3-L15) · [`ecef21d`](#git-ecef21d) · [`U04`](#record-u04) · [`U27`](#record-u27)

<a id="dem-02"></a>

### DEM-02 · 保留对标清单的判定词

`RULE` `D` 两端各自记录 `pending`、`inspected`、`observed`、`blocked` 或 `failed`。双端采用 `pass`、`native`、`gap`、`blocked` 或 `pending`。仅当 DSH 原生能力独立完成相同操作时用 `native`。本登记表的标记描述单条决定。DSH 专用导入、周期调度与数值核对单独留证。

**记录依据**　一端可用时另一端仍可能受阻。混入扩展能力会夸大共同能力覆盖。

**证据**　[`docs/parity.md:5-15`](docs/parity.md#L5-L15) · [`docs/parity.md:55-60`](docs/parity.md#L55-L60)

<a id="dem-03"></a>

### DEM-03 · 固定并区分验收夹具

`RULE` `D` 初始 UTF-8 `counts.csv` 内容为 `group,n\na,9\nb,9\n`，再保持文件名把 b 改为 10。保留 PNG 及 SVG 或 PDF 输出与散列。另用 20 对 18 的报告、一对获支持与不获支持的引用及一条更正。迁移只用合成存储，含同名不同版、旧批注、缺失文件和重复导入。前后比对源内容。

**记录依据**　不同输入分别暴露不同故障。后续散点图和五个观测值的 Reviewer 样例无法替代这些用例。

**证据**　[`docs/parity.md:17-22`](docs/parity.md#L17-L22) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36) · [`tests/conversation-import.test.ts:167-230`](tests/conversation-import.test.ts#L167-L230)

<a id="dem-04"></a>

### DEM-04 · P01 · 已安装的 Desktop

`OPEN` `D` 启动已安装应用，创建并重开项目，修改原生设置，在聊天旁预览文件。隔离 DSH Web 启动和后来 Desktop 预览与重启记录覆盖部分步骤。完整双端安装和设置路径仍待验。

**记录依据**　启动、账户及设置归宿主。插件预览成功只覆盖一个环节。

**证据**　[`docs/parity.md:28`](docs/parity.md#L28) · [`docs/parity.md:3-13`](docs/parity.md#L3-L13) · [`U18`](#record-u18) · [`U19`](#record-u19)

<a id="dem-05"></a>

### DEM-05 · P02 · 项目与会话

`OPEN` `D` 两端各用两个项目和两个会话，发送、追问、停止、改名、重开。参考端按甲、乙、甲重开项目，未发送草稿没有保存成会话。另见 DSH 打开会话。持久选择和隔离仍需双端实跑。

**记录依据**　切换项目后重开的会话必须保留其自身历史和成果。

**证据**　[`docs/parity.md:29`](docs/parity.md#L29) · [`docs/parity.md:64`](docs/parity.md#L64) · [`SCP-02`](#scp-02)

<a id="dem-06"></a>

### DEM-06 · P03 · 计划修订

`OPEN` `D` 先测原生计划。批准计划、改变一项要求、拒绝一步再继续。核对产出对应的版本和权限状态。双端流程待验。

**记录依据**　计划标签或提示规则本身无法说明执行时采用了哪一版。

**证据**　[`docs/parity.md:30`](docs/parity.md#L30) · [`docs/parity.md:64`](docs/parity.md#L64) · [`MOD-05`](#mod-05)

<a id="dem-07"></a>

### DEM-07 · P04 · 委派与取消

`OPEN` `D` 通过宿主委派界面启动两条任务，检查进度和权限，取消其中一条，保留另一条的文件，尝试支持的旁路聊天操作，清理后检查结果。尚无完整双端记录。

**记录依据**　正确隔离要求被取消任务独立停止，清理后只留下保留的产物。

**证据**　[`docs/parity.md:31`](docs/parity.md#L31) · [`docs/parity.md:64`](docs/parity.md#L64) · [`MOD-04`](#mod-04)

<a id="dem-08"></a>

### DEM-08 · E01 · 持久内核与终端

`OPEN` `D` 在 Python 和 R 先赋值 21 再加倍。验证新会话无该变量。测试终端、工作目录、故意报错、输出和有限等待期间取消。DSH 有真实 IPython 与 IRkernel 记录。参考端完整重放仍待验。

**记录依据**　保存的单元是持久证据，变量则依赖活动内核。出错和取消都要能观察结果。

**证据**　[`docs/parity.md:20`](docs/parity.md#L20) · [`docs/parity.md:32`](docs/parity.md#L32) · [`tests/kernel-tools.test.ts`](tests/kernel-tools.test.ts) · [`U16`](#record-u16) · [`U17`](#record-u17) · [`KER-10`](#ker-10)

<a id="dem-09"></a>

### DEM-09 · E02 · 托管环境生命周期

`GAP` `D` 比较起始包，带一个无害库创建任务环境，在第二会话中复用并查看已安装版本和锁。参考端起始清单已观察。DSH 命名 micromamba 夹具运行了 Python 3.12.16/IPython 和 R 4.5.3/IRkernel。仍缺环境创建和双端管理界面验收。

**记录依据**　选择已有前缀无法检验安装器行为或临时安装的隔离。

**证据**　[`docs/parity.md:33`](docs/parity.md#L33) · [`docs/parity.md:65`](docs/parity.md#L65) · [`ENV-05`](#env-05) · [`ENV-10`](#env-10) · [`ENV-11`](#env-11)

<a id="dem-10"></a>

### DEM-10 · E03 · 安装准入

`OPEN` `D` 比较 Python wheel、Conda 依赖、CRAN 和 Bioconductor 包、不支持安装的拒绝和已授权 uv 项目。检查外部文件夹未变。内部镜像及 GPU 场景需要适用夹具。托管与会话内安装的生命周期仍需关停测试。

**记录依据**　普通本地包导入不能证明镜像策略、设备访问或包的留存期。

**证据**　[`docs/parity.md:34`](docs/parity.md#L34) · [`docs/parity.md:65`](docs/parity.md#L65) · [`ENV-11`](#env-11)

<a id="dem-11"></a>

### DEM-11 · E04 · Notebook 人机接手

`OPEN` `D` 手动运行两个单元，交给智能体读取并改变量，重开后检查导出。参考端有导出入口，无执行记录时禁用。DSH 有预置双语言导出及另行手动实测。两端自主接手仍未验证。

**记录依据**　看似真实的 ZIP 单元也可来自预置记录。实际接手才能检验活动变量共享。

**证据**　[`docs/parity.md:35`](docs/parity.md#L35) · [`docs/parity.md:20`](docs/parity.md#L20) · [`tests/notebook.test.ts`](tests/notebook.test.ts) · [`U19`](#record-u19) · [`NBK-08`](#nbk-08)

<a id="dem-12"></a>

### DEM-12 · A01 · 上传、工作及保存文件

`GAP` `D` 附加合成输入，生成 PNG 和 CSV，对照主动保存前后的成果库，修改工作文件再重开。归档行为与记录型内核图已有证据。上传分区及完整清理对照仍待验证。

**记录依据**　内核自动输出、用户上传和可变工作文件有不同留存要求。

**证据**　[`docs/parity.md:36`](docs/parity.md#L36) · [`docs/parity.md:55-60`](docs/parity.md#L55-L60) · [`ART-03`](#art-03) · [`U20`](#record-u20)

<a id="dem-13"></a>

### DEM-13 · A02 · 文件操作与上下文

`OPEN` `D` 两个隔离界面都将 PNG 改名为 `Parity figure.png` 并保留原字节，DSH Web 另实测了按文件名搜索。对同一系列做了收藏、隐藏、显示隐藏项、取消隐藏和取消收藏。从聊天打开、缩放、全屏、搜索、复制链接和回到上下文单独断言。完整双端序列仍未覆盖全部动作。

**记录依据**　改名或改变可见性必须保留旧引用和所选版本身份。

**证据**　[`docs/parity.md:37`](docs/parity.md#L37) · [`tests/research.test.ts:251-298`](tests/research.test.ts#L251-L298) · [`U18`](#record-u18) · [`U39`](#record-u39)

<a id="dem-14"></a>

### DEM-14 · A03 · 恢复且保留历史

`OPEN` `D` 两端均对预置文件执行 v2 → v1 → v2。6 次下载字节吻合。DSH Web 还将 CSV v1 恢复为字节相同、父版为 v1 的 v3。DSH 后来真实创建连续版本并重开。仍需在同一双端场景验证发布、比较、旧聊天引用、另存新版本恢复和重启。

**记录依据**　v2 之后恢复 v1 要保留两份原件。预置文件间导航无法覆盖这条写路径。

**证据**　[`docs/parity.md:38`](docs/parity.md#L38) · [`tests/research.test.ts:321-346`](tests/research.test.ts#L321-L346) · [`ART-09`](#art-09) · [`ART-12`](#art-12) · [`U19`](#record-u19) · [`U39`](#record-u39)

<a id="dem-15"></a>

### DEM-15 · A04 · 标注、发送与重开

`OPEN` `D` 在归档图上选点，检查草稿及发出附件，发送、改源码、重绘，v2 出现后打开旧批注。已有参考端单独捕获和 DSH 重绘。附件精确等价及同输入完整参考端闭环未验证。

**记录依据**　干净原图、覆盖图和渲染预览可能外观相似而字节或身份不同。切版片段没有改图环节。

**证据**　[`docs/parity.md:39`](docs/parity.md#L39) · [`U07`](#record-u07) · [`U08`](#record-u08) · [`U10`](#record-u10) · [`U19`](#record-u19) · [`U27`](#record-u27) · [`REF-04`](#ref-04)

<a id="dem-16"></a>

### DEM-16 · A05 · 五个溯源页面

`OPEN` `D` 针对指定版本打开 Code、Execution Log、Messages、Environment 和 Review。将下载与产出单元比对，区分重建源码和执行记录。两款产品都实际打开了五页，使用不同合成样例。同输入运行、完整操作史及双端真实 Reviewer 仍待验。

**记录依据**　双端截图能证明检查了哪些页面，无法说明两套系统处理了完全相同的证据。

**证据**　[`docs/parity.md:40`](docs/parity.md#L40) · [`U19`](#record-u19) · [`U29`](#record-u29) · [`U30`](#record-u30) · [`U31`](#record-u31) · [`ART-11`](#art-11)

<a id="dem-17"></a>

### DEM-17 · A06 · 原始字节与批量边界

`OPEN` `D` 同一份 85,195 字节 PNG 的 SHA-256 为 `652d66a8bcf6630499cf97d37eb2029d6f15f3f160158aac8e9917891043d0e5`。DSH 副本为预置。两端默认不选隐藏文件。DSH 会话 ZIP 中实见手选的隐藏最新版 PNG。项目 ZIP 有归档夹具，仍待双端界面实跑。旧版下载、元数据、会话 JSON、移除和留存分开核对。

**记录依据**　文件散列正确只证明一份文件，不能证明整个项目、全部历史或删除后的处理。

**证据**　[`docs/parity.md:41`](docs/parity.md#L41) · [`tests/project-artifacts.test.ts:36-92`](tests/project-artifacts.test.ts#L36-L92) · [`docs/parity.md:71-73`](docs/parity.md#L71-L73) · [`U18`](#record-u18) · [`U19`](#record-u19) · [`U39`](#record-u39)

<a id="dem-18"></a>

### DEM-18 · V01 · 逐查看器对照

`OPEN` `D` 在沙箱对 Markdown、HTML、PDF、CSV、TSV、Notebook、结构、比对和轨道文件分别准备夹具。各自记录实际渲染器、导航、缩放、只读行为和可用导出。DSH 部分覆盖，逐格式手工对照仍待做。

**记录依据**　可识别后缀可能仅显示纯文本，也可能提供预览或交互渲染，各自验收条件不同。

**证据**　[`docs/parity.md:42`](docs/parity.md#L42) · [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`tests/pdb-viewer.test.tsx`](tests/pdb-viewer.test.tsx) · [`FIL-09`](#fil-09)

<a id="dem-19"></a>

### DEM-19 · V02 · 绘制器与查看器

`GAP` `D` 参考端清单中有支持 KET、SMI、MOL、SDF 和 RXN 的 Ketcher MCP App。如实现，应复用上游 Ketcher，不分发参考端二进制。双端无害示例的绘制、缩放、保存及重开尚未完成。

**记录依据**　显示结构无法证明可以编辑及往返保存草图。

**证据**　[`docs/parity.md:43`](docs/parity.md#L43) · [`FIL-01`](#fil-01)

<a id="dem-20"></a>

### DEM-20 · R01 · 手动 Reviewer

`OPEN` `D` 在自动评阅关闭且明确授权时请求独立评阅，检查子任务、上下文、状态、引文及正误声明证据。后来的 DSH 脚本实跑有账本，更新了旧的未验证记录。Desktop 按钮直达路径和 Claude Science 双端真实请求都仍待验。

**记录依据**　打开 Review、核对本地数字或调用模拟上游都不能证明两端独立推理。

**证据**　[`docs/parity.md:44`](docs/parity.md#L44) · [`U28`](#record-u28) · [`U29`](#record-u29) · [`U30`](#record-u30) · [`U31`](#record-u31)

<a id="dem-21"></a>

### DEM-21 · R02 · 自动评阅时机

`OPEN` `D` 用获准夹具比较普通回答和长任务，在运行待完成时关闭自动评阅再重新开启。记录开始和完成。DSH 提供按会话周期。参考端检查点及收尾评阅节奏尚无双端验证。

**记录依据**　可配的轮次数不能直接等同于参考端运行时检查点策略。

**证据**　[`docs/parity.md:45`](docs/parity.md#L45) · [`docs/parity.md:59`](docs/parity.md#L59) · [`src/reviewer-settings.ts:3-12`](src/reviewer-settings.ts#L3-L12) · [`tests/reviewer-settings.test.ts:18-22`](tests/reviewer-settings.test.ts#L18-L22)

<a id="dem-22"></a>

### DEM-22 · R03 · 更正与未解决意见

`GAP` `D` 放入一处矛盾，更正一项、保留另一项，再修改成果版本。测试中断、预算和提供方报错。DSH 测试保护版本绑定。端到端智能体反馈、反复更正与旧意见处置仍不完整。

**记录依据**　旧意见不能给新结果背书，也不应因对话继续而直接消失。

**证据**　[`docs/parity.md:21`](docs/parity.md#L21) · [`docs/parity.md:46`](docs/parity.md#L46) · [`tests/reviewer.test.ts:8-72`](tests/reviewer.test.ts#L8-L72) · [`9a86b94`](#git-9a86b94) · [`U40`](#record-u40)

<a id="dem-23"></a>

### DEM-23 · S01 · 权限用例

`OPEN` `D` 在合成路径上逐项测试文件、网络、编辑、重跑和委派的允许、拒绝与询问。使用原生 DSH 权限并记录每个决定。保持隔离测试配置，不扩大权限。逐操作对照仍待验。

**记录依据**　完全访问时成功不能证明询问或拒绝策略下的行为。

**证据**　[`docs/parity.md:47`](docs/parity.md#L47) · [`tests/kernel-tools.test.ts:22-31`](tests/kernel-tools.test.ts#L22-L31) · [`tests/kernel-tools.test.ts:123-135`](tests/kernel-tools.test.ts#L123-L135) · [`KER-03`](#ker-03)

<a id="dem-24"></a>

### DEM-24 · I01 · 连接器与技能

`OPEN` `D` 清单记录了实际 DSH DOI、PMID、CID 冒烟检查。还需核对参考连接器清单、限定范围的技能启停、提供方错误和一次性 MCP 夹具的增改删。凭据流程与精选连接器列表另有缺口。

**记录依据**　公开元数据查询路径有限，未覆盖组织连接器和账户授权。

**证据**　[`docs/parity.md:48`](docs/parity.md#L48) · [`src/science-lookup.ts`](src/science-lookup.ts) · [`tests/science-lookup.test.ts`](tests/science-lookup.test.ts) · [`NET-01`](#net-01)

<a id="dem-25"></a>

### DEM-25 · I02 · 云端导入导出

`BLOCK` `D` 使用获准的一次性提供方，先读取或导入，写入前核实目的地，随后比对两端 URI 和字节。真实传输需要指定测试目标。不使用私人研究输入。

**记录依据**　本地下载或连接器设置链接无法验证上传权限及实际收到的对象。

**证据**　[`docs/parity.md:49`](docs/parity.md#L49) · [`NET-05`](#net-05)

<a id="dem-26"></a>

### DEM-26 · X01 · 远程主机重连

`OPEN` `D` 在隔离主机上接入已认证的浏览器或 Desktop，共享活动 Notebook 状态，断线再重连。核实服务端状态和已保存字节仍可用且没有回退本机路径。部署方式有文档，完整远程实跑仍待做。

**记录依据**　应用重连和内核重启影响会话的不同部分。

**证据**　[`docs/parity.md:50`](docs/parity.md#L50) · [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`NET-06`](#net-06)

<a id="dem-27"></a>

### DEM-27 · X02 · 远程计算作业

`BLOCK` `D` 在已授权 Slurm 和云端夹具提交无害作业，查看进度、取回输出、取消并核查环境及计量。需要专用夹具和费用许可。尚无调度器端到端记录。

**记录依据**　远程 Web 连接无法证明作业分配、执行、计费或取消是否正确。

**证据**　[`docs/parity.md:51`](docs/parity.md#L51) · [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`NET-07`](#net-07) · [`U27`](#record-u27)

<a id="dem-28"></a>

### DEM-28 · O01 · 运行控制

`OPEN` `D` 记录原生版本、启动、状态、停止、数据位置、默认配置和失败路径。已观察隔离 DSH 启动。逐路径对照仍待完成。沿用原生更新和安装方式，不另设 Science 管理命令行。

**记录依据**　照搬参考命令名会增加维护成本，无法验证用户真正需要的运行操作。

**证据**　[`docs/parity.md:52`](docs/parity.md#L52) · [`README.md:141-160`](README.md#L141-L160) · [`HST-01`](#hst-01)

<a id="dem-29"></a>

### DEM-29 · O02 · 依赖服务的设置

`BLOCK` `D` 盘点访问、设备、网络、用量、存储、组织策略、许可和迁移。逐项说明宿主对应项或外部依赖。已有参考说明。企业和账户服务行为需要获准部署。

**记录依据**　本地偏好无法强制执行或验证组织范围策略。

**证据**　[`docs/parity.md:53`](docs/parity.md#L53) · [`SCP-02`](#scp-02)

<a id="dem-30"></a>

### DEM-30 · 撤下只演归档的演示

`OLD` `D` 早期两段分别在参考端与 DSH Web 展示改名、切版和下载。后来 21 秒 Web 样片使用已有版本。17 秒参考片段展示标签内切版和下载。Desktop 两张现成图的对照也被否决为修改证据。

**记录依据**　这些片段能证明特定操作和字节，未演示研究者如何批注并得到修改结果。

**后续决定**　[`DEM-31`](#dem-31)

**证据**　[`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`U26`](#record-u26) · [`U27`](#record-u27) · [`U39`](#record-u39) · [`U51`](#record-u51)

<a id="dem-31"></a>

### DEM-31 · 在两端原生产品录制相同操作

`RULE` `D` 两端按相同清单顺序及合成输入录制真实操作。展示选点批注、明确发送、修改源码、记录型重绘、同系列对比和实际执行证据。保持 DSH 原生呈现。可用指针和按键强调、剪辑及推近说明操作。明确标注阻塞及未做步骤。

**记录依据**　参考端确定操作，DSH 决定交互。镜头处理不能弥补步骤缺失，也不能用测试面板代替 Desktop。

**证据**　[`docs/parity.md:9-15`](docs/parity.md#L9-L15) · [`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`U26`](#record-u26) · [`U27`](#record-u27) · [`U39`](#record-u39) · [`U51`](#record-u51)

<a id="dem-32"></a>

### DEM-32 · 保留录屏验收缺口

`OPEN` `D` 区分已有 Files、溯源、原生导入、同文件下载及 Web 录屏和完整双端实录。此前 Desktop 截图集和重放包记录了部分步骤。不能据此判定两段完整录制已验收。

**记录依据**　截图能确认状态。查看过渡和发现漏做动作需要同流程连续画面。

**证据**　[`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`U19`](#record-u19) · [`U26`](#record-u26) · [`U27`](#record-u27) · [`U39`](#record-u39) · [`DEM-31`](#dem-31)

<a id="history"></a>

## Git 历史

下列日期采用仓库提交日期。可在本地用 `git show` 查看短散列对应的提交。已移除的旧打包测试位于 `32117b9:tests/package-contents.test.mjs`。

<a id="git-2373b3c"></a>

- [`2373b3c`](https://github.com/tcztzy/dsh-science/commit/2373b3c10d5a0a115e231eb40d0c33d1047fa796) · 2026-12-09 · 从原集成中抽出 Typst PDF 预览、源码定位、契约、署名和解析器。

  [`SCP-01`](#scp-01) · [`SCP-06`](#scp-06) · [`HST-09`](#hst-09) · [`PKG-01`](#pkg-01) · [`PKG-02`](#pkg-02) · [`DOC-12`](#doc-12)

<a id="git-32117b9"></a>

- [`32117b9`](https://github.com/tcztzy/dsh-science/commit/32117b959025874b9c1192a65fd2090ea7632ef7) · 2026-12-09 · 加入定位和打包测试，含旧版 `tests/package-contents.test.mjs`。

  [`PKG-02`](#pkg-02) · [`TST-06`](#tst-06)

<a id="git-6cd871e"></a>

- [`6cd871e`](https://github.com/tcztzy/dsh-science/commit/6cd871e9f7ffb08c17d86fbf4d8fa9bdfc5cab1c) · 2026-12-09 · 引入独立宿主插件、Cordis 补丁、运行时子路径、进程适配器和浏览器包。

  [`SCP-06`](#scp-06) · [`HST-01`](#hst-01) · [`HST-04`](#hst-04) · [`HST-09`](#hst-09) · [`HST-10`](#hst-10) · [`PKG-02`](#pkg-02) · [`PKG-04`](#pkg-04)

<a id="git-0c7675e"></a>

- [`0c7675e`](https://github.com/tcztzy/dsh-science/commit/0c7675ecf01a75c3c6626d85cde5a0d75e4a4f1f) · 2026-12-09 · 修正 Typst 请求的部署基址。

  [`HST-04`](#hst-04) · [`HST-11`](#hst-11)

<a id="git-cd62d15"></a>

- [`cd62d15`](https://github.com/tcztzy/dsh-science/commit/cd62d15a9bbbabe29a46fab639982a5d0b71ee63) · 2026-12-09 · 以匹配的发行标签控制公开 npm 发布。

  [`REL-01`](#rel-01) · [`REL-06`](#rel-06) · [`REL-08`](#rel-08)

<a id="git-27beddc"></a>

- [`27beddc`](https://github.com/tcztzy/dsh-science/commit/27beddc4c4b829e570386709cc7bd4661480c548) · 2026-12-14 · 扩展至 Science Mode、内核、成果、导入、预览、本地检查、Reviewer 与检索。

  [`SCP-01`](#scp-01) · [`PKG-01`](#pkg-01) · [`DOC-07`](#doc-07) · [`DOC-09`](#doc-09) · [`DOC-11`](#doc-11) · [`DOC-12`](#doc-12) · [`REF-01`](#ref-01) · [`MIG-09`](#mig-09) · [`MIG-16`](#mig-16) · [`MIG-17`](#mig-17) · [`ARC-13`](#arc-13) · [`KER-05`](#ker-05) · [`ART-01`](#art-01) · [`ART-08`](#art-08) · [`ART-16`](#art-16) · [`ART-19`](#art-19)

<a id="git-ecef21d"></a>

- [`ecef21d`](https://github.com/tcztzy/dsh-science/commit/ecef21d45ca3b97893d9e38cadff3cc6ea8505ab) · 2026-12-14 · 区分对标证据和原生样式核验，增加本地视觉审核契约。

  [`TST-01`](#tst-01) · [`DEM-01`](#dem-01)

<a id="git-410390a"></a>

- [`410390a`](https://github.com/tcztzy/dsh-science/commit/410390adda7299f5b780aaa0a61205f3f6abe19d) · 2026-12-14 · 在 CI 检查原生提示插值与 Reviewer 证据。

  [`MOD-08`](#mod-08) · [`REV-08`](#rev-08) · [`REV-09`](#rev-09) · [`REV-10`](#rev-10) · [`REV-11`](#rev-11) · [`TST-10`](#tst-10) · [`REL-02`](#rel-02)

<a id="git-9a86b94"></a>

- [`9a86b94`](https://github.com/tcztzy/dsh-science/commit/9a86b945ff6be190eeeccda68ad22e7829480584) · 2026-12-14 · 拒绝引用其他版本的评阅结果。本地 Reviewer 跟踪分支止于此处。

  [`REV-10`](#rev-10) · [`REV-11`](#rev-11) · [`REV-12`](#rev-12) · [`TST-13`](#tst-13) · [`DEM-22`](#dem-22)

<a id="git-e554840"></a>

- [`e554840`](https://github.com/tcztzy/dsh-science/commit/e554840423aab9ba4eda911ac8d892d844dfaab0) · 2026-12-15 · 采用新构建工具链，适配 PDF.js 清理与 Shiki 主题选择。

  [`PKG-05`](#pkg-05) · [`MAP-06`](#map-06) · [`MAP-19`](#map-19)

<a id="git-745303b"></a>

- [`745303b`](https://github.com/tcztzy/dsh-science/commit/745303b5e715c4b888791b387f5a92aad2c5dcc4) · 2026-12-15 · 清除旧 GeePilot 命名，保留已保存 Typst 引用的可读性。

  [`SCP-06`](#scp-06) · [`HST-10`](#hst-10) · [`MAP-12`](#map-12)

<a id="git-33958b1"></a>

- [`33958b1`](https://github.com/tcztzy/dsh-science/commit/33958b186fe532d86ee88cbbaa6a044f31f7f3c4) · 2026-12-15 · 移除客户端源码导出，将旧模块的包检查迁至 TypeScript 消费方测试。

  [`PKG-02`](#pkg-02) · [`TST-06`](#tst-06)

<a id="git-d4ca5bd"></a>

- [`d4ca5bd`](https://github.com/tcztzy/dsh-science/commit/d4ca5bdcc8ee581a23c71fc832909193616823b4) · 2026-12-17 · 采用 UUID 和 science 根目录，支持中断续导，按会话保持内核，收紧引用与工程检查。

  [`REF-01`](#ref-01) · [`REF-10`](#ref-10) · [`MIG-01`](#mig-01) · [`MIG-09`](#mig-09) · [`MIG-16`](#mig-16) · [`MIG-17`](#mig-17) · [`ARC-12`](#arc-12) · [`ARC-13`](#arc-13) · [`KER-05`](#ker-05) · [`NBK-01`](#nbk-01) · [`ART-01`](#art-01) · [`ART-02`](#art-02) · [`ART-08`](#art-08) · [`ART-13`](#art-13) · [`ART-15`](#art-15) · [`ART-19`](#art-19) · [`ART-21`](#art-21) · [`ART-23`](#art-23) · [`LIB-01`](#lib-01) · [`EXP-01`](#exp-01) · [`EXP-06`](#exp-06) · [`EXP-10`](#exp-10) · [`EXP-11`](#exp-11) · [`PRV-01`](#prv-01) · [`REV-06`](#rev-06) · [`REV-07`](#rev-07) · [`REV-08`](#rev-08) · [`REV-09`](#rev-09) · [`CHK-08`](#chk-08) · [`CHK-09`](#chk-09) · [`GOV-01`](#gov-01) · [`REL-02`](#rel-02) · [`REL-03`](#rel-03)

<a id="task-records"></a>

## 带日期的任务证据

以下分别标明要求、实跑记录和本地 Git 树核验的日期，时间为 UTC。树核验日期指读取对象的时间，不能说明设计发生或发布的时间。在仍保留对象的仓库可用 `git show <tree>:<path>` 核对。只保留技术结论，排除私人对话、机器本地路径与个人信息。以往验收只适用于实跑构建。

<a id="record-u01"></a>

- `U01` · 2026-12-09 · 用户要求 · 独立发布 Typst 包 `@tcztzy/dsh-science`，让使用方声明依赖，公开仓库并由标签触发 npm 发布。

<a id="record-u02"></a>

- `U02` · 2026-12-09 · 用户要求 · 用 3Dmol 按宿主查看器的方式预览 PDB，区分 Typst 编程写回和 HTTP 接口。

<a id="record-u03"></a>

- `U03` · 2026-12-13 · 用户要求 · DSH 只保留最低版本。撤下独立绘图工具，对照参考端的 Python 与 R。

<a id="record-u04"></a>

- `U04` · 2026-12-13 · 用户要求 · 对照 cscience 启动的独立 Claude Science，尽量复用 DSH，先做可用基座，不受旧方案约束。

<a id="record-u05"></a>

- `U05` · 2026-12-10 · 要求及后续记录 · 在不改宿主的情况下保留 DSH 原生 Typst 着色与复制。验收记录称测试窗口有颜色且复制文本未变。插件要独立可见。

<a id="record-u06"></a>

- `U06` · 2026-12-10 · 要求及后续记录 · 优先实现点批注并把图追溯到脚本或原文件。由插件注入来源要求。当时范围不含 DVC 和单独插图工具。

<a id="record-u07"></a>

- `U07` · 2026-12-10–11 · 要求及后续记录 · 早期 Annotate → Quote This 和两种带标记图片曾进入隔离 DSH 草稿。参考端记录显示有 `annotated_` 覆盖图，同一版本的第一张附件像素也可能不同。

<a id="record-u08"></a>

- `U08` · 2026-12-11 · 验收记录 · 原生 Desktop 0.2.2-rc.5 的 Quote 接受选中文字。后续测试改为在侧栏及聊天大图直接点选，最终只附一张干净图片，坐标另列。DSH Web 记录为 PNG 字节相同、SVG 干净转换。

<a id="record-u09"></a>

- `U09` · 2026-12-11 · 要求及后续记录 · 比较额外点击与直接批注。DSH Web 记录称 Word 重复文字和跨页选择通过。随后改动焦点逻辑，交互复测中断。

<a id="record-u10"></a>

- `U10` · 2026-12-13 · 要求及后续记录 · 迁移后要能识别精确版本和批注点。记录称检查过三次参考端捕获及 DSH Web rc.1。首份标为原件的附件与保存散列不符，后两次吻合。

<a id="record-u11"></a>

- `U11` · 2026-12-17 · 用户要求 · 去掉 Claude 兼容版本标识上的 DSH 专用 `dshv_` 前缀。

<a id="record-u12"></a>

- `U12` · 2026-12-18 · 要求及后续记录 · 切换现有版本不能代替发送批注、改代码、生成新版。保留 DSH 原生可点聊天缩略图，移除额外的 Open figure 操作。

<a id="record-u13"></a>

- `U13` · 2026-12-18 · 要求及后续记录 · 原生欢迎优先。已有安装只有存在可见且未导入会话时才可提示一次。首轮只调整顺序时记录为 102 项通过，加入已有安装提示后为 107 项通过，未重启 Desktop 观察这条提示。

<a id="record-u14"></a>

- `U14` · 2026-12-17 · 要求及后续记录 · 会话前缀调查最初提出兼容读取。用户随后要求裸 UUID、`$DSH_HOME/science` 且不保留旧读取路径。另有一次性测试数据转换记录，与交付代码分开。

<a id="record-u15"></a>

- `U15` · 2026-12-17 · 用户要求 · 用现有 UUID 实现与通用命名。一次性脚本不落仓库。Science Mode 对话否决在输入框下新增 Notebook 按钮。

<a id="record-u16"></a>

- `U16` · 2026-12-13 · 验收记录 · 早期提议用 Pixi 作为混合项目默认方案。后续 Web rc.1 记录为已安装的 uv 或 Pixi Python 及精确 uvr R，两种语言均有原生图片和跨调用状态。

<a id="record-u17"></a>

- `U17` · 2026-12-15–17 · 验收记录 · 曾观察到 Python 空闲五分钟重启丢失变量。后来按会话管理生命周期，另处理评审发现的 16 个内核上限和会话释放问题。

<a id="record-u18"></a>

- `U18` · 2026-12-18 04:54–05:13 · 验收记录 · Desktop 发现 PNG 存成 .bin、手动 Notebook 请求被拒、Reviewer 两处入口空白。随后观察到两版 PNG 精确下载、项目库与对比、设置可打开、桌面初始请求校验通过。当时仍待锁定环境执行。

<a id="record-u19"></a>

- `U19` · 2026-12-18 · 验收记录 · Desktop 批注重绘报告附 28 张截图、后续 Notebook 标记、另给合成 CSV 后的干净重放与 132 项通过记录。随后五页对照交付 `Provenance-evidence.zip` 内的 48 张原始截图，以及 `Claude-Science-and-DSH.pdf` 和 `DSH-before-and-details.pdf`。均早于 Review 清理。

<a id="record-u20"></a>

- `U20` · 2026-12-18 04:37–04:44 · 要求及后续记录 · 核看独立版 Files 录屏后，放弃仅把当前会话压成每系列一行、打开最新版的提议。范围调整为按来源分组的项目成果库，并另列上传与保留要求。

<a id="record-u21"></a>

- `U21` · 2026-12-09 10:50–12-10 06:49 · 要求及后续记录 · 安装目标从由 GeePilot 启动依赖改为 Desktop 两个启用项、一份 Science 运行时。已看到两个插件。使用方另行清理重复代码后未再重启 Desktop。

<a id="record-u22"></a>

- `U22` · 2026-12-09 04:52–06:51 · 验收记录 · DSH 能识别行片段。把逗号分隔的行列范围直接用作片段时只能打开文件。当时的 PDF 查看器没有公开选区回调、工作线程或 PDF.js 实例。

<a id="record-u23"></a>

- `U23` · 2026-12-10 06:49 · 验收记录 · 使用方早期选区验收 27 例中有 15 例精确通过、1 例符合已知限制、11 例失败，涉及从右向左文字及组合重音。早于当前源码测试。

<a id="record-u24"></a>

- `U24` · 2026-12-13 23:49 · 验收记录 · DSH Web 0.3.0-rc.1 已下载并解压评阅证据包。相同图和 F1 值对应两次不同的阈值记录。日志核对只能证明记录中的值。

<a id="record-u25"></a>

- `U25` · 2026-12-14 08:21–14:40 · 用户要求 · 评审前先验证实际宿主路径。独立检查改动及测试是否可信。优先采用可用的原生委派，评审与继续验收并行。

<a id="record-u26"></a>

- `U26` · 2026-12-17 10:50–12-18 01:52 · 要求及后续记录 · 21 秒 Web 样片用了已有版本、找回源码及字节比对。17 秒独立版 Claude Science 片段只展示标签内切版及下载。后续要求在原生产品内比较实际操作。

<a id="record-u27"></a>

- `U27` · 2026-12-18 06:29–07:14 · 要求及后续记录 · 初次对照只在 Desktop 展示两个已有版本和代码，未被接受为批注证据。要求在真实 Desktop 完成参考操作、删掉额外的打开按钮，远程算例要先实际往返再录。

<a id="record-u28"></a>

- `U28` · 2026-12-19 00:43–00:50 · 要求及后续记录 · 参考端空态为 `No checks run yet.`。经历过一项文案提议后，DSH Desktop 看到 `No reviews` 和独立的可展开本地检查。首次模型尝试在发出请求前停止。

<a id="record-u29"></a>

- `U29` · 2026-12-19 02:04–02:09 · 验收记录 · 从 Review 移除本地检查标题和展开控件，保留后台。构建与 126 项测试通过，6 项跳过。该次核验未重启日常 Desktop。

<a id="record-u30"></a>

- `U30` · 2026-12-19 02:26 · 验收记录 · 指定脚本计量了一次 DSH 评阅。评阅器发现合成 v2 中实际五个观测值与声称的七个不符，斜率 4.000 通过。账本为 0.00062145 美元。本次没有通过 Desktop 按钮调用。

<a id="record-u31"></a>

- `U31` · 2026-12-19 02:45–03:03 · 要求及后续记录 · 外部计量适配器接收了 Claude Science 原生请求，上游为模拟响应。所报 33 项测试属于包外脚本。同图双端真实评阅仍未完成。

<a id="record-u32"></a>

- `U32` · 2026-12-09 05:37–05:54 · 要求及后续记录 · 要求按显示纯文本匹配，忽略格式、空白和不可见控制字符的影响。早期 PDF.js 实测 24 例中 17 例精确定位，含重复词与反向拖选。其余 7 例未返回范围并保留了备注。

<a id="record-u33"></a>

- `U33` · 2026-12-09 06:33–06:56 · 验收记录 · 前身集成撤销从右向左文字的特制重排及坐标修正。原有测试继续暴露上游渲染问题。该次处置未换依赖版本，也未削弱测试。

<a id="record-u34"></a>

- `U34` · 2026-12-09 07:36–07:54 · 验收记录 · 前身源码面板能高亮第二个重复词，再由普通行跳转清除。后续记录为默认 PDF Preview、原生 Code、复制结果仅含源码，同时撤下自有列级高亮。

<a id="record-u35"></a>

- `U35` · 2026-12-11 06:21–06:33 · 验收记录 · Typst 选中文字直接出现可选批注，焦点留在正文以便 ⌘C。记录涵盖 Escape 和框外右击关闭。真实 PDF 试验将备注移到相同语句的另一处，正确定位第二处。普通聊天仍用原生 Quote。

<a id="record-u36"></a>

- `U36` · 2026-12-11 11:47 · 验收记录 · 后续曾考虑统一 Word 和 Typst 的聚焦及图片行为。启用图片操作以能可靠定位来源为前提。早期成果方案也曾提议仅使用现有文件，不另设存储。

<a id="record-u37"></a>

- `U37` · 2026-12-09 10:41–11:43 · 要求及后续记录 · 曾考虑改名 `dsh-ai4s`，最终保留原作用域包。首发 0.1.0 的记录称校验值一致。随后公开仓库并加入标签触发工作流。最后一条配置记录仍需注册表侧授权发布方。

<a id="record-u38"></a>

- `U38` · 2026-11-16 01:48–11-19 01:47 · 验收记录 · GeePilot 记录了共享 Notebook 中的过期覆盖和后续预期内容校验。当时其完整接入仍未完成。该独立项目的源码和测试不计为 Science 证据。

<a id="record-u39"></a>

- `U39` · 2026-12-14 23:31–12-15 02:07 · 验收记录 · 曾以同一组文件按相同顺序录制改名、切版及逐字节核验下载。DSH 一段使用 Web。最终验收保留给完整同操作 Desktop 双端实录，要求突出指针与按键。

<a id="record-u40"></a>

- `U40` · 2026-12-14 08:42–14:40 · 验收记录 · 隔离 Web 宿主和适配器已加载，初始账本无法计量该适配器。那次试验未发模型请求。另在 Reviewer 分支验证了同系列版本证据修复。

<a id="record-u41"></a>

- `U41` · 2026-12-18 04:44–05:13 · 验收记录 · 参考端 Files 录屏含上传区、按来源分组的项目库，两个版本只占一张卡。DSH 初始页面是单会话版本清单。后来 Desktop 截图显示项目库、独立预览、比较和正确 PNG 字节。该轮记录 121 项通过、5 项跳过。

<a id="record-u42"></a>

- `U42` · 2026-12-18 08:11–09:01 · 验收记录 · 隔离 Desktop 0.3.0-rc.4 经交互式本地中转使用真实 edit 工具与记录型 Python 内核。08:11:16 和 08:14:47 的合成散点图共用六个观测值。后来独立 Notebook 标记为 `LATER_ONLY_6_POINTS_314`。这是受控流程验收。

<a id="record-u43"></a>

- `U43` · 2026-12-18 09:01–12:08 · 验收记录 · 五页对照在独立构建 `0.1.15-dev.20260701.t220242.shaaa553de` 打开合成双圆 PNG，DSH Desktop 使用另一张散点图。0.1.76 的走查属于别轮。全页及分栏均有捕获。参考端显示 Python 3.11.18、115 个包和 Operations。DSH 显示 Python 3.14.7 及 38 个包。

<a id="record-u44"></a>

- `U44` · 2026-12-18 · 要求及后续记录 · 早期终端 v3 缺产出日志及环境，验收明确禁止补造实测历史。另一轮受控运行另行提供合成 CSV 后，两个散点图 PNG 重放字节均与原件相同。

<a id="record-u45"></a>

- `U45` · 2026-12-09 00:12–02:00 · 验收记录 · 另有实时预览方案采用 Tinymist 网页的 SVG 渲染及浏览器文字层。排查发现同一可见选词得到不同终点坐标。目标流程要求在 PDF 中精确选词并回到源码。

<a id="record-u46"></a>

- `U46` · 2026-12-11 03:08–03:09 · 要求及后续记录 · DSH 侧栏用于查看文档和提出反馈。Science 查看器不提供直接改稿或接受、拒绝修订的操作。放弃了额外的编辑器及侧栏依赖。

<a id="record-u47"></a>

- `U47` · 2026-12-11 04:39–04:41 · 验收记录 · 曾单独用 `jubarte-docx` 从 Word 样本文档中读取批注与修订，输入散列未改变。曾考虑用于只读查看，未报告插件集成。

<a id="record-u48"></a>

- `U48` · 2026-12-13 05:35–08:30 · 要求及后续记录 · 产品讨论提出研究判断应由谁负责。所提范围优先保证来源可追、批注属于准确版本，并给读者提供可核对的差异和独立质疑。

<a id="record-u49"></a>

- `U49` · 2026-12-13 04:13 · 验收记录 · 早期内核方案保留语言工具及聊天内图像，排除嵌入 JupyterLab，验收当时不要求手动操作共享状态。后续需求加入人工接手。

<a id="record-u50"></a>

- `U50` · 2026-12-18 03:43–04:26 · 用户要求 · 曾对额外的 Desktop 安装项及先前会话不可见提出疑问。单凭报告无法判定发生删除，也无法确定原因。

<a id="record-u51"></a>

- `U51` · 2026-12-18 01:48–01:52 · 要求及后续记录 · 早期录屏虽能操作控件，仍未获认可。对照分工为 Claude Science 决定操作，DSH 决定界面，拍摄参考仅用于表现手法。

<a id="record-u52"></a>

- `U52` · 2026-12-19 06:58–07:00 · 验收记录 · 在审计工作区使用 Node 26.15.0、Vitest 5.1.2 及预备的合成 `DSH_ARTIFACT_TEST_PROJECT` 运行全部 17 个测试文件。两次运行各有 132 项，127 项通过，5 项按条件跳过。详细输出确认 Python 重绘及 Tinymist 实际编译定位图片通过。本次审计未操作产品界面或调用付费模型。

<a id="record-u53"></a>

- `U53` · 2026-12-19 · 本地 Git 树核验 · 树 `7ec2352416c7` 在 `package.json:38,93` 拟列入命令，在 `docs/science-baseline.md:35-50` 提出离线转换契约。见 `tools/migrate-archive.mjs:9-112` 和 `tests/migrate-archive.test.ts:31-91`。测试覆盖引用恢复、混合路径与切换前失败。两个文件均未进入可达提交。本次未运行转换工具。

<a id="record-u54"></a>

- `U54` · 2026-12-19 · 本地 Git 树核验 · 对照 `7ec2352416c7` 的 `src/artifact-reference.ts:40-58` 与 `f320ea9c0edf` 的 `src/artifact-reference.ts:41-70` 和 `tests/figure-annotation.test.ts:150-157`。两份树分别展示手写模式与 Zod 校验，后者附无效变体回归用例。

<a id="record-u55"></a>

- `U55` · 2026-12-19 · 本地 Git 树核验 · 树 `1bab7d910612` 的 `src/notebook.ts:18-21` 和 `tests/notebook.test.ts:9-41` 记录强制同源浏览器头及原跨站、活动智能体和忙碌智能体夹具。受信 Desktop 转发用例在现行测试中。

<a id="record-u56"></a>

- `U56` · 2026-12-19 · 本地 Git 树核验 · 树 `1bab7d910612` 的 `client/research.tsx:73-80,187-225,462-472` 在记录链接和聊天按钮中显示短标识，Messages 用归档标记兜底，Review 面板列本地核查。`src/research.ts:488-497` 只读取会话最后 20 次评阅。

<a id="files"></a>

## 文件清单

文件状态相对基准提交。`=` 表示未变，`M` 表示已修改，`+` 表示未跟踪。指纹为审计时文件 SHA-256 的前 12 个十六进制字符。每行链接至各相关章节中首条直接引用该文件的决定。按路径搜索可找到其余决定。

| 路径 | 状态 | SHA-256 | 各章关联决定 |
| --- | :---: | --- | --- |
| [`.agents/skills/style-validator/SKILL.md`](.agents/skills/style-validator/SKILL.md) | `=` | `f40d453809d1` | [`TST-01`](#tst-01) |
| [`.agents/skills/style-validator/scripts/check.py`](.agents/skills/style-validator/scripts/check.py) | `=` | `84a4df564695` | [`TST-01`](#tst-01) |
| [`.agents/skills/style-validator/scripts/contract.md`](.agents/skills/style-validator/scripts/contract.md) | `=` | `4f7e35af19e4` | [`TST-01`](#tst-01) |
| [`.codex/agents/reviewer.toml`](.codex/agents/reviewer.toml) | `=` | `21d05dc48889` | [`GOV-01`](#gov-01) |
| [`.github/workflows/publish.yml`](.github/workflows/publish.yml) | `=` | `ad6d7be6cc6f` | [`REL-01`](#rel-01) |
| [`.github/workflows/test.yml`](.github/workflows/test.yml) | `=` | `f7f49e7c2b8c` | [`GOV-06`](#gov-06) · [`TST-05`](#tst-05) · [`REL-02`](#rel-02) |
| [`.gitignore`](.gitignore) | `=` | `09e90a4b77f6` | [`PKG-03`](#pkg-03) |
| [`.oxlintrc.json`](.oxlintrc.json) | `=` | `a285109f601e` | [`REL-04`](#rel-04) |
| [`.pre-commit-config.yaml`](.pre-commit-config.yaml) | `=` | `63b7d21e86d6` | [`GOV-07`](#gov-07) · [`TST-05`](#tst-05) · [`REL-03`](#rel-03) |
| [`AGENTS.md`](AGENTS.md) | `=` | `1b370bfb1d8d` | [`SCP-05`](#scp-05) · [`GOV-01`](#gov-01) · [`REL-05`](#rel-05) |
| [`LICENSE-3Dmol`](LICENSE-3Dmol) | `=` | `830af40a578c` | [`PKG-08`](#pkg-08) |
| [`LICENSE-MIT`](LICENSE-MIT) | `=` | `19cd105f03b9` | [`PKG-08`](#pkg-08) |
| [`NOTICE`](NOTICE) | `=` | `8aa58d38c99f` | [`SCP-06`](#scp-06) · [`PKG-08`](#pkg-08) |
| [`README.md`](README.md) | `M` | `82f6f27fecc4` | [`SCP-01`](#scp-01) · [`HST-01`](#hst-01) · [`MOD-01`](#mod-01) · [`PKG-01`](#pkg-01) · [`FIL-01`](#fil-01) · [`TYP-08`](#typ-08) · [`MAP-01`](#map-01) · [`DOC-01`](#doc-01) · [`FIG-01`](#fig-01) · [`PIN-01`](#pin-01) · [`REF-04`](#ref-04) · [`MIG-04`](#mig-04) · [`ENV-01`](#env-01) · [`KER-01`](#ker-01) · [`NBK-01`](#nbk-01) · [`ART-03`](#art-03) · [`EXP-08`](#exp-08) · [`PRV-03`](#prv-03) · [`REV-14`](#rev-14) · [`REL-09`](#rel-09) · [`DEM-28`](#dem-28) |
| [`client/ArtifactLibrary.tsx`](client/ArtifactLibrary.tsx) | `+` | `b0d10d599bcd` | [`LIB-01`](#lib-01) · [`EXP-14`](#exp-14) · [`NET-08`](#net-08) |
| [`client/Import.tsx`](client/Import.tsx) | `M` | `76109c6a09c1` | [`MIG-01`](#mig-01) · [`LIB-17`](#lib-17) |
| [`client/Notebook.tsx`](client/Notebook.tsx) | `+` | `7c7ab44d8748` | [`FIL-08`](#fil-08) · [`NBK-03`](#nbk-03) |
| [`client/PdbFilePane.tsx`](client/PdbFilePane.tsx) | `=` | `9790a1e69820` | [`FIL-01`](#fil-01) |
| [`client/QuoteComment.tsx`](client/QuoteComment.tsx) | `=` | `718423a1ad45` | [`DOC-01`](#doc-01) |
| [`client/Reviewer.tsx`](client/Reviewer.tsx) | `M` | `a01906b2789b` | [`REV-03`](#rev-03) |
| [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx) | `=` | `4696f073bc49` | [`PKG-05`](#pkg-05) · [`TYP-19`](#typ-19) · [`MAP-05`](#map-05) · [`DOC-01`](#doc-01) |
| [`client/artifact-open.ts`](client/artifact-open.ts) | `=` | `4b39df570f35` | [`PIN-05`](#pin-05) · [`REF-06`](#ref-06) |
| [`client/image-quote.ts`](client/image-quote.ts) | `M` | `6c6ea85e7b8e` | [`PIN-01`](#pin-01) · [`REF-02`](#ref-02) |
| [`client/image.tsx`](client/image.tsx) | `M` | `a20bdeb61394` | [`FIG-05`](#fig-05) · [`PIN-02`](#pin-02) · [`REF-05`](#ref-05) · [`LIB-14`](#lib-14) |
| [`client/index.tsx`](client/index.tsx) | `=` | `d832556ff119` | [`HST-03`](#hst-03) · [`MAP-01`](#map-01) · [`DOC-05`](#doc-05) |
| [`client/pdb.tsx`](client/pdb.tsx) | `=` | `28c088730b5d` | [`FIL-01`](#fil-01) · [`TST-08`](#tst-08) |
| [`client/plugin.ts`](client/plugin.ts) | `=` | `c6c3b60cb67c` | [`SCP-02`](#scp-02) · [`HST-03`](#hst-03) |
| [`client/research-navigation.ts`](client/research-navigation.ts) | `+` | `f64ed5548e0d` | [`REF-08`](#ref-08) · [`NBK-02`](#nbk-02) · [`TST-10`](#tst-10) |
| [`client/research.css`](client/research.css) | `M` | `95406cccf55f` | [`FIL-06`](#fil-06) · [`NBK-03`](#nbk-03) · [`LIB-05`](#lib-05) · [`PRV-13`](#prv-13) · [`REV-14`](#rev-14) |
| [`client/research.tsx`](client/research.tsx) | `M` | `cc978c410941` | [`REF-07`](#ref-07) · [`MIG-15`](#mig-15) · [`ARC-01`](#arc-01) · [`KER-12`](#ker-12) · [`NBK-01`](#nbk-01) · [`LIB-01`](#lib-01) · [`EXP-04`](#exp-04) · [`PRV-01`](#prv-01) · [`REV-05`](#rev-05) · [`NET-08`](#net-08) |
| [`client/scientific-files.tsx`](client/scientific-files.tsx) | `=` | `3f7d43b4d4a5` | [`FIL-04`](#fil-04) · [`DEM-18`](#dem-18) |
| [`client/typst-highlight.ts`](client/typst-highlight.ts) | `=` | `d84513694553` | [`PKG-05`](#pkg-05) · [`MAP-03`](#map-03) |
| [`client/typst-quote-link.ts`](client/typst-quote-link.ts) | `=` | `1e7d6c30f0b7` | [`MAP-12`](#map-12) |
| [`client/typst.css`](client/typst.css) | `=` | `70864a9e536a` | [`MAP-01`](#map-01) · [`DOC-01`](#doc-01) · [`PIN-03`](#pin-03) |
| [`client/word-quote.tsx`](client/word-quote.tsx) | `=` | `e6a9a651a8d0` | [`DOC-01`](#doc-01) |
| [`cordis.patch.yml`](cordis.patch.yml) | `M` | `21b40184ffd0` | [`SCP-02`](#scp-02) · [`HST-01`](#hst-01) · [`MOD-01`](#mod-01) |
| [`docs/decisions/typst-highlighting.md`](docs/decisions/typst-highlighting.md) | `=` | `f18127d65bca` | [`MAP-01`](#map-01) |
| [`docs/parity.md`](docs/parity.md) | `M` | `47b7972eb4c9` | [`SCP-03`](#scp-03) · [`HST-13`](#hst-13) · [`MOD-01`](#mod-01) · [`FIL-09`](#fil-09) · [`MIG-18`](#mig-18) · [`ENV-01`](#env-01) · [`NBK-06`](#nbk-06) · [`ART-03`](#art-03) · [`LIB-02`](#lib-02) · [`EXP-05`](#exp-05) · [`PRV-01`](#prv-01) · [`REV-01`](#rev-01) · [`CHK-11`](#chk-11) · [`NET-04`](#net-04) · [`TST-05`](#tst-05) · [`DEM-01`](#dem-01) |
| [`docs/review.md`](docs/review.md) | `=` | `132fba6d45c7` | [`REV-01`](#rev-01) · [`GOV-03`](#gov-03) |
| [`docs/science-baseline.md`](docs/science-baseline.md) | `M` | `9f18d933ea8f` | [`SCP-01`](#scp-01) · [`MOD-02`](#mod-02) · [`FIL-04`](#fil-04) · [`MIG-01`](#mig-01) · [`ARC-01`](#arc-01) · [`KER-03`](#ker-03) · [`ART-12`](#art-12) · [`EXP-08`](#exp-08) · [`CHK-01`](#chk-01) · [`NET-06`](#net-06) · [`DEM-26`](#dem-26) |
| [`package-lock.json`](package-lock.json) | `=` | `b8482a6f4cb9` | [`PKG-01`](#pkg-01) · [`REL-02`](#rel-02) |
| [`package.json`](package.json) | `=` | `7612c27c559a` | [`HST-01`](#hst-01) · [`PKG-01`](#pkg-01) · [`MAP-14`](#map-14) · [`DOC-13`](#doc-13) · [`FIG-04`](#fig-04) · [`ART-21`](#art-21) · [`TST-06`](#tst-06) · [`REL-01`](#rel-01) |
| [`src/artifact-reference.ts`](src/artifact-reference.ts) | `M` | `6a58c5cb56f1` | [`REF-01`](#ref-01) · [`MIG-09`](#mig-09) · [`ARC-12`](#arc-12) · [`ART-02`](#art-02) · [`LIB-09`](#lib-09) · [`EXP-05`](#exp-05) · [`TST-10`](#tst-10) |
| [`src/capsule.ts`](src/capsule.ts) | `=` | `88c36e17fbfb` | [`EXP-08`](#exp-08) · [`CHK-06`](#chk-06) |
| [`src/claim-review.ts`](src/claim-review.ts) | `=` | `7d4d78245ca8` | [`SCP-07`](#scp-07) · [`REF-10`](#ref-10) · [`CHK-01`](#chk-01) |
| [`src/claude-images.ts`](src/claude-images.ts) | `+` | `234e56cb36f2` | [`ARC-06`](#arc-06) |
| [`src/claude-import.ts`](src/claude-import.ts) | `M` | `0345e095facb` | [`MIG-06`](#mig-06) · [`ARC-01`](#arc-01) |
| [`src/contracts.ts`](src/contracts.ts) | `=` | `ae31d2f2e72a` | [`HST-08`](#hst-08) · [`TYP-01`](#typ-01) |
| [`src/conversation-import.ts`](src/conversation-import.ts) | `M` | `aa7a2a3897bd` | [`HST-12`](#hst-12) · [`REF-10`](#ref-10) · [`MIG-03`](#mig-03) · [`ARC-03`](#arc-03) · [`ART-23`](#art-23) |
| [`src/delimited.ts`](src/delimited.ts) | `=` | `6c1ea5545b2f` | [`FIL-05`](#fil-05) · [`CHK-04`](#chk-04) |
| [`src/errors.ts`](src/errors.ts) | `=` | `a3f31d6ea636` | [`TYP-02`](#typ-02) |
| [`src/figure-source.ts`](src/figure-source.ts) | `=` | `17aac8bdde50` | [`FIG-02`](#fig-02) |
| [`src/http.ts`](src/http.ts) | `=` | `99fe7dd474e6` | [`HST-06`](#hst-06) · [`TYP-02`](#typ-02) · [`MAP-05`](#map-05) |
| [`src/index.ts`](src/index.ts) | `=` | `7ab8259a669b` | [`HST-08`](#hst-08) · [`TYP-03`](#typ-03) |
| [`src/kernel-tools.ts`](src/kernel-tools.ts) | `M` | `ff2a4ec1ad2f` | [`REF-08`](#ref-08) · [`ENV-01`](#env-01) · [`KER-02`](#ker-02) · [`NBK-05`](#nbk-05) · [`ART-03`](#art-03) · [`PRV-06`](#prv-06) · [`NET-06`](#net-06) |
| [`src/notebook.ts`](src/notebook.ts) | `+` | `0bd6ec3f8b20` | [`NBK-04`](#nbk-04) |
| [`src/plugin.ts`](src/plugin.ts) | `M` | `1e381876851b` | [`HST-02`](#hst-02) · [`MOD-07`](#mod-07) · [`TYP-01`](#typ-01) · [`FIG-01`](#fig-01) · [`REF-09`](#ref-09) · [`MIG-07`](#mig-07) · [`NBK-04`](#nbk-04) · [`ART-18`](#art-18) · [`LIB-03`](#lib-03) · [`EXP-14`](#exp-14) · [`PRV-15`](#prv-15) · [`REV-02`](#rev-02) · [`NET-04`](#net-04) |
| [`src/process-runner.ts`](src/process-runner.ts) | `=` | `9c2fad5ee5e3` | [`TYP-04`](#typ-04) |
| [`src/project-artifacts.ts`](src/project-artifacts.ts) | `+` | `1100041e8ba8` | [`ART-18`](#art-18) · [`LIB-03`](#lib-03) · [`EXP-10`](#exp-10) |
| [`src/research-tools.ts`](src/research-tools.ts) | `M` | `1fbcc2647da3` | [`MOD-09`](#mod-09) · [`FIG-05`](#fig-05) · [`REF-08`](#ref-08) · [`ARC-11`](#arc-11) · [`ART-03`](#art-03) · [`REV-14`](#rev-14) · [`CHK-07`](#chk-07) |
| [`src/research.ts`](src/research.ts) | `M` | `64dc725ac6d3` | [`MIG-12`](#mig-12) · [`ARC-05`](#arc-05) · [`ENV-05`](#env-05) · [`KER-11`](#ker-11) · [`NBK-07`](#nbk-07) · [`ART-01`](#art-01) · [`LIB-14`](#lib-14) · [`EXP-01`](#exp-01) · [`PRV-02`](#prv-02) · [`REV-02`](#rev-02) · [`CHK-07`](#chk-07) |
| [`src/reviewer-settings.ts`](src/reviewer-settings.ts) | `=` | `753df2b2183d` | [`REV-01`](#rev-01) · [`DEM-21`](#dem-21) |
| [`src/reviewer.ts`](src/reviewer.ts) | `M` | `6bb228ba868a` | [`MOD-04`](#mod-04) · [`PRV-05`](#prv-05) · [`REV-06`](#rev-06) |
| [`src/science-lookup.ts`](src/science-lookup.ts) | `=` | `5381ff42fdfd` | [`NET-01`](#net-01) · [`DEM-24`](#dem-24) |
| [`src/subprocess.ts`](src/subprocess.ts) | `=` | `92a64a935440` | [`TYP-04`](#typ-04) |
| [`src/tinymist-preview.ts`](src/tinymist-preview.ts) | `=` | `63c768d7b954` | [`TYP-05`](#typ-05) · [`MAP-09`](#map-09) |
| [`src/typst-preview.ts`](src/typst-preview.ts) | `=` | `7ebf1356cac3` | [`TYP-01`](#typ-01) · [`MAP-09`](#map-09) · [`TST-08`](#tst-08) |
| [`src/typst-quote.ts`](src/typst-quote.ts) | `=` | `47852494c31c` | [`MAP-09`](#map-09) · [`TST-07`](#tst-07) |
| [`tests/claim-review.test.ts`](tests/claim-review.test.ts) | `=` | `46189f6b8dd3` | [`FIL-05`](#fil-05) · [`EXP-04`](#exp-04) · [`CHK-01`](#chk-01) · [`TST-13`](#tst-13) · [`DEM-03`](#dem-03) |
| [`tests/claude-images.test.ts`](tests/claude-images.test.ts) | `+` | `06d00f470f5a` | [`ARC-06`](#arc-06) · [`TST-09`](#tst-09) |
| [`tests/conversation-import.test.ts`](tests/conversation-import.test.ts) | `M` | `df42d08e8fde` | [`MIG-03`](#mig-03) · [`ARC-02`](#arc-02) · [`ART-05`](#art-05) · [`TST-09`](#tst-09) · [`DEM-03`](#dem-03) |
| [`tests/desktop-import-notice.test.tsx`](tests/desktop-import-notice.test.tsx) | `+` | `0afebd900f00` | [`MIG-02`](#mig-02) · [`TST-09`](#tst-09) |
| [`tests/figure-annotation.test.ts`](tests/figure-annotation.test.ts) | `M` | `6d550b896a9b` | [`HST-07`](#hst-07) · [`MOD-07`](#mod-07) · [`FIG-01`](#fig-01) · [`PIN-03`](#pin-03) · [`REF-01`](#ref-01) · [`TST-10`](#tst-10) |
| [`tests/kernel-tools.test.ts`](tests/kernel-tools.test.ts) | `M` | `874fafd906c1` | [`ENV-02`](#env-02) · [`KER-02`](#ker-02) · [`NBK-08`](#nbk-08) · [`ART-06`](#art-06) · [`EXP-05`](#exp-05) · [`PRV-03`](#prv-03) · [`NET-06`](#net-06) · [`TST-11`](#tst-11) · [`DEM-08`](#dem-08) |
| [`tests/notebook.test.ts`](tests/notebook.test.ts) | `+` | `dbefb28fc663` | [`NBK-04`](#nbk-04) · [`TST-11`](#tst-11) · [`DEM-11`](#dem-11) |
| [`tests/package-contents.test.ts`](tests/package-contents.test.ts) | `=` | `d753c67e303a` | [`PKG-02`](#pkg-02) · [`ARC-09`](#arc-09) · [`TST-06`](#tst-06) · [`REL-07`](#rel-07) |
| [`tests/pdb-viewer.test.tsx`](tests/pdb-viewer.test.tsx) | `=` | `32c8978c38c5` | [`FIL-02`](#fil-02) · [`TST-08`](#tst-08) · [`DEM-18`](#dem-18) |
| [`tests/project-artifacts.test.ts`](tests/project-artifacts.test.ts) | `+` | `4789146dacec` | [`ART-07`](#art-07) · [`LIB-03`](#lib-03) · [`EXP-01`](#exp-01) · [`TST-12`](#tst-12) · [`DEM-17`](#dem-17) |
| [`tests/research-navigation.test.ts`](tests/research-navigation.test.ts) | `+` | `b3f7bb7df5d7` | [`REF-08`](#ref-08) · [`NBK-02`](#nbk-02) · [`TST-10`](#tst-10) |
| [`tests/research.test.ts`](tests/research.test.ts) | `M` | `f4b2fa52e624` | [`ARC-10`](#arc-10) · [`ART-02`](#art-02) · [`EXP-01`](#exp-01) · [`PRV-02`](#prv-02) · [`REV-21`](#rev-21) · [`CHK-07`](#chk-07) · [`TST-12`](#tst-12) · [`DEM-13`](#dem-13) |
| [`tests/reviewer-dialog.test.tsx`](tests/reviewer-dialog.test.tsx) | `+` | `7c2e485310f4` | [`REV-05`](#rev-05) · [`TST-13`](#tst-13) |
| [`tests/reviewer-settings.test.ts`](tests/reviewer-settings.test.ts) | `=` | `22ec0de73c27` | [`REV-02`](#rev-02) · [`TST-13`](#tst-13) · [`DEM-21`](#dem-21) |
| [`tests/reviewer.test.ts`](tests/reviewer.test.ts) | `M` | `aa80097ce6a4` | [`PRV-07`](#prv-07) · [`REV-06`](#rev-06) · [`TST-13`](#tst-13) · [`DEM-22`](#dem-22) |
| [`tests/science-lookup.test.ts`](tests/science-lookup.test.ts) | `=` | `3e2000793709` | [`NET-01`](#net-01) · [`TST-13`](#tst-13) · [`DEM-24`](#dem-24) |
| [`tests/source-mapping.test.ts`](tests/source-mapping.test.ts) | `=` | `99bc58df5386` | [`TYP-10`](#typ-10) · [`MAP-09`](#map-09) · [`TST-07`](#tst-07) |
| [`tools/export-claude-science.mjs`](tools/export-claude-science.mjs) | `=` | `bb21a675e421` | [`PKG-07`](#pkg-07) · [`ARC-09`](#arc-09) · [`TST-09`](#tst-09) |
| [`tools/figure-source.mjs`](tools/figure-source.mjs) | `=` | `872ca566a3af` | [`PKG-07`](#pkg-07) · [`FIG-04`](#fig-04) |
| [`tools/jupyter-bridge.py`](tools/jupyter-bridge.py) | `M` | `8c8b36d4b9d9` | [`PKG-07`](#pkg-07) · [`ENV-03`](#env-03) · [`KER-01`](#ker-01) · [`PRV-06`](#prv-06) · [`TST-11`](#tst-11) |
| [`tsconfig.check.json`](tsconfig.check.json) | `=` | `82a0f2834e93` | [`PKG-03`](#pkg-03) · [`REL-04`](#rel-04) |
| [`tsconfig.json`](tsconfig.json) | `=` | `7c6df04892b9` | [`PKG-03`](#pkg-03) · [`REL-04`](#rel-04) |
| [`vendor/typst-syntax/LICENSE-LibrePaper`](vendor/typst-syntax/LICENSE-LibrePaper) | `=` | `24e8fce6a0af` | [`PKG-09`](#pkg-09) |
| [`vendor/typst-syntax/LICENSE-Typst`](vendor/typst-syntax/LICENSE-Typst) | `=` | `62c7a1e35f56` | [`PKG-09`](#pkg-09) |
| [`vendor/typst-syntax/NOTICE-Typst`](vendor/typst-syntax/NOTICE-Typst) | `=` | `177824477754` | [`PKG-09`](#pkg-09) |
| [`vendor/typst-syntax/README.md`](vendor/typst-syntax/README.md) | `=` | `106b964fbce7` | [`PKG-09`](#pkg-09) · [`MAP-09`](#map-09) |
| [`vendor/typst-syntax/typst-syntax.wasm`](vendor/typst-syntax/typst-syntax.wasm) | `=` | `e38318d48a8d` | [`PKG-09`](#pkg-09) |
| [`vite.config.ts`](vite.config.ts) | `=` | `e032b1fb4959` | [`PKG-04`](#pkg-04) |
