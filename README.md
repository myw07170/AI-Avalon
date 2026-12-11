# AI阿瓦隆（AI Avalon）

![六张背面朝上的身份牌围绕圆桌，其中一个座位以金色标出](./assets/readme/hero.svg)

**简体中文** · [English](./README.en.md) · [在线体验](https://www.aiavalon.org/)

**一个人也能玩阿瓦隆。** 在 5–9 人桌与 AI 一起发言、组队和投票，也可以旁观全 AI 对局。开局前为各个 AI 座位选择人设，游戏中听发言，终局后逐轮复盘。

## 快速开始

### 在线体验

按大厅提示登录后，选好座位并点击 **入座**。第一次玩可以先打开页眉里的入门教程。 [进入游戏大厅](https://www.aiavalon.org/)

### 本地运行

准备 Node.js 24 和 Corepack。项目固定使用 pnpm 11.2.2。

```bash
git clone https://github.com/myw07170/ai-avalon.git
cd ai-avalon
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

打开本地大厅并点击 **入座**。默认的 `mock` 模式由程序模拟 AI 玩家，无需账号、数据库或模型密钥。 [打开 localhost:3000](http://localhost:3000)

## 玩法指南

- **入座玩一局**　保留默认座位或换到另一把椅子，点击 **入座**。翻开身份牌，读完自己的角色和已知情报后，点击 **记住了，开始**。
- **旁观全 AI 对局**　在大厅点击 **起身观战**，再点 **开始观战**。发牌后，在观战页再次点击 **开始观战**。你可以按座位翻看身份牌，查看已揭示座位的 AI 心证。
- **选择人设和语音**　在大厅的 **AI 人设** 中逐座指定 AI 的名字、说话风格和推理习惯。未指定的座位会随机分配。对局中可通过 **AI 语音** 开关控制公开发言的朗读。 [语音配置](./docs/deploy-vercel-supabase.md#ai-voice)

**一轮怎么玩？** 队长先提名任务队员并说明理由，其他人依次发言，再由全桌投票。过半数赞成，入选队员就秘密提交任务票，好人只能投成功。观察谁支持了这支队伍，再用任务结果检验你的判断。好人完成三次任务后，还要保护梅林躲过刺客才能获胜。 [完整规则](./docs/rules.md)

**存档与复盘**　游戏会自动存档。离开时点 **保存并退出**，返回大厅后点 **继续对局**。默认本地模式将存档保存在当前浏览器。启用登录的部署按账号同步存档，换设备时可恢复已同步的进度。终局后可逐轮对照公开发言、组队投票、任务出牌和真实身份，登录后也可从 **历史复盘** 回看已完成的对局。 [存档与恢复说明](./docs/game-recovery.md)

## 接入真实模型与部署

- **使用自己的模型**　在大厅侧栏打开 **自带 LLM**，选择服务商，填写 API Key 和模型 ID。点击 **保存并启用**，将模型调用切换为 **remote · 调用模型**，再开新局。全 AI 观战会连续调用模型，费用按服务商计。 [自带 LLM 配置指南](./docs/deploy-vercel-supabase.md#bring-your-own-llm)
- **配置服务端模型**　将 `.env.local.example` 复制为 `.env.local`，设置 `NEXT_PUBLIC_AI_MODE=remote`、`LLM_PROVIDER` 和服务端密钥 `LLM_API_KEY`，按需填写 `LLM_MODEL` 和 `LLM_BASE_URL`，然后重启开发服务。公开部署可配置登录、对局额度与历史复盘。 [环境变量模板](./.env.local.example) · [部署指南](./docs/deploy-vercel-supabase.md)

<details>
<summary>使用 Docker 运行</summary>

默认镜像以 `mock` 模式启动，访问地址同上。

```bash
docker build -t ai-avalon .
docker run --rm -p 3000:3000 ai-avalon
```

若要默认使用真实模型，先按上文准备 `.env.local`。构建时传入公开模式开关，运行时注入服务端配置。

```bash
docker build \
  --build-arg NEXT_PUBLIC_AI_MODE=remote \
  -t ai-avalon:remote .
docker run --rm -p 3000:3000 \
  --env-file .env.local ai-avalon:remote
```

</details>

## 参与贡献

改动游戏规则时，先对照规则与状态机，确保同一种子和动作序列仍能重放对局。改动 AI 时，只用当前座位的 `PlayerView` 构建提示词，并检查隐藏身份和未结算的票是否仍受保护。 [状态机设计](./docs/state-machine.md) · [架构说明](./docs/architecture.md) · [信息隔离测试](./src/lib/game/view.leak.test.ts)

提交 Pull Request 前，在仓库根目录运行以下检查。

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

生产构建（包括 Docker 构建）会从 Google Fonts 下载 Geist 字体。提交要求和真实模型测试的启用方式见[贡献指南](./CONTRIBUTING.md)。

## 许可证与引用

AI阿瓦隆由 Yiwen (Lucy) 原创开发，采用 Apache License 2.0。复制、分发或修改时请保留版权、许可证与 NOTICE 署名，并按许可证要求标注变更。引用本项目时请使用仓库中的引用信息。 [许可证](./LICENSE) · [NOTICE](./NOTICE) · [引用信息](./CITATION.cff)

[安全政策](./SECURITY.md) · [变更日志](./CHANGELOG.md)
