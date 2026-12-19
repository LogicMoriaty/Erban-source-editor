# 开发说明

## 项目结构

贰伴是一个无构建步骤的 Manifest V3 浏览器扩展。扩展源码位于 `Erban-source-editor/`。

- `manifest.json`：扩展名称、版本、权限、命令和 content script 配置。
- `background.js`：处理浏览器扩展命令并转发给当前微信公众号编辑页。
- `content-main.js`：由 Manifest V3 声明在页面主世界运行，访问微信公众号编辑器 API 或已识别的正文编辑区。
- `content-isolated.js`：运行在隔离世界，负责弹窗 UI、快捷键、导入、查找替换、实时预览和写回。
- `lib/editor-utils.js`：浏览器和 Node 测试共用的纯函数工具。
- `editor.css`：插件按钮、源码编辑器、语法高亮、查找栏和手机式预览样式。
- `popup.html` / `popup.js`：扩展 popup。

## 公式、文献和正文工具栏

- lib/highlighter.js 管理 12 个预设色、取色器和六位十六进制输入。仅将确认的笔色写到 chrome.storage.local 的 erban.highlighter，默认浅黄 #ffef99。打开面板时保存正文选区、文章标识和原始内容。无选区时只设笔色，确认时若已换稿或正文有变则停止写入。
- 荧光笔和清格式走独立的选区处理流程。lib/selection-format.js 使用源码偏移切分行内标签，保留原始文字片段和未选中的标签。荧光笔在文字或微信 leaf 外侧包裹 RGB 背景色，重新上色时替换所选部分的旧底色。移除高亮保留其他文字样式。清格式只移除行内文字样式，遇到需要拆开链接或复制 ID 的情形会停止。
- content-isolated.js 的 formatSelection 会比较编辑区与正文接口的文字，校验生成结果中的文字、媒体和链接，保存快照后按原文比对写回。回读确认丢失选区或媒体时，只有在没有其他编辑且再次核对正文一致后才尝试恢复一次。撤销同样要求当前文章和正文仍与上次结果一致。
- tests/selection-format.test.js 验证局部样式修改和色值校验。tests/format-browser.js 覆盖选色、取消、移除高亮与撤销，并模拟原生命令删除选区、微信写回丢失文字、并发编辑和未同步输入。tests/platform-browser.js 验证离线体验中自定义笔色在刷新后仍可使用。

- lib/toolbar.js 在平台格式栏下挂载工具行。监听主文档和同源正文 iframe 的选区，按下工具栏时保护原选区，恢复后在对应文档执行编辑命令。标题和摘要排除在外。
- 对数字和常用运算符，lib/insert.js 提供可逆的 Unicode 字符转换。单个文字节点优先走 insertText，若原选区和正文保持原样，再尝试一次受保护的正文写入。界面已经变化时，verifyScript 只读核对，若两次均读到原字符则提供复制按钮。跨样式文本按定位结果逐段替换。没有对应字符的文字仍使用富文本上下标。仅在用户点击复制按钮后访问剪贴板。
- lib/insert.js 对齐选区和原始正文的文字、顺序与元素边界。行内公式替换只接受单一文字片段。行间公式和文献在直接插入时可拆分普通段落，沿用两侧格式，拒绝复制 id。空段按段落顺序复核。仅局部切片，不从预览反序列化整篇文章。
- lib/component.js 保存每个组件的独立标识，双击时按标识或可验证的顺序定位，同时核对内容。公式从 SVG 的 aria-label 读取，文献从现有条目和链接还原。兼容旧版组件。若自定义属性被清除，仅在结构特征与内容可唯一匹配时恢复。
- lib/compose.js 把公式分隔符和文献列表解析为受限 HTML。公式文本每次最多 6 万字符、60 个公式，单式最多 4096 字符。文献最多 500 条、12 万字符。导入单个文本文件上限 512 KB。文献使用原生纵向滚动，公式使用独立 SVG 路径。体检跳过已识别的组件。
- content-isolated.js 中的 openPageTool 直接读取原始正文，使用独立窗口状态。提交时复核文章、保存写入前快照，桥接层比较原文后写回。通过源码窗口打开则沿用待应用和撤销流程。两种入口共用 lib/compose-panel.js、publishing-panel.js 与写后回读检查。SVG 路径或滚动样式减少时保留输入并提示核对。
- tests/compose.test.js 与 tests/direct.test.js 覆盖数学排版、列表与插入安全。浏览器回归会调用 tests/compose-browser.js 和 tests/direct-browser.js，覆盖源码与正文两种入口、双击回填、旧版组件、微信过滤模拟、选区丢失、同源 iframe、跨样式上下标和工具栏重挂。

