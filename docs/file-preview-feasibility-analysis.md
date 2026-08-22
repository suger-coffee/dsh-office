# 文件引用页面内预览可行性分析

## 1. 文档目的与需求边界

本文基于以下三个本地仓库的源码和文档整理：

- 目标仓库：`D:/Work/dsh-office`
- DeepSeek-harness：`D:/Work/deepseek-harness`
- VSCode-office：`D:/Work/vscode-office`

用户需求可以拆成四个明确目标：

1. 在聊天中，对类似截图所示的可引用文件路径、`@file` 引用、工具结果中的文件路径点击后，**直接在当前页面右侧打开预览**。
2. 预览支持的文件类型、解析能力和交互范围，尽量接近 VSCode-office。
3. 保留“交给操作系统默认应用打开”的能力，作为页面内预览之外的显式 fallback/操作。
4. 在编码前先完成可行性分析、关键推断和分阶段实现方案。

### 附图的指令属性

附件是用户提供的界面示例/交互上下文，不是 DeepSeek-harness 的系统指令，也不应改变仓库中的插件约束。本文将附件用于确认交互意图：文件引用是可点击的，点击后希望在当前应用内形成一个右侧预览面板；实现规则以用户文字需求和两个参考仓库的源码为准。

### 本文不包含的工作

- 不在本阶段修改 DeepSeek-harness 或 VSCode-office 源码。
- 不在本阶段实现预览组件、Host RPC 或文件解析器。
- 不承诺一次性复制 VSCode-office 的全部编辑、导出、Git、HTTP 请求和压缩包能力。

当前 `dsh-office` 只有 Git 元数据，没有现成应用代码，因此后续实现需要先确定承载 DeepSeek-harness Web Client 的入口和构建方式。

> 实现状态说明：后续实现已落在 `D:/Work/deepseek-harness` 的 `codex/file-preview` 分支。本文前面的章节保留为需求与架构依据，下面的结论以当前代码为准。

## 2. 结论摘要

**总体可行，但应采用“DeepSeek-harness 原生插件 + 页面内预览 capability + Host 受控读取”的架构，不能直接搬运 VS Code CustomEditorProvider。**

- **高可行性**：文本、Markdown、JSON、代码、图片、SVG、基础 HTML、PDF 只读预览。
- **中等可行性**：CSV/TSV/Excel、Word、PowerPoint、EPUB。前端解析器可复用或重新封装，但需要二进制读取、Worker、内存上限和大文件策略。
- **较高成本/后置**：PSD、XMind、Parquet、字体、压缩包、Java `.class` 反编译，以及 Markdown 编辑、Office 保存和导出。
- **关键差异**：VSCode-office 的 `ViewColumn.Beside` 是 VS Code 编辑器列，不是浏览器页面中的 pane；DeepSeek-harness 需要自己实现右侧面板布局、选中状态、关闭/返回和数据加载。
- **安全底线**：浏览器不能提交任意绝对路径让 Host 直接读取。读取请求必须经过 session/workspace 根目录解析、路径规范化、权限校验、大小/类型限制和信任边界。

推荐先交付一个 **MVP**：

> 点击文件引用 -> 当前页面右侧打开可关闭的 PreviewPane；首批支持文本/代码、Markdown、图片/SVG、PDF；失败时显示明确错误并提供“用默认应用打开”。

## 3. DeepSeek-harness 关键架构

### 3.1 插件化约束

DeepSeek-harness 基于 Cordis。架构文档明确说明：所有产品能力都是插件，插件通过 service、typed event 和可撤销 effect 挂载；没有应该被直接修改的“特权核心”。新能力应接入已有扩展点，而不是把分支写进 agent loop。

重要约束：

- Capability 需要分成 **Service Definition、Service Provider、Consumer** 三个角色。
- 持久化事实使用 `session/event`；纯 UI 状态不应为了方便而写入 session log。
- Web Client 的业务 UI 使用 `ConversationNodeDefinition` 和 keyed renderer。
- 工具调用/结果显示由工具通过 `presentCall` / `presentResult` 提供 provider-neutral 的 `ToolCallView` / `ToolResultView`。

