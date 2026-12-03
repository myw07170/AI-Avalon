# ![阿瓦隆 Avalon：六张盖住的身份牌围绕圆桌](./assets/readme/hero.svg)

**简体中文** · [English](./README.en.md) · [快速开始](#快速开始)

**一个人，一桌会说话的 AI。** Avalon 是一款支持 5–10 个座位的单人隐藏身份游戏。你可以入座，和 AI 讨论、组队并投票，也可以旁观一桌全 AI 对局，按座位翻开身份牌。

[![全 AI 观战实录，画面包含圆桌座位、任务进度与发言时间轴](./assets/readme/game-zh.webp)](./assets/readme/game-zh.webp)

*本地 mock 对局 · 点击查看原图*

## 快速开始

使用 Node.js 24 和仓库锁定的 pnpm 11.2.2。在仓库根目录运行：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

打开 [localhost:3000](http://localhost:3000)，保持默认的 `mock` 模式。选一个座位后点击 **入座**，翻开自己的身份牌即可开始。也可以点 **起身观战**，再点 **开始观战**，看 AI 自己完成发言、组队与任务。

Mock 模式由本地模拟玩家运行，无需账号、数据库或模型密钥。游戏支持中英文，采用固定的午夜蓝配色，进行中的对局可自动存档、刷新恢复或保存退出。终局可复盘逐轮投票、角色身份和任务票。 [存档与恢复说明](./docs/game-recovery.md)

## 圆桌上的规则与情报

- **同样的动作可以重放。** 对局是由种子和动作序列驱动的状态机。引擎根据当前身份和阶段列出合法动作，例如好人执行任务时只能投成功票。 [状态机设计](./docs/state-machine.md)
- **AI 按自己的身份推理。** AI 的提示词始终从当前座位的 `PlayerView` 构建。组队票在全员投完后公开，任务过程中只公布失败票总数。观战者可单独翻牌，AI 仍按各自的身份行动。 [架构边界](./docs/architecture.md) · [信息隔离测试](./src/lib/game/view.leak.test.ts)

第一次玩阿瓦隆，可以先用游戏内的入门教程熟悉流程。 [规则规格](./docs/rules.md)

## 接入真实模型与部署

**使用自己的模型。** 在游戏里打开「自带 LLM」，填写 OpenAI 兼容服务与模型。全 AI remote 观战会连续发起多次模型调用，费用取决于所选服务。 [自带 LLM 配置指南](./docs/deploy-vercel-supabase.md#bring-your-own-llm)

**配置服务端模型。** 复制 [`.env.local.example`](./.env.local.example) 为 `.env.local`，按模板设定 `LLM_PROVIDER`、`LLM_API_KEY` 和需要的 endpoint 或模型。把 `LLM_API_KEY` 保存在服务端环境变量中。公开 remote 部署可开启 Supabase 登录、账号额度和历史复盘。 [部署指南](./docs/deploy-vercel-supabase.md)

<details>
<summary>Docker 与开发命令</summary>

默认镜像使用 mock 模式：

```bash
docker build -t avalon .
docker run --rm -p 3000:3000 avalon
```

要默认选择 remote，在构建时传入公开开关，在容器启动时注入服务端配置：

```bash
docker build \
  --build-arg NEXT_PUBLIC_AI_MODE=remote \
  -t avalon:remote .
docker run --rm -p 3000:3000 \
  --env-file .env.local avalon:remote
```

本地检查命令为 `pnpm lint`、`pnpm typecheck` 和 `pnpm test`，覆盖率使用 `pnpm test:cov`。`pnpm build` 与 Docker 构建需要从 Google Fonts 获取 Geist。真实模型整局测试的启用方式见 [贡献指南](./CONTRIBUTING.md)。

</details>

## 许可证与引用

Avalon 由 Yiwen (Lucy) 原创开发，采用 [Apache License 2.0](./LICENSE)。复制、分发或修改时请保留版权、许可证与 [NOTICE 署名](./NOTICE)，并按许可证要求标注变更。引用请使用 [CITATION.cff](./CITATION.cff)。

[贡献指南](./CONTRIBUTING.md) · [安全政策](./SECURITY.md) · [变更日志](./CHANGELOG.md)