### 更新本地公式渲染器

运行扩展和常规测试直接使用 vendor/tex-svg.js。该文件由 MathJax 3.2.2 的 TeX 输入、SVG 输出和轻量 DOM 适配器生成，启用 base、ams、boldsymbol、braket、cancel 和 physics，不加载在线脚本、外部字体或页面自动排版功能。分发时包含 vendor/LICENSE-MathJax.txt。仅在重新生成此文件时需要以下 PowerShell 命令。

    npm install --prefix USER-temp/math --ignore-scripts --no-save --no-audit --no-fund mathjax-full@3.2.2 esbuild@0.25.12
    $env:NODE_PATH = (Resolve-Path USER-temp/math/node_modules).Path
    node tools/vendor-math.js
    npm test

示例体验页由 node tools/create-demo.js 模板文件 输出目录 --compose 生成。页面只修改内存里的模拟文章，编辑区可直接测试选中文字、公式、参考文献和工具栏。

可运行 `node tests/platform-browser.js 体验页路径` 检查扩展资源路径的大小写，模拟 Windows、macOS 与 Linux 平台标识和快捷键，测试离线组件更新。该测试依赖 Playwright，实际运行在本机浏览器中。发布前仍建议在各系统的 Chrome 或 Edge 上登录微信，检查草稿重新打开后的组件和手机预览。

## 界面与图标

- `lib/ui.js` 提供共用导航、品牌标志和操作图标。源码窗口和 `publishing-panel.js` 的工具窗口交替显示，避免对话框叠加。`editor.css` 定义布局、源码高亮、间距和窄屏断点，`publishing.css` 定义表单、预览和列表。
- `lib/theme.js` 在编辑窗口、工具栏和扩展弹窗各自的根元素上设置 `data-eb-theme`。默认值为 `dark`，本机的 `chrome.storage.local` 在 `erban.theme` 键保存选择，`chrome.storage.onChanged` 负责跨窗口更新。未保存、无效值或读取失败都回退到黑夜。修改时不要覆盖微信页面的根样式。
- `theme.css` 共用两套颜色。`lib/landscape.js` 绘制内嵌 SVG，按视图隔离渐变 ID，不依赖网络资源。右侧文章保持浅色画布和原稿配色，柔光仅对画布容器施加 CSS 亮度滤镜。模板、体检和版本工具在 740px 及以下宽度通过按钮切换表单和预览。
- 切换工具期间保留当前模板输入，源码变化或关闭编辑器时调用 `reset()` 清空。工具页的关闭按钮返回源码。展开「更多」时，按 Esc 优先关闭菜单并返回触发按钮。
- 修改图标时编辑 `Erban-source-editor/icons/erban.svg`。在可加载 `sharp` 的 Node 环境运行 `node tools/generate-icons.js` 会生成 16、24、32、48、64、128、256 像素 PNG。扩展已包含这些文件，安装、运行和单元测试均不依赖 `sharp`。
- `action.default_icon` 指定浏览器工具栏的图标。弹窗和页面内的贰伴标志共用 64 像素版。清单中仅将这张 PNG 开放给微信公众平台页面。
- 工具栏使用透明底和单色标志，日夜模式只改变插件独立窗口与浮动工具栏的底色。`lib/layout.js` 将收起状态、源码和工具各自的右栏宽度、所选尺寸及整屏选项保存在 `chrome.storage.local` 的 `erban.layout` 键中。宽度在每次容器改变时重新限制，避免挤掉输入区。只有主动调宽才更新保存的宽度。

## 关键行为

### 转载规范体检

- `lib/publishing.js` 的 `bodyEnd()` 沿用模板识别逻辑，只有完整的文末 Top10 才截断检查范围。标签未配对时停止转载检查。源码偏移来自 `mappedPreview()`，供定位使用。
- `lib/reprint.js` 遍历预览中的正文块和可见文本片段，用 `getComputedStyle()` 读取继承后的字号、行距、缩进、外边距和颜色。对于含有单段的外层容器，一并检查上下外边距。用 `Range.getClientRects()` 归并同一行的片段，预览缩放前按所选 CSS 宽度测量。支持常见空段、连续换行和零宽字符占位。
- 明确的标题和图注标签按语义处理，整段加粗和图片下方说明按特征推测。手动分类仅保留在当前源码的内存映射中。独立图片以实际几何位置为准，部分图文组合、列表、横滑组件等需人工核对。灰色按白底合成后的 RGB 分量 70 至 205 且最大差值不超过 12 判断，这是可调整的近似范围。
- `lib/reprint.js` 为可处理的问题记录规则和目标元素偏移。`lib/repair.js` 用原文树复核这些位置，过滤疑似、跳过、复杂容器和文末模板。段落外边距只允许修改本段及仅含该段的容器。空行只处理相邻节点间的普通占位，空行自身的额外边距可单独选中。
- 同一标签上的属性修改合并后按偏移写入，不从预览反序列化正文。只要原始源码变动或修复范围冲突，就停止写入。修复后将手动分类映射到新位置，沿用源码编辑器的单步撤销、待应用状态和冲突检测。
- `publishing-panel.js` 维护按行和规则选择的修复集合。原稿用于检测，修复预览使用独立容器。字号或缩进变化后按手机宽度复测换行，指定修复只调整勾选的规则。切换方案会丢弃旧预览，正式修复使用与预览一致的源码。
- `tests/reprint.test.js` 和 `tests/repair.test.js` 覆盖灰度、对齐、空行、受保护区域、合并样式与偏移映射。`tests/browser-smoke.js` 还验证宽度变化、局部样式、分类、选择范围、预览、撤销、复查和写回时机。