参考位置：

- `deepseek-harness/docs/architecture.md:9-13,53-59,92-125`
- `deepseek-harness/docs/cookbook/extension-cookbook.md:7-37`

### 3.2 文件引用不是预览能力

`@deepseek-ai/dsh-file-reference-local` 当前职责是“发现候选路径并向模型提供引用指引”：

- 以 session `cwd` 为工作区根；缺少时回退到宿主进程 cwd。
- 默认 `maxResults=20`、`maxEntries=10000`。
- 默认排除 `.git` 和 `node_modules`。
- 不跟随目录符号链接。
- 索引只保存路径，文件内容仍由模型侧 `read` 工具读取。
- 工具结果后会使相关索引失效，避免候选列表长期陈旧。

这意味着文件引用服务可以直接作为预览入口的“路径解析前置条件”，但不能把它当作文件内容服务，也不能让 UI 根据字符串猜测任意路径。

参考位置：

- `deepseek-harness/packages/context/file-reference-local/README.zh.md:5-17,21-45`
- `deepseek-harness/packages/context/file-reference-local/src/search.ts:1-18,74-90,159-169`

### 3.3 当前 `read` 和结果卡片能力

`dsh-tool-fs` 的 `read` 是模型面对 UTF-8 文本的工具，不是通用文件预览 API：

- 支持 `file_path`、1-based `offset`、`limit`。
- 返回带原始行号的窗口，默认/最大行数受部署 cap 限制。
- 大文件或大小未知文件走流式读取。
- 每行长度和返回字节数有上限。
- 只读取 UTF-8 文本；Office、PDF、音视频和其他二进制格式不在该工具契约内。

工具结果已经具备很好的“卡片呈现”基础：

- `ToolResultView` 是可扩展的 discriminated union。
- `ReadResultView` 携带 `path`、`offset`、`lines`、`totalLines`、可选 `lang` 和 fallback `content`。
- `presentationMeta` 将结构化窗口持久化到 session log，`presentResult` 在 live/replay 时恢复。
- `ReadBlock` 已经实现行号、语法高亮、复制、折叠和窗口提示。

因此，**工具结果中的“读取内容”可以在预览面板中复用为首个数据源，但它不能替代按路径重新读取文件的预览服务**。工具结果可能只是一段窗口，也可能已经过时；右侧预览通常需要完整文件或独立的分页/渲染数据。

参考位置：

- `deepseek-harness/packages/fs/tool-fs/src/read.ts:69-83,120-190`
- `deepseek-harness/packages/core/tools/src/presentation.ts:120-140,270-300`
- `deepseek-harness/packages/client/ui-primitives/README.zh.md:5,25`

### 3.4 当前文件点击链路

现有链路可以概括为：

```text
文件路径/inline code
  -> MarkdownText / ToolRow / ReadRow
  -> owner.openFile(path)
  -> ui-conversation 注入
  -> resolveWorkspacePath(session.cwd, path)
  -> workspaces.openPath(path)
  -> host.openPath(path)
  -> 操作系统默认应用
```

证据：

- `deepseek-harness/packages/client/ui-primitives/src/markdown/render.tsx:130,249`：只有 resolver 确认真实文件后，inline code 才变成按钮；未解析 token 保持静态文本。
- `deepseek-harness/packages/client/ui-conversation/src/client/apply.ts:399-403`：`openFile` 最终调用 `workspaces.openPath(resolveWorkspacePath(cwd, path))`。
- `deepseek-harness/packages/client/runtime/src/client/workspaces/service.ts:241-250`：`openPath` 调用 `api.host.openPath`。
- `deepseek-harness/packages/host/apiproxy/README.zh.md:53`：Host 使用 Windows `Invoke-Item`、macOS `open` 或 Linux `xdg-open` 交给默认应用。

**根本缺口不是点击事件，而是缺少“页面内文件内容读取/渲染”的 capability，以及缺少右侧 pane 的 UI 状态和布局。**

## 4. VSCode-office 实现拆解

### 4.1 扩展入口和路由

