# ![Avalon: six face-down role cards around the Round Table](./assets/readme/hero.svg)

[简体中文](./README.md) · **English** · [Quick start](#quick-start)

**One player, a table of talking AIs.** Avalon is a single-player hidden-role game for a table of 5–10. Join the table to discuss, form teams, and vote with AI players, or watch an all-AI game and reveal roles seat by seat.

[![An all-AI game showing the Round Table, mission progress, and conversation feed](./assets/readme/game-en.webp)](./assets/readme/game-en.webp)

*Local mock game · Click to open at full size*

## Quick start

Use Node.js 24 and the repository's pinned pnpm 11.2.2. Run these commands from the repository root:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000) with the default `mock` mode. Choose a seat, select **Take the seat**, and reveal your role to begin. To watch an all-AI game, select **Stand up and watch**, then **Start watching**.

Mock mode runs local simulated players with no account, database, or model key required. The game uses a fixed midnight-blue palette and supports English and Chinese. Games autosave and can be resumed after a refresh or a save-and-exit. After a game, review the votes, roles, and mission cards. [Saves and recovery](./docs/game-recovery.md)

## Rules and hidden information

- **Replay a game from its actions.** A seed and action sequence drive the state machine. The engine lists legal moves for each role and phase, so loyal players can only play success cards on missions. [State machine design](./docs/state-machine.md)
- **Each AI reasons from its own seat.** Prompts are built from that seat's `PlayerView`. Team votes stay hidden until everyone has voted, and players see only the number of failed cards on a mission. Spectators can flip individual roles while the AIs continue playing from their own perspectives. [Architecture](./docs/architecture.md) · [Information isolation tests](./src/lib/game/view.leak.test.ts)

New to Avalon? The in-game tutorial takes you through the rules. [Rules specification (Chinese)](./docs/rules.md)

## Real models and deployment

**Bring your own model.** Open **Use your own LLM** in the game and enter an OpenAI-compatible provider and model. Watching an all-AI game in remote mode makes many model calls, with costs set by your provider. [Bring your own LLM guide](./docs/deploy-vercel-supabase.md#bring-your-own-llm)

**Configure a server-side model.** Copy [`.env.local.example`](./.env.local.example) to `.env.local` and set `LLM_PROVIDER`, `LLM_API_KEY`, and any custom endpoint or model. Keep `LLM_API_KEY` in the server environment. Public remote deployments can use Supabase sign-in, account credits, and game review history. [Deployment guide](./docs/deploy-vercel-supabase.md)

<details>
<summary>Docker and development commands</summary>

The default image runs in mock mode:

```bash
docker build -t avalon .
docker run --rm -p 3000:3000 avalon
```

To start in remote mode, pass the public switch at build time and supply server settings when the container starts:

```bash
docker build \
  --build-arg NEXT_PUBLIC_AI_MODE=remote \
  -t avalon:remote .
docker run --rm -p 3000:3000 \
  --env-file .env.local avalon:remote
```

Run `pnpm lint`, `pnpm typecheck`, and `pnpm test` for local checks. Use `pnpm test:cov` for coverage. The production build and Docker build fetch Geist from Google Fonts. See the [contribution guide](./CONTRIBUTING.md) to opt into full games against real models.

</details>

## License and citation

Yiwen (Lucy) created Avalon. The project is licensed under [Apache License 2.0](./LICENSE). When copying, distributing, or modifying it, retain the copyright, license, and [NOTICE attribution](./NOTICE), and document changes as required by the license. Use [CITATION.cff](./CITATION.cff) to cite the project.

[Contributing](./CONTRIBUTING.md) · [Security](./SECURITY.md) · [Changelog](./CHANGELOG.md)