### 月度模板与本机存储

- `lib/template-library.js` 观察编辑页面和可读同源 iframe 的模板卡片变化，检查名称、预览节点、HTML 数据属性和模板元素。排除可编辑的正文和插件自身。按月度 Top10 优先排序。只读已加载的页面内容，不调用未公开接口，不读取登录凭证，页面缓存最多 60 个名称。普通模板必须有可识别的名称和正文容器。
- `lib/publishing.js` 在模板副本中识别署名所在段落和 Top10 推荐区的共同父节点。转载保留声明区域，原创只拼接原署名段和推荐区，替换的文本经过 HTML 转义。只有在模板导入时才容忍末尾多余的外层 section 闭合标签。现有文章若缺少匹配标签或在推荐区之后还有无法识别的内容，停止自动替换。
- 正文中的隐藏样式标记由原稿保留，模板的隐藏标记、正文占位和尾部空行不随 Top10 插入。右侧预览专用的 `data-eb-source` 和 `data-eb-end` 取自源码偏移，不写回文章。
- 本地模板用 `chrome.storage.local` 保存，最多 24 份。历史版本按草稿编号、图文序号划分，每份列表最多 10 个快照。无编号时为页面内存，遇到配额限制时应导出 HTML 备份。
- 排版体检提示小于 12px 或大于 32px 的显式字号以及超过 48px 的纵向长写边距。这些是可核对的编辑建议，并非平台规则。

### 文末空行与模板间距

- `trimArticleEnd()` 按源码偏移分析最后一个可见分支。它会跳过注释、隐藏段落和 `mp-style-type`，只删除尾部空块、空白占位及换行。遇到无法配对的标签或整篇为空时不写入。
- `cleanArticleEnd()` 是工具栏和源码窗口的共同入口。如果末尾分支带有 `data-mpa-powered-by` 或 `powered-by`，且以单独的图片段落结束，还会清零最外层正的底部外边距和末图段落行高。单子项 flex 容器可穿透，多子项轨道、组件和装饰元素受保护。
- `tightenArticleEnd()` 是手动收紧选项，还会检查末尾分支容器的底部内边距。以上操作都只修改命中的源码范围。
- 处理真实模板时，要分开测量隐藏段落、最外层容器和图片所在行。在 390px 宽、段落默认外边距清零、图片按原宽高比渲染的本地标准模式测试里，示例末图下方 32px 由 24px 外边距和 8px 行内基线间隙组成。删除隐藏样式段不改变测量值。其他模板和微信客户端可能不同。

### 读写与撤销

1. 优先使用微信编辑器 API，只有缺少该 API 时才使用正文 DOM。API 超时或报错不会触发额外的 DOM 写入。空字符串是合法内容，未知响应和未找到正文会报错。
2. 写入前比对正文与读取时的快照。源码编辑期间出现外部变动时停止应用，保留编辑区供导出。工具栏的一步撤销只保存在当前页面内存中，撤销前核对地址和完整正文。
3. 写入后等待 300ms 并复查。清理后若只多出可清理的空行，且再次清理的结果与预期相同，最多追加一次防回弹写入。防回弹用一个包含零宽字符的零高度段落作为占位，放在末尾隐藏标记之前。仅在微信保存后补段的情况需要手动选择此功能。
4. 源码中的工具操作可撤销一次，继续手动输入后撤销记录失效。图片检查只判断地址字段，不发起额外的网络探测。应用和导出使用正文源码，预览用的图片补全和标签过滤不写回原文。

### 源码格式化

`formatSourceHTML()` 只做 HTML 源码换行和缩进，不使用 DOM 重新序列化，不改写文章标签、属性、`style`、`data-*` 或图片属性。