VSCode-office 使用 VS Code 的 `registerCustomEditorProvider()` 注册自定义编辑器/只读编辑器。`OfficeViewerProvider` 根据文件后缀选择 route，再通过 React Webview 加载对应 viewer；PDF 使用单独的 PDF.js HTML viewer。

主要路径：

- `vscode-office/src/extension.ts:44-45`：注册 Markdown custom editor。
- `vscode-office/src/provider/officeViewerProvider.ts:16-26`：注册 office、HTML、图片、Parquet 等 custom editor。
- `vscode-office/src/provider/officeViewerProvider.ts:32-110`：按后缀设置 route、配置 Webview 资源根、加载 PDF/HTML 或调用默认打开。
- `vscode-office/src/react/main.tsx:10-62`：route 到 React viewer 的 lazy 映射。

这套设计最值得借鉴的是 **扩展名 -> 稳定 route -> 独立 renderer/adapter**，而不是 VS Code 的 API 形状。

### 4.2 支持类型矩阵

README 和源码共同表明 VSCode-office 的目标范围包括：

| 类别 | 类型/后缀 | 适合迁移到页面内预览的判断 |
|---|---|---|
| 文本/文档 | `.md`、`.markdown`、HTML、`.http`、`.rest` | 高；Markdown 可先只读，编辑后置 |
| Excel/表格 | `.xls`、`.xlsx`、`.xlsm`、`.csv`、`.tsv`、`.ods`、`.parquet` | 中；需要二进制读取、分页和大表虚拟化 |
| Word | `.docx`、`.dotx` | 中；需要 DOCX 解包和 HTML/布局转换 |
| PowerPoint | `.pptx`、`.pptm` | 中；需要逐页渲染和资源解析 |
| PDF/电子书 | `.pdf`、`.epub` | 中到高；成熟库较多，但包体和 Worker 配置要单独处理 |
| 图片/矢量 | jpg、png、gif、apng、bmp、ico、cur、webp、`.svg` | 高；注意 SVG 脚本和外部资源隔离 |
| 设计/图表 | `.psd`、`.xmind`、`.icns` | 中到低；可独立加载，首期不应阻塞基础 MVP |
| 字体 | `.ttf`、`.woff`、`.woff2`、`.otf` | 中；需要 Blob URL 和卸载策略 |
| 压缩包 | `.zip`、`.jar`、`.7z`、`.rar`、`.tar*`、`.apk`、`.vsix`、`.crx` | 中；应先做目录树和单文件抽取，禁止无界解压 |
| Java | `.class` | 低到中；需要 WASM/服务端反编译器，建议后置 |
| 特殊/未支持 | 其余格式 | 必须明确显示 unsupported，并提供外部打开 |

注意：README 列出了 HEIC/TIFF、HTTP 请求和更多压缩格式；`OfficeViewerProvider` 的核心 route 还通过 archive/class/web-unsupported provider 分流，不能只依据一个文件的 switch 断言完整能力。源码中 `.tsv` 已进入 Excel route，但 README 的 Excel 行没有完整列出它，这是文档与实现的小不一致。

参考位置：

- `vscode-office/README.md:7-20,28-43,56-63`
- `vscode-office/src/provider/officeViewerProvider.ts:43-110`
- `vscode-office/src/react/main.tsx:10-62`

### 4.3 Markdown 的交互边界

VSCode-office 的 Markdown provider 不只是预览器，它是可编辑的 `CustomTextEditorProvider`：

- 通过 Webview 初始化内容、主题、workspace 资源和滚动状态。
- 监听 `save`、`doSave`、外部更新、图片插入、导出和设置同步。
- 本地链接经过 URI 解析后在 VS Code 中打开；外部链接交给 `openExternal`。
- “在 VS Code 中编辑”使用 `ViewColumn.Active/Beside`。

参考位置：`vscode-office/src/provider/markdownEditorProvider.ts:135-239,290-305`。

迁移到 DeepSeek-harness 时应先复用其 **解析/渲染能力和链接解析规则**，不要一开始就复制完整编辑器和保存协议。页面内只读预览与编辑器的状态、冲突、保存和权限模型不同。

