# Software factory: services design

Agreed 2026-12-13. Not built yet. This replaces the GitHub Actions factory (`.github/workflows/agent-*.yml`). It covers the **services** only; tasks get designed separately. Terms follow `.agents/skills/software-factory/SKILL.md`.

## Why move

1. **Visibility.** GitHub's run pages make it hard to see what a run is doing or did.
2. **Off the laptop, on the phone.** Runs live on a remote server, each in its own sandbox, and can be watched from an iPhone.
3. **Retros.** Every run's trace must be kept, searchable and annotatable, so the process can be improved run over run.

## Slots

| Service                | Product                                                                        |
| ---------------------- | ------------------------------------------------------------------------------ |
| Ticket tracker         | GitHub Issues                                                                  |
| Ticket source          | The dev feedback button (unchanged)                                            |
| Git host               | GitHub                                                                         |
| Orchestrator           | Hatchet, self-hosted (Hatchet Lite on the shared Postgres)                     |
| Runner                 | Daytona sandboxes, Tier 2, via Sandcastle's `daytona()` provider               |
| Observability platform | Arize Phoenix, self-hosted, sharing Hatchet's Postgres instance (own database) |

## Decisions

| Decision              | Choice                                                                                                                                                                                                                                                                     | Why                                                                                                                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who owns the server   | Our own, not a bundled agent platform                                                                                                                                                                                                                                      | Keeps the Sandcastle scripts and the "agent holds no write token" split; the dashboard is ours to shape.                                                                                                                       |
| Orchestrator          | Hatchet, over Inngest, Trigger.dev, Temporal, or a hand-built queue                                                                                                                                                                                                        | A long-lived worker simply awaits a 30–60 minute run. Keyed concurrency (ticket or PR number) stops duplicate runs. Trigger.dev would stack its own container runner in front of Daytona; Temporal is heavier to operate.      |
| Tracing platform      | Phoenix, over Langfuse and SaaS                                                                                                                                                                                                                                            | Langfuse's published self-host minimums total about 9 vCPU / 21 GiB (ClickHouse, Redis, S3, web, worker). Phoenix is one container on the Postgres we already run. Spans are OTLP, so moving to Langfuse later stays possible. |
| Runner                | Daytona, over Docker on the server                                                                                                                                                                                                                                         | Sandcastle's `docker()` bind-mounts the checkout from the host, so an agent running with permission checks skipped could write to the server holding the secrets. Daytona shares nothing with the server.                      |
| How traces get out    | The Hatchet worker builds OpenInference spans from Sandcastle's `logging: { type: "file", onAgentStreamEvent }` raw stream-json, and sends them to Phoenix on localhost                                                                                                    | Phoenix and its credential never enter the sandbox. Traces are live, and tagged with the Hatchet run ID, task, and ticket or PR number. Cost: a converter we own.                                                              |
| Exposure              | No inbound ports. Hatchet and Phoenix only on the tailnet (Tailscale iOS app). Only the webhook path is public, via Tailscale Funnel, and it rejects requests without a valid `X-Hub-Signature-256`                                                                        | Transcripts never face the internet. Cloudflare Tunnel is an equal alternative if we want logging or rate limiting in front of the receiver.                                                                                   |
| GitHub identity       | A GitHub App installed on the app repo. The worker mints installation tokens that expire within the hour, scoped per step                                                                                                                                                  | Not your personal identity; there's no long-lived PAT; and the App owns the webhook. GitHub sends the App webhooks for its own actions too, so the receiver must know which bot events it acts on.                             |
| Model credential      | Claude subscription token from `claude setup-token` (`CLAUDE_CODE_OAUTH_TOKEN`), not an API key                                                                                                                                                                            | Flat cost. Allowed for the unmodified Claude Code binary on our own repo (read Anthropic's Authentication page and Consumer Terms before relying on it). Shares usage windows with interactive use.                            |
| Factory code location | A separate, private `factory` repo the App cannot reach: receiver, worker, task functions, crons, trace converter, sandbox Dockerfile, `compose.yaml`                                                                                                                      | Agents must not be able to edit their own brakes. Prompts, skills and `CODING_STANDARDS.md` stay in the app repo, so retros can still improve them through reviewed PRs.                                                       |
| Hosting               | A rented VPS (Hetzner, about 4 vCPU / 8 GB) running Docker Compose                                                                                                                                                                                                         | Always on, and not dependent on home power or network. The whole stack is one file. Runs execute in Daytona, so the server stays light.                                                                                        |
| Deploy                | A hand-run `./deploy` over Tailscale: `git pull`, `docker compose up -d --build`. The worker drains gracefully, with `stop_grace_period` set to match. A bootstrap script (or cloud-init) rebuilds the server from nothing                                                 | Factory changes are rare and change the brakes, so a human picks the moment. Draining avoids orphaning runs that are in flight. Move to deploy-on-merge once deploys become routine.                                           |
| Secrets               | sops + age: `secrets.enc.env` in the factory repo, decrypted at deploy into per-service env files with `0600` permissions. The age private key lives only on the server and in a password manager                                                                          | The repo plus one key rebuilds everything, and rotating a secret is a commit.                                                                                                                                                  |
| Backups               | A nightly `pg_dump` of the Hatchet and Phoenix databases, age-encrypted and sent to Backblaze B2, kept about 30 days. The bootstrap script includes a restore step; test the restore once                                                                                  | Phoenix annotations exist nowhere else. Losing Hatchet state is survivable, because GitHub holds the tickets and PRs.                                                                                                          |
| Missed triggers       | A Hatchet cron lists the App's webhook deliveries (`GET /app/hook/deliveries`) and redelivers any that failed. The receiver runs in its own container, so worker deploys don't restart it                                                                                  | GitHub never redelivers a failed webhook by itself. Concurrency keys make a redelivered duplicate harmless.                                                                                                                    |
| Sandbox image         | The Dockerfile lives in the factory repo. `./deploy` builds a named, versioned Daytona snapshot, and each run starts from it                                                                                                                                               | The image is the agent's toolbox, which makes it a brake. Runs start in seconds, and a bad image rolls back by redeploying the previous version.                                                                               |
| Orphan cleanup        | Each sandbox is labelled `factory=true`, with the run ID and the task. A 15-minute Hatchet sweep deletes sandboxes and host worktrees whose run isn't in flight, or that are older than the longest allowed run. Daytona auto-stop and auto-delete are set as the backstop | The sweep caps an orphan's bill at about 15 minutes. The backstop covers the sweep itself being down.                                                                                                                          |
| Factory health        | Hatchet crons ping Healthchecks.io every 5 minutes; the redelivery cron pings a check of its own. A missed ping sends a push notification to the phone                                                                                                                     | A dead server can't report its own death. A ping only arrives if the server, Postgres, engine and worker all work.                                                                                                             |
| Cutover               | One task at a time. The receiver ignores labels for any task not on its migrated list. To migrate a task, `gh workflow disable` its workflow, add the task to the list, and deploy. Order: review, explore, implement, implement-spec                                      | Prevents double runs on shared labels. Each step rolls back in two commands. Review exercises every new service first.                                                                                                         |

## How a run flows

1. GitHub sends the App a webhook. The receiver verifies its signature and enqueues a Hatchet event.
2. The Hatchet worker claims the run, under a concurrency key (ticket or PR number) and a factory-wide cap of 1–2 runs.
3. The worker updates its clone of the app repo on the VPS, creates a worktree for the run, and creates a Daytona sandbox from the current snapshot. The only secret injected is `CLAUDE_CODE_OAUTH_TOKEN`.
4. Sandcastle copies the worktree in (`copyIn`). The sandbox runs `npm ci` and then the agent. Stream events flow back to the worker, which sends spans to Phoenix.
5. Commits come back out to a branch on the host. The worker mints an App token for that step only, pushes, and writes to GitHub.
6. The worker closes the sandbox and removes the worktree.

**No sandbox ever holds a GitHub token.**

## Constraints to remember

- **Daytona Tier 2 egress is restricted, and a single sandbox can't override it.** "Essential services" stay reachable, including `*.anthropic.com`, `registry.npmjs.org` and `github.com`. Anything else a run needs, such as Playwright browsers, goes into the snapshot. Staying on Tier 2 is deliberate: one more brake. Tier 3 ($500 top-up) opens the internet.
- **Daytona auto-stops after 15 minutes of inactivity by default, even while processes are running.** Set `autoStopInterval` above the longest run.
- **Usage limits.** A usage-limit error from the subscription means "retry after the window resets". It is not a failed run and does not count toward the retry cap.
- **The sandbox can read the model token.** It only makes model requests and lasts a year. Rotate it in one place (sops).
- **Phoenix retention.** Nothing is deleted automatically at first. The health-check cron withholds its ping when disk use passes 80%. Traces worth keeping permanently go into Phoenix datasets.
- **Dashboard sufficiency is unproven.** After the review cutover, judge whether Hatchet's dashboard plus Phoenix fixes the visibility problem. Build a custom view only if it doesn't.

## Left for task design

- Label conventions, and which of the App's own events the receiver acts on
- What a retry cap means for each task
- Run timeouts for each task
- How failures are reported back on the ticket or PR
- Which GitHub permissions each task's write step gets
- A reconcile sweep, if receiver bugs (not downtime) turn out to be the real gap

## Sources

- [Daytona pricing](https://www.daytona.io/pricing), [limits and tiers](https://www.daytona.io/docs/en/limits), [network limits](https://www.daytona.io/docs/en/network-limits)
- [Hatchet self-hosting](https://docs.hatchet.run/self-hosting), [concurrency](https://docs.hatchet.run/v1/concurrency.md)
- [Langfuse self-hosted production checklist](https://langfuse.com/resources/engineering/self-hosted-langfuse-production-checklist)
- [Phoenix Docker deployment](https://www.arize.com/docs/phoenix/self-hosting/deployment-options/docker.md)
- [claude setup-token explained](https://plan2api.com/claude-setup-token) (secondary source: confirm against Anthropic's own pages)
