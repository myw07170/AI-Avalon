# AI Avalon

![Six face-down role cards around the Round Table, with one seat marked in gold](./assets/readme/hero.svg)

[简体中文](./README.md) · **English** · [Play online](https://www.aiavalon.org/)

**Play Avalon solo.** Take a seat at a table of 5–9 to debate, build teams, and vote with AI players, or watch an all-AI game. Choose personas for the AI seats, listen to their speeches, and review the game round by round.

## Quick start

### Play online

Sign in as prompted, choose a seat, and select **Take the seat**. If this is your first game, open the beginner guide from the header. [Open the game lobby](https://www.aiavalon.org/)

### Run locally

Have Node.js 24 and Corepack installed. The project pins pnpm 11.2.2.

```bash
git clone https://github.com/myw07170/ai-avalon.git
cd ai-avalon
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open the local lobby and select **Take the seat**. The default `mock` mode simulates AI players and requires no account, database, or model API key. [Open localhost:3000](http://localhost:3000)

## How to play

- **Join the table.** Keep the selected seat or pick another, then choose **Take the seat**. Flip your role card, read what your character knows, and select **Got it, begin**.
- **Watch an all-AI game.** Choose **Stand up and watch**, then **Start watching** in the lobby. After the cards are dealt, select **Start watching** again. You can reveal individual roles and see the revealed players' recorded reasoning.
- **Choose personas and voice.** Use **AI personas** in the lobby to set each AI's name, speaking style, and reasoning habits. Unassigned seats get a random persona. Toggle **AI voice** during the game to hear public speeches. [Voice configuration](./docs/deploy-vercel-supabase.md#ai-voice)

**A round at the table.** The leader names a mission team and explains the choice. The other players speak in turn, then everyone votes. If a majority approves, the team members secretly submit mission cards. Loyal players can only play success. Compare the result with who backed the team. After three successful missions, the loyal side still needs to keep Merlin safe from the Assassin to win. [Full rules (Chinese)](./docs/rules.md)

**Resume or review a game.** Games save automatically. To leave mid-game, choose **Save and exit**, then **Continue game** in the lobby when you return. The default local setup saves to the current browser. Deployments with sign-in sync saves to your account so you can resume synced progress on another device. After a game, review public speeches, team votes, mission cards, and revealed roles round by round. Signed-in players can revisit completed games under **Past games**. [Saves and recovery (Chinese)](./docs/game-recovery.md)

## Real models and deployment

- **Bring your own model.** Open **Use your own LLM** in the lobby sidebar, choose your provider, and enter your API key and model ID. Select **Save and enable**, switch to **remote · call model**, and start a new game. An all-AI game makes repeated model calls at your provider's rates. [Bring your own LLM guide](./docs/deploy-vercel-supabase.md#bring-your-own-llm)
- **Configure a server-side model.** Copy `.env.local.example` to `.env.local`, set `NEXT_PUBLIC_AI_MODE=remote`, `LLM_PROVIDER`, and the server-side `LLM_API_KEY`. Set `LLM_MODEL` and `LLM_BASE_URL` if needed, then restart the dev server. Public deployments can enable sign-in, game credits, and review history. [Environment template](./.env.local.example) · [Deployment guide](./docs/deploy-vercel-supabase.md)

<details>
<summary>Run with Docker</summary>

The default image starts in `mock` mode and uses the same local address.

```bash
docker build -t ai-avalon .
docker run --rm -p 3000:3000 ai-avalon
```

To start in remote mode by default, prepare `.env.local` as above. Pass the public mode switch at build time and the server configuration at runtime.

```bash
docker build \
  --build-arg NEXT_PUBLIC_AI_MODE=remote \
  -t ai-avalon:remote .
docker run --rm -p 3000:3000 \
  --env-file .env.local ai-avalon:remote
```

</details>

## Contributing

For rule changes, check the rules and state machine so the same seed and actions still reproduce a game. For AI changes, build prompts from the acting seat's `PlayerView` and check that hidden roles and pending votes stay private. [State machine (Chinese)](./docs/state-machine.md) · [Architecture (Chinese)](./docs/architecture.md) · [Information isolation tests](./src/lib/game/view.leak.test.ts)

Before opening a pull request, run these checks from the repository root.

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Production builds, including Docker builds, fetch Geist from Google Fonts. For pull request requirements and instructions for testing with real models, see the [contribution guide](./CONTRIBUTING.md).

## License and citation

Yiwen (Lucy) created AI Avalon and licensed it under Apache License 2.0. When copying, distributing, or modifying it, retain the copyright, license, and NOTICE attribution, and document changes as required by the license. Use the repository's citation file when citing the project. [License](./LICENSE) · [NOTICE](./NOTICE) · [Citation](./CITATION.cff)

[Security policy](./SECURITY.md) · [Changelog](./CHANGELOG.md)