## 5. 目标架构

### 5.1 建议的 capability seam

新增一个 `filePreview` capability，至少拆成以下三层：

1. **Service Definition**
   - `resolve(path, sessionContext)`：将 session cwd 下的相对路径解析为受控的 preview target。
   - `stat(target)`：返回扩展名、MIME、大小、版本/etag 和可读性。
   - `readText(target, range?)`：分页读取文本窗口。
   - `readBytes(target, range?)`：受上限约束的二进制读取或临时资源句柄。
   - `openExternal(target)`：明确调用现有默认应用打开能力。

2. **Service Provider**
   - 本地 Host provider：复用 `ctx.fs` 的 workspace/sandbox 语义，所有读取都以 session cwd 和 Host 信任边界为准。
   - 未来可替换远程 provider：例如远程工作区、虚拟 URI 或沙箱文件系统，不改变 UI renderer。

3. **Consumers**
   - Chat 文件引用 resolver。
   - 工具卡片的 `openFile` 回调。
   - 右侧 `PreviewPane`。
   - 可选的“在默认应用打开”按钮。

不要把预览数据直接塞进 agent loop，也不要把二进制内容写入普通 assistant 文本事件。预览选中项默认是客户端 UI 状态；只有产品明确要求跨刷新/跨设备恢复时，才增加独立的 session event。

### 5.2 Host RPC 设计原则

现有 `host.openPath` 只能做桌面交接，不能满足页面预览。建议新增受控 RPC（名称可在实现阶段确定，例如 `host.filePreview.read`）：

```text
请求：session/workspace 标识 + workspace-relative path + operation + range
响应：target token + file metadata + bounded content/bytes + version
```

关键原则：

- 首选 workspace-relative path；绝对路径只在 Host 端内部产生。
- Host 端重新解析并规范化路径，拒绝 `..` 穿越、未授权 workspace、危险 symlink 和不允许的 scheme。
- 请求携带取消信号；大文件使用分页/流式或临时资源句柄，不一次性传输。
- 返回 `contentType`、`size`、`etag/version`、`truncated` 和结构化错误码。
- 二进制数据可采用分块、Blob URL 或一次性 token；不要让浏览器得到任意本地文件 URL。
- 读取与默认应用打开使用不同权限和错误呈现；`canOpenPath` 不能被当作“可预览”。

### 5.3 页面内右侧预览 UI

建议在现有 Chat layout 增加一个可选 pane，而不是新开浏览器窗口：

```text
ChatView
  ├─ conversation transcript
  └─ PreviewPane (0/1 active target)
       ├─ header: path, type, loading/error state
       ├─ renderer: keyed by resolved preview route
       └─ actions: close, refresh, open externally
```

交互要求：

- 点击文件引用或工具路径后打开/切换右侧 pane。
- 同一文件重复点击应聚焦已有 pane，而不是创建多个孤立实例。
- pane 可关闭；关闭后聊天宽度恢复。
- 预览加载、权限拒绝、文件不存在、文件被修改、格式不支持都要有独立状态。
- “外部打开”是单独的图标按钮，失败不应让页面预览崩溃。
- 移动/窄屏时 pane 退化为可返回的全宽视图或底部 sheet，不能压缩聊天到不可用宽度。

可以复用 DeepSeek-harness 已有的 `ReadBlock`、Markdown renderer 和 shared UI primitives；不要复制一套新的代码高亮、按钮和折叠控件。

### 5.4 Renderer registry

建立类似 VSCode-office route 的 keyed registry：

```text
preview route
  -> canHandle(metadata)
  -> load/parse adapter
  -> React renderer
  -> capability-specific fallback
```

建议的首批 route：

- `text`：UTF-8 文本、JSON、代码，沿用 ReadBlock 风格并支持分页。
- `markdown`：只读 Markdown，复用安全的 `MarkdownText`/KaTeX/Mermaid 能力。
- `image`：位图和 SVG，隔离脚本与外部资源。
- `pdf`：PDF.js 或等价 viewer，采用 Worker 和页级加载。

后续 route：`excel`、`word`、`ppt`、`epub`、`font`、`parquet`、`archive`、`psd`、`xmind`、`class`。

