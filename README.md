# Vibe Learning

## 关于这个 Fork

这里记录我在使用 Vibe Learning 时做过的一些修改，主要是为了在 Windows 上用自己的 Codex 账号学习。感谢 [Tasihi89 的原项目](https://github.com/Tasihi89/vibe-learning) 和 [chimestone 的 Windows 适配](https://github.com/chimestone/vibe-learning)。这个 Fork 从后者继续修改，欢迎有类似需求的人参考。

- 在 Windows 上默认调用 Codex CLI，保留了 Claude Code 后端。
- 可以设置默认模型、推理强度、联网搜索和超时，也可以只为某一次提问切换模型和推理强度。
- 可以选择文件、拖放或粘贴截图。附件默认仅本次使用，也可以加到当前项目的资料库，以后提问时继续参考。

### 接入其他模型

从首页「模型设置」或学习页「模型」进入「管理模型提供商」。选择服务商并测试连接，成功后在上方选模型并保存。连接只读取模型目录或账号余量，不能保证每个模型都支持聊天、图片或当前额度。界面输入的密钥仅保留到服务重启，断开后恢复启动时的配置。断开的默认 API 模型需要重新连接或手动切换。

- OpenRouter 可免密钥预览免费目录。连接后可选免费自动路由或指定带 :free 标记的模型，不自动切换到付费模型。也可设置 VIBE_OPENROUTER_API_KEY。
- Groq 和 Gemini 有受限的免费层，实际费用取决于账号和模型。免费额度、模型与数据使用条款以服务商为准。
- 还可连接 DeepSeek、通义千问、OpenAI API、本机 Ollama 和兼容接口。兼容接口需支持模型目录与聊天接口。回答详情显示选择的模型和 API 实际返回的模型名（若提供）。


Windows 默认模式（其他平台设置 `VIBE_LEARNING_BACKEND=codex`）可直接调用 Chat Completions，无需登录 Codex。Claude Code 模式仍独立。

在 Windows 用户环境变量中设置 `VIBE_DEEPSEEK_MODELS`（服务商提供的模型 ID，多个用英文逗号分隔）和 `VIBE_DEEPSEEK_API_KEY`。通义千问中国区、OpenAI、Gemini、Groq 分别把 DEEPSEEK 换成 QWEN、OPENAI、GEMINI、GROQ。本机 Ollama 只需 `VIBE_OLLAMA_MODELS`，默认端口 11434。其他兼容接口设置 `VIBE_CUSTOM_BASE_URL`（如 `https://example.com/v1`，自动追加 `/chat/completions`）、`VIBE_CUSTOM_MODELS` 和 `VIBE_CUSTOM_API_KEY`。仅回环地址允许 HTTP 或免密。不要把密钥写入项目。

修改变量后在新终端运行 `npm stop`，再双击快捷方式。首页右上角选择并保存默认模型，也可单次切换。开题和首答使用本次选择，阶段总结使用默认模型。问题、历史、记忆及选中的资料会发往对应服务商，可能计费。图片需视觉模型；API 使用服务商默认推理，不启用 Codex 搜索。

### 我在 Windows 上的用法

我使用的是 Node.js 24 和已登录的 Codex CLI。先用 `codex login status` 确认登录状态，再在 PowerShell 中运行下面的命令。也可以下载本仓库的源码 ZIP，解压后从 `npm ci` 开始。

```powershell
git clone https://github.com/HsMourait/vibe-learning.git
cd vibe-learning
npm ci
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -DesktopShortcut
```

双击 Vibe Learning 快捷方式打开，用 `npm stop` 停止服务。默认数据目录是项目下的 `data/`，也可以在安装前设置 `VIBE_LEARNING_HOME`。如果找不到 Codex，可设置 `VIBE_LEARNING_CODEX` 指向 codex.exe。切换回 Claude Code 可在安装前设置 `VIBE_LEARNING_BACKEND=claude`。

首页右上角可保存模型设置。选择「Codex 默认」时由命令行工具选模型。新建学习项目会分别调用 Codex 开题和回答，使用自己的账号额度。此处调用会忽略个人 config.toml，正文生成完后整体显示。

**关于附件**　文件在本机解析，提问时会把图片和相关文本发送给 Codex。临时附件在回答成功后从服务端释放，临时 PDF 仅在当前页面内存中保留供回看，刷新后需重新上传，未发送或失败的暂存记录约 30 分钟后过期。资料库保留原文件和提取的文字，移除文件不会清除已有问答中引用的内容。

支持 PDF、DOCX、XLSX、PPTX、文本、代码、PNG、JPEG 和 WebP。长文档按关键词选段。每个文件最多 12 MB，每批最多 8 个。

### PDF 阅读与提问

点击附件或项目资料库中的「阅读」，即可在本机翻页、输入页码、缩放。桌面端可以对照原文和回答，窄屏时点右上角的 × 返回问答。资料库 PDF 在同一浏览器中记住上次阅读的页码。

- 点击「讲解本页」直接提问。若已有草稿，问题会追加到草稿。文字层可选择的页面也可点「选文提问」，编辑后发送。
- 可直接问「讲解《教材.pdf》第 3 到 5 页」或「总结第二章」。使用 PDF 的实际页序，可能和书内印刷的页码不同。展开回答下方的用量详情，可以看到实际发送的页图、文字或 OCR 文字，点击可回到对应页面。
- 导入 PDF 时在本机提取文字，文字稀少或重复的页面用本地简体中文和英文 OCR 建索引。旧资料在首次需要检索时补建，较长的扫描件可能需要等待。OCR 可能误读公式，指定页码或要求看原图可核对扫描页。整份文档的文字过长或页图超过四张时，分批提取要点再汇总，会多次调用 Codex。

### 侧栏与连续学习

宽屏顶栏的「目录」和有备注时的「备注」可以分别收起或展开。同一浏览器会按项目记住选择。点正文里的备注划线可以重新打开备注，再点一次收起这张卡片。PDF 阅读器可以用右上角的 × 或 Esc 关闭。

连续学习时，导师会在本轮回答里引出下一步或练习。想继续时也可以点最新回答下方的「继续学习」，点击后才会发出一次新提问。可以随时要求暂停或只回答当前问题。

### 阶段总结

一段学习结束时，在最后一条回答下点「标为阶段总结」。编辑框会填入当前回答的文字和图解说明，可以直接保存或改成自己的笔记。每个节点保留一份总结，可以继续编辑。

点「AI 起草」可选择同一页的起点，默认从上一份总结之后开始。起草只发送选中范围的问答文字，最多 24000 个字符，会使用一次模型额度。保存和回看无需调用模型。

从顶栏「总结」回看，或在地图中找 ◆ 标记。点「回到节点」可查看当时的完整回答和图。总结保存在本机项目里，移除原备注后仍保留文字，删除整个项目会一起移走。

### 资料、进度与用量

- 项目资料库默认按问题中的页码、关键词和阅读位置选取资料。可以切换到「仅手动」，在提问中写出完整文件名，或选择「停用」保留原件供本地阅读。自动选取可能漏掉同义词。直接附上的文件限本轮使用，除非选择加入资料库。
- 每次问答使用独立的 Codex 会话。默认带上本页最近三条完整问答的摘要、项目学习记忆，以及适用的课程和备注上下文。部分简短答案或使用问题采用精简格式。学习进度由导师根据新问答更新，可在「资料库 → 学习记忆」查看、修改或清空。移除资料不会删除已有回答或记忆。
- 回答下方显示 Codex 返回的输入和输出 Token 总数。缓存命中已包含在输入中。分批阅读按本轮所有调用合计，后台开题另计。未返回用量的问答不推算消耗。这里的数字不能直接换算为订阅剩余额度。

---

**下面保留上游 README 原文。** 其中的下载包、安装和更新命令指向上游版本，不包含本 Fork 的修改。

想学什么，写一句话。AI 回答你的时候，会一边讲一边把背后的道理画成一张图：有哪几样东西、它们怎么连、背后是哪条规律。看懂了图，你就能自己往下推。

本地适配版可在 Windows 和 Mac 上运行，使用你自己的 Claude Code。

## Windows 本地版

[下载 Windows 源码包（ZIP）](https://github.com/chimestone/vibe-learning/raw/refs/heads/main/dist/vibe-learning-Windows.zip) · [SHA-256 校验值](dist/SHA256SUMS.txt)

解压后按照下面的步骤安装，需要本机已安装 Node.js 和 Claude Code。

需要已安装 Node.js 18+、Claude Code，并在终端完成 `claude auth login`。不需要 WSL 或管理员权限。

在 PowerShell 中进入本项目目录，运行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

双击项目目录里的 **Vibe Learning.lnk** 打开，服务在后台运行。需要桌面快捷方式时，安装命令加 `-DesktopShortcut`；仅生成入口、不打开页面时加 `-NoOpen`。默认学习记录放在本项目的 `data/`，不会上传到代码仓库。已有学习记录时，先将环境变量 `VIBE_LEARNING_HOME` 指向原数据目录再安装。

停止本地版：

```powershell
$env:VIBE_LEARNING_HOME = Join-Path $PWD 'data'
node serve.mjs stop
```

端口默认为 `4178`，安装前可用 `VIBE_LEARNING_PORT` 修改；找不到 Claude 时，用 `VIBE_LEARNING_CLAUDE` 指定 `claude.exe` 完整路径。支持原生安装和标准 npm 安装。默认请求 Opus 档位，沿用 Claude Code 现有的模型映射和登录/计费配置。此适配未接入 Codex 后端，也不自动注册全局 skill。

验证：`npm test` 检查 Windows 启停和问答接口；`node check.mjs <学习项目目录>` 检查页面交互，自动寻找 Chrome/Edge，也可以通过 `CHROME` 指定。`e2e.mjs` 会调用真实 Claude，消耗额度。下文的原始安装步骤仅适用于 Mac。

如果沿用的模型映射在 high 思考强度下迟迟不返回，可在安装前设置 `$env:VIBE_LEARNING_EFFORT = 'low'` 再运行安装脚本；启动入口会记住此选项。默认仍为上游的 high，降低强度可能影响复杂问题的回答质量。

![首页：写一句想学的](docs/images/home.png)

![一步步翻的图：每页出一个变化，讲它的话就画在旁边](docs/images/step.png)

![翻到最后，整张图连起来](docs/images/answer.png)

## 能做什么

- **每个回答一张 AI 自己画的图**。图上写真名字（术语），每个跟一句大白话。讲的是有先后的事，图会一页一页翻：每页出一个变化，讲它的那句话就画在旁边，像老师在白板上边讲边画。
- **哪段没看懂，选中它接着问**。问答挂在旁边的备注里，备注还能展开成一整页，里面再选中再问。
- **记着你一路是怎么问下来的**。左边的目录、顶上的地图，重点的页可以标颜色。
- **复述**：想看看自己是不是真懂了，用自己的话讲一遍。AI 把你讲的画出来，和正确的对比，改掉想错的地方。改好的图可以收进首页的「思维模型」。
- **都在你自己的电脑上**：学习记录存在本机，提问用的是你自己的 Claude Code 登录和额度。

## 安装

需要一台 Mac，装好并登录了 [Claude Code](https://claude.com/claude-code)。

**方法一（推荐）**：打开 Claude Code，把这句话发给它：

```
帮我安装 Vibe Learning：https://github.com/Tasihi89/vibe-learning
```

一两分钟就装好。装好后浏览器会自己打开首页，桌面上多一个「Vibe Learning」图标，Claude 会告诉你怎么用。

**方法二**：打开「终端」，粘贴这一行，按回车：

```
curl -fsSL https://raw.githubusercontent.com/Tasihi89/vibe-learning/main/install.sh | bash
```

### 给 Claude 看：帮用户安装时照这个做

1. 在终端运行 `curl -fsSL https://raw.githubusercontent.com/Tasihi89/vibe-learning/main/install.sh | bash`。它会确认装了 Claude Code，把程序放到 `~/.claude/skills/vibe-learning/`（同时是一个 skill，以后用户打 `/vibe-learning` 就能用），没有 18 版以上的 Node 就下载一份只给它用的（放在 `~/.vibe-learning/_node/`），再在「应用程序」里做图标、桌面放快捷方式、打开首页。不需要管理员密码。
2. 中途出错，照报错的话处理。多半是网络：上 GitHub 或 nodejs.org 要开代理的，请用户打开代理再运行一次。
3. 跑完，把最后「装好了」那一段原样转告用户。

## 怎么用

- **打开**：点桌面上的「Vibe Learning」（「应用程序」里也有，可以拖到程序坞），或者在 Claude Code 里打 `/vibe-learning`。
- **学**：在首页写一句想学的东西，按回车。有先后的事，图会分几页，点「下一步」往下翻。
- **追问**：哪一段没看懂，用鼠标选中它，点「问 Claude」。
- **复述**：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍。

## 要知道的

- **花的是你 Claude Code 的额度**。每个回答都用 Opus 认真想，一个回答一般要一两分钟，比平时聊天花得多。
- **学习记录**存在 `~/.vibe-learning/`，只在你的电脑上。
- **AI 能碰什么**：能上网查资料；只读得到每个学习项目自己的文件夹；只能往项目的 `files/` 里存东西；不能运行命令。想让它讲你电脑上的代码、软件，在 Claude Code 里说「让 Vibe Learning 能读我电脑上的文件」（会先跟你说清楚风险）。
- 上游原版支持 Mac；本地分支的 Windows 用法见本文开头。页面和回答都是中文。

## 更新和卸载

- **更新**：在 Claude Code 里说「更新 Vibe Learning」，或者再运行一次上面那行安装命令。学习记录不动。
- **卸载**：在 Claude Code 里说「卸载 Vibe Learning」。

## 想用 Codex 或别的 AI

现在只支持 Claude Code。整个程序只有一处在调用 Claude：`serve.mjs` 里的 `startAgent()`。想换成 Codex 或别的命令行 AI，把这个仓库交给你的 AI，让它先读 `AGENTS.md` 的「换成别的 AI」，照着改这一个函数就行。

## 它是怎么运转的

```
浏览器里的页面  ⇄  serve.mjs（本机的小服务，127.0.0.1:4178）  ⇄  claude -p（你自己的 Claude Code）
                         │
                  ~/.vibe-learning/<项目>/：问答、资料
```

页面把问题和这一页的来龙去脉发给本机的小服务，小服务调用你电脑上的 Claude Code，回答边写边传回页面，页面边收边画。回答的格式和画图的规矩在 `answer-spec.md`，设计为什么是现在这样在 `docs/design.md`，改它之前先读 `AGENTS.md`。

## 协议

[MIT](LICENSE)。页面用到的开源库（marked、DOMPurify、KaTeX）和它们的协议见 [`vendor/`](vendor/README.md)。