实时预览会在渲染前移除源码格式化产生的标签间换行空白，保证格式化前后得到同等预览结构。这个约束由 `tests/fixtures/example2.html` 的回归测试覆盖。

### 实时预览

预览以微信公众号手机阅读态为目标：

- `lib/layout.js` 的 `devices` 提供六组逻辑宽高。默认用 390px 宽的画布连续阅读。整屏模式下滚动容器采用所选宽高，通过外层变换适配可用空间。模拟范围为正文画布，微信客户端的界面占用、系统字体和设备像素比仍可能影响结果。
- 两类预览共用 `lib/ui.js` 的 `preview()`。切换尺寸和拖动分隔线仅更新容器，避免重新生成预览内容或改写正文。单元测试见 `tests/layout.test.js`，实际拖动、按键、尺寸、复位及刷新记忆见 `tests/browser-smoke.js`。
- 保留微信正文中的 inline style、`display:flex`、横向滚动容器、`width:200%` / `width:300%` 等布局信息。
- 移除脚本类危险标签、事件处理属性和 `javascript:` URL。
- 对缺少 `src` 的图片从 `data-src` 补齐，便于预览真实图片。

### 查找替换

源码编辑区内：

- `Ctrl+F` / `Cmd+F` 打开查找。
- `Ctrl+H` / `Cmd+Option+F` 打开替换，同时保留浏览器能够传递的 `Cmd+H`。
- 上一个/下一个会选中命中结果，并根据文本 offset 计算滚动位置，让命中项进入可视区域。

## 测试

运行全部测试：

```bash
npm test
```

测试覆盖：

- 快捷键识别。
- 文件导入类型判断。
- 源码格式化不改写布局标记。
- 格式化前后的实时预览输出一致。
- HTML 语法高亮转义和 token 输出。
- 查找匹配和查找滚动位置计算。
- 真实微信公众号文章夹具的图片、链接和横滑布局保留。
- 嵌套空段、隐藏元数据、图片模板底部间距、防回弹占位、图片地址定位及重复执行。
- 空正文、无效返回、写入冲突、接口超时和 DOM 回退。

有 Playwright 和 Edge 的开发环境可额外运行以下测试。设置环境变量 `ERBAN_BROWSER=chrome` 可改用支持扩展测试协议的 Chrome。测试通过临时浏览器配置加载解压版扩展，拦截浏览器网络请求并模拟编辑器 API，不依赖真实公众号或草稿。扩展运行和常规单元测试都无需安装 Playwright。

```bash
node tests/browser-smoke.js
```

脚本将扩展复制到临时目录，只让这份测试副本匹配拦截的 localhost 页面，随后清理副本。它覆盖默认黑夜、弹窗与编辑页面的主题同步、刷新记忆、柔光与正文隔离、工具栏图标加载、菜单收起、窄窗口布局、跨页保留输入、模拟模板入口、延迟加载后关闭的卡片、普通模板、两种署名、二维码、已有模板替换、快照恢复、体检定位及双向预览。

可通过环境变量 `ERBAN_ARTICLE` 指定一份符合上述两处间距特征的本地样本。另有两个可选变量 `ERBAN_REPRINT` 与 `ERBAN_ORIGINAL`，分别指向月度转载版和预期原创版，开启原始样例对比。常规单元测试使用精简片段即可运行。

使用 `node tools/create-demo.js 模板文件 输出目录` 可生成单文件离线体验页及可导入模板。体验页内嵌用户指定的样例，使用模拟的文章读写和内存存储，仅在浏览器允许时用本地存储记住主题和布局。正式扩展安装包只收录运行文件，样例和稿件需单独存放。

追加 `--audit` 参数可生成直接进入转载检查的体验页。示例稿含刻意设置的格式偏差，切换 320px 和 430px 可比较图注提示。勾选单条提示或整段，再比较原稿和修复后效果。

脚本语法检查：

```bash
node --check Erban-source-editor/content-isolated.js
node --check Erban-source-editor/background.js
node --check Erban-source-editor/content-main.js
node --check Erban-source-editor/lib/editor-utils.js
node --check Erban-source-editor/lib/repair.js
node --check Erban-source-editor/lib/reprint.js
node --check Erban-source-editor/publishing-panel.js
```

## 发布前检查

1. 同步更新 `Erban-source-editor/manifest.json` 和 `package.json` 的 `version` 和 `description`。
2. 同步更新 `popup.html` footer 中展示的版本号。
3. 运行 `npm test`。
4. 运行上面的 `node --check` 命令。
5. 在浏览器扩展页重新加载 `Erban-source-editor/`，到微信公众号文章编辑页做一次人工冒烟测试。