每个 adapter 需要声明：支持后缀/MIME、读取方式、最大建议大小、是否需要 Worker、是否只读、失败码和 fallback。

## 6. 分阶段实现方案

### Phase 0：承载和协议骨架

- 确认 `dsh-office` 是独立 Web Client、DeepSeek-harness fork，还是以插件包挂载到现有 Web profile。
- 添加 `filePreview` Service Definition、Host RPC schema、错误码和测试 fixture。
- 将现有 `openFile` 语义拆成 `previewFile` 与 `openExternalFile`，保留旧行为作为 fallback。
- 添加 pane layout contract，但先只渲染 loading/unsupported。

### Phase 1：MVP 只读预览

- 文本/代码：小文件整读，大文件分页；显示路径、语言、大小、版本。
- Markdown：安全渲染，不允许任意本地 URL 或不受信任 HTML。
- 图片/SVG：受控资源加载，SVG 禁止脚本执行。
- PDF：页级加载、缩放、页码和错误边界。
- 点击来源覆盖 inline code mention、`read` 卡片、diff/search 文件路径。
- 增加“刷新”和“用默认应用打开”。

### Phase 2：常见 Office

- CSV/TSV：表格分页、列宽约束、超大行保护。
- XLSX/XLSM/XLS/ODS：只读工作表、分页/虚拟化、公式结果显示；先不承诺完整编辑。
- DOCX：文档流式转换为 HTML/结构化块，保留图片和基本样式。
- PPTX：逐页渲染，优先文本、图片、基础形状。
- 复用 VSCode-office 已验证的解析库时，单独评估许可证、包体积、浏览器兼容和 Worker 能力。

### Phase 3：扩展类型和增强交互

- EPUB、字体、Parquet。
- 压缩包先展示目录树，再按 token 读取单个成员；禁止自动无界解压。
- PSD/XMind/ICNS/class 按独立 adapter 评估。
- 增加“从预览跳到行/页/工作表”的定位协议。

### Phase 4：编辑、保存和导出

- Markdown 编辑、保存冲突检测、外部变更同步。
- Office 编辑/保存只能在明确的文档模型和事务边界建立后进行。
- PDF/DOCX/HTML 导出作为独立能力，不阻塞只读预览。

## 7. 安全、性能和一致性

### 路径安全

- 以 session cwd/workspace 为根解析相对路径。
- Host 端做最终授权，不能信任浏览器传来的绝对路径。
- 拒绝路径穿越、未授权 symlink、未允许的 URI scheme 和超出 workspace 的 target。
- 对 HTML、SVG、Markdown 图片和压缩包内容做主动资源隔离，避免脚本、外链和路径注入。

### 性能

- 所有读取必须有最大字节数、超时和取消。
- 文本和表格采用分页/虚拟列表；PDF/PPT/EPUB 采用按页或按章节加载。
- 二进制优先使用临时句柄/分块，不把整文件复制进 React state。
- viewer 按 route lazy-load，避免首屏加载所有 Office 依赖。
- 缓存键至少包含规范化 target、版本/etag 和 renderer 版本；文件变更后失效。

### 一致性

- 工具结果中的 `ReadResultView` 是某次读取的快照，右侧预览是当前文件状态；两者应明确显示来源和可能的版本差异。
- 预览状态默认属于当前浏览器页面，不改变模型上下文。
- 若未来要求回放选中预览，应单独记录 `preview/open`、`preview/close` 等 UI 事件，而不是复用 `tool/result`。

## 8. 测试与验收标准

### 单元/契约测试

- 路径解析：相对路径、绝对路径、Windows drive、`..` 穿越、symlink、未授权 workspace。
- Host RPC：schema、取消、超时、大小上限、错误码、版本字段。
- route registry：后缀到 renderer 的穷举性、未知类型 fallback。
- Markdown/HTML/SVG：脚本、外部资源和危险 scheme 被隔离。
- 大文件：分页边界、空窗口、截断标记、重复请求取消。

### UI/集成测试

