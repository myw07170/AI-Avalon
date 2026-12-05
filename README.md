# 阿瓦隆 Avalon

![六张背面朝上的身份牌围绕圆桌，其中一个座位以金色标出](./assets/readme/hero.svg)

**简体中文** · [English](./README.en.md) · [在线体验](https://www.aiavalon.org/)

**一个人也能玩阿瓦隆。** 加入一桌 5–10 个座位的游戏，跟 AI 一起玩，也可以旁观一场全 AI 对局。没有社交尴尬，没有发言质量压力，只有“逗AI”的乐趣。


## 快速开始

### 在线体验（项目已部署）

打开游戏大厅，保留默认座位，点击 **入座**。第一次玩可以先看大厅里的入门教程。 [在线体验](https://www.aiavalon.org/)

### 本地运行

使用 Node.js 24 和仓库指定的 pnpm 11.2.2。在仓库根目录运行以下命令。

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

打开本地大厅，保持默认的 `mock` 模式，点击 **入座** 即可查看自己的身份牌。这个模式由本地程序模拟其他玩家，无需账号、数据库或模型密钥。 [打开 localhost:3000](http://localhost:3000)

## 玩法指南

- **入座玩一局**　保留默认座位或换到另一把椅子，点击 **入座**。翻开身份牌，读完自己的角色和已知情报后，点击 **记住了，开始**。
- **旁观 AI 对局**　在大厅点击 **起身观战**，再点 **开始观战**。发牌后，在观战页再次点击 **开始观战**，AI 就会开始行动。你可以按座位翻看身份牌，各个 AI 仍按自己的视角行动。

**一轮怎么玩？** 队长先提名任务队员并说明理由，其他人依次发言，再由全桌投票。过半数赞成，入选队员就秘密提交任务票，好人只能投成功。观察谁支持了这支队伍，再用任务结果检验你的判断。好人完成三次任务后，还要保护梅林躲过刺客才能获胜。 [完整规则](./docs/rules.md)

**存档与复盘**　游戏会自动存档。需要离开时点 **保存并退出**，回来后在大厅点 **继续对局**。默认本地模式的存档保存在当前浏览器里。终局后可在复盘页选择轮次，对照每个人的发言、组队投票和任务出牌，再回看各自的真实身份。 [存档与恢复说明](./docs/game-recovery.md)

## 接入真实模型与部署

- **使用自己的模型**　在大厅侧栏打开 **自带 LLM**，选择服务商，填写 API Key 和模型 ID。点击 **保存并启用**，将模型调用切换为 **remote · 调用模型**，再开新局。全 AI 观战会连续调用模型，费用按服务商计。 [自带 LLM 配置指南](./docs/deploy-vercel-supabase.md#bring-your-own-llm)
- **配置服务端模型**　将 `.env.local.example` 复制为 `.env.local`，设置 `NEXT_PUBLIC_AI_MODE=remote`、`LLM_PROVIDER` 和服务端密钥 `LLM_API_KEY`，按需填写 `LLM_MODEL` 和 `LLM_BASE_URL`，然后重启开发服务。公开部署可配置登录、对局额度与历史复盘。 [环境变量模板](./.env.local.example) · [部署指南](./docs/deploy-vercel-supabase.md)

<details>
<summary>使用 Docker 运行</summary>

默认镜像以 `mock` 模式启动，访问地址同上。

```bash
docker build -t avalon .
docker run --rm -p 3000:3000 avalon
```

若要默认使用真实模型，先按上文准备 `.env.local`。构建时传入公开模式开关，运行时注入服务端配置。

```bash
docker build \
  --build-arg NEXT_PUBLIC_AI_MODE=remote \
  -t avalon:remote .
docker run --rm -p 3000:3000 \
  --env-file .env.local avalon:remote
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

Avalon 由 Yiwen (Lucy) 原创开发，采用 Apache License 2.0。复制、分发或修改时请保留版权、许可证与 NOTICE 署名，并按许可证要求标注变更。引用本项目时请使用仓库中的引用信息。 [许可证](./LICENSE) · [NOTICE](./NOTICE) · [引用信息](./CITATION.cff)

[安全政策](./SECURITY.md) · [变更日志](./CHANGELOG.md)