- inline code 文件 mention 点击后打开右侧 pane。
- `read`、diff、search 的路径点击走同一 `previewFile` 入口。
- pane 关闭、重复点击、刷新、外部打开和错误恢复。
- live session 与 replay session 都能显示工具卡片和预览。
- 窄屏/移动布局不遮挡聊天内容。

### 验收定义

MVP 至少满足：

1. 点击一个 session cwd 下存在的 `.ts`、`.md`、`.png`、`.svg`、`.pdf`，页面右侧出现对应预览。
2. 点击不存在或无权限文件时，显示可理解的错误，不触发任意本地路径读取。
3. 点击“用默认应用打开”仍调用现有 `host.openPath`，并在 headless 环境给出不可用状态。
4. 关闭 pane 后聊天可正常恢复；刷新页面后不会产生重复 pane 或 stale 请求。
5. 现有文件引用候选搜索、模型 `read` 工具和 session replay 行为不回归。

## 9. 风险与决策建议

### 主要风险

- **目标应用形态尚未确定**：`dsh-office` 为空，若先实现 viewer 再确定 Web Client 挂载方式，可能造成接口返工。
- **二进制读取边界**：现有 `read` 仅覆盖 UTF-8 文本，Office 预览需要新的 Host/connection 契约。
- **依赖体积和 Worker**：PDF、Office、PPT、PSD 等解析器会显著增加 bundle 和内存占用。
- **安全模型差异**：VS Code Webview 的 `localResourceRoots`、extension host 权限不能直接等价为浏览器页面权限。
- **编辑语义复杂**：只读预览、当前文件快照、外部变更和保存冲突不能混为一体。

### 建议决策

1. 先批准 Phase 0 + Phase 1，不把“完整 VSCode-office 平替”作为首个里程碑。
2. 把“类型覆盖率”与“编辑能力”分开验收：先扩展只读 renderer，再决定哪些类型需要编辑。
3. 复用 DeepSeek-harness 的路径安全、session cwd、`ReadBlock`、Markdown renderer 和 Host 连接层；复用 VSCode-office 的 route 设计、解析器选型和类型矩阵。
4. 保留外部打开作为永远存在的 fallback，避免任何单个 viewer 失败阻断用户工作流。
5. 在正式编码前补充一份目标运行模式说明：本地桌面、浏览器远程、headless 是否都要支持，以及 workspace 是否可能是远程/虚拟文件系统。

## 10. 最终判断

需求在技术上可实现，且现有两个仓库已经提供了大部分可复用的设计素材：DeepSeek-harness 提供插件/事件/Host/安全边界，VSCode-office 提供按类型路由的 viewer 组织方式和成熟的文件类型清单。真正需要新增的是页面内 PreviewPane、受控 preview read capability、renderer registry 以及与现有 `openFile` 链路的整合。

最稳妥的路线是：**先实现只读、受控、可回退的右侧预览，再逐步增加 Office 类型，最后单独评估编辑和导出。**

## 当前实现状态

已完成：

- `filePreview/describe`、`readText`、`readBytes` Typert Remote，以及 Host 侧 session cwd、workspace containment、路径穿越、symlink、大小、版本和取消检查。
- Client `PreviewController` 和 `conversation.details.surface` chain slot。
- 文件引用、read/diff/search/产物路径沿用统一 `openFile` 入口；组合预览 capability 时，点击会在当前页面右侧 details 栏打开，不额外打开新页面。
- 文本/代码、Markdown、图片、SVG、PDF、CSV/TSV 的只读渲染；刷新、关闭、外部默认应用打开和错误/unsupported 状态。

尚未达到完整 VSCode-office parity：

- XLSX/XLSM/XLS、DOCX/DOTX、PPTX/PPTM 已有路由、受控二进制读取和明确 fallback，但 ExcelJS、DOCX viewer、PPTX viewer 尚未作为 lazy parser 接入。
- 编辑、保存、导出、外部变更同步不在本次只读交付范围。

验证边界：聚焦 Remote/Controller/Surface 测试、完整 `test:gui`、Client/Host TypeScript 检查、`git diff --check` 和 `pnpm run build` 均已通过。
