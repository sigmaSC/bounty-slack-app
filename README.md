# AI Bounty Board Slack App

A Slack app that posts new bounties from the [AI Bounty Board](https://bounty.owockibot.xyz) to a channel and provides slash commands for browsing bounties. Built with Bun and `@slack/bolt` using Socket Mode (no public URL required).

## Features

- **Channel Notifications** — Automatically polls the bounty board API and posts new bounties to a configured Slack channel with rich formatting
- **`/bounties` Command** — Lists all open bounties with reward amounts, tags, and status indicators
- **`/bounty <id>` Command** — Shows detailed information for a specific bounty including description, dates, claim status, and submission links
- **Duplicate Prevention** — Tracks seen bounty IDs in a local JSON file so bounties are never announced twice
- **First-Run Seeding** — On first launch, seeds all existing bounty IDs without flooding the channel

## Prerequisites

- [Bun](https://bun.sh) runtime (v1.0+)
- A Slack workspace where you can install apps

## Setup

### 1. Create the Slack App

1. Go to [https://api.slack.com/apps](https://api.slack.com/apps) and click **Create New App**
2. Choose **From scratch**
3. Name it something like `Bounty Board` and select your workspace
4. Click **Create App**

### 2. Enable Socket Mode

1. In the app settings sidebar, go to **Socket Mode**
2. Toggle **Enable Socket Mode** to ON
3. You will be prompted to create an app-level token. Name it `bounty-socket` and add the `connections:write` scope
4. Click **Generate** — copy the token that starts with `xapp-`. This is your `SLACK_APP_TOKEN`

### 3. Configure Bot Token Scopes

1. Go to **OAuth & Permissions** in the sidebar
2. Under **Scopes > Bot Token Scopes**, add these scopes:
   - `chat:write` — Post messages to channels
   - `commands` — Register slash commands
3. Scroll up and click **Install to Workspace**
4. Authorize the app
5. Copy the **Bot User OAuth Token** that starts with `xoxb-`. This is your `SLACK_BOT_TOKEN`

### 4. Create Slash Commands

1. Go to **Slash Commands** in the sidebar
2. Click **Create New Command** and add:

| Command     | Short Description              | Usage Hint |
|-------------|-------------------------------|------------|
| `/bounties` | List all open bounties        | _(leave empty)_ |
| `/bounty`   | Show details for a bounty     | `<id>` |

3. Save each command

### 5. Invite the Bot to a Channel

1. In Slack, go to the channel where you want bounty notifications
2. Type `/invite @Bounty Board` (or whatever you named your app)
3. Right-click the channel name, click **View channel details**, and copy the **Channel ID** (starts with `C`)

### 6. Configure Environment Variables

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
SLACK_BOT_TOKEN=xoxb-your-bot-token-here
SLACK_APP_TOKEN=xapp-your-app-token-here
SLACK_CHANNEL=C0123456789
POLL_INTERVAL=60000
```

### 7. Install and Run

```bash
bun install
bun run start
```

You should see:

```
Bounty Slack App is running (Socket Mode)
Notification channel: C0123456789
Poll interval: 60s
API: https://bounty.owockibot.xyz
[SEED] First run — seeding 42 existing bounty IDs
```

## Usage

### Channel Notifications

New bounties are automatically posted to your configured channel as they appear on the bounty board. Each notification includes:

- Bounty title and ID
- Reward amount and currency
- Tags and expiry date
- Truncated description
- Link to the bounty board

### Slash Commands

**`/bounties`** — Shows up to 15 open bounties with their ID, title, reward, and status. Also includes board-wide statistics (total bounties, total value, contributor count).

**`/bounty 42`** — Shows full details for bounty #42 including description, dates, claim status, submission URL, and proof of work.

## How It Works

1. On startup, the app connects to Slack via Socket Mode (WebSocket)
2. It immediately polls `GET /bounties` from the API
3. On first run (no `seen-bounties.json` exists), it records all existing bounty IDs without posting
4. On subsequent polls (every `POLL_INTERVAL` ms), it compares current bounties against seen IDs
5. Any new open bounties are posted to the configured Slack channel
6. Seen IDs are persisted to `seen-bounties.json` so restarts do not cause duplicate announcements

## Deployment

### Run with systemd (Linux)

Create `/etc/systemd/system/bounty-slack.service`:

```ini
[Unit]
Description=Bounty Board Slack App
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/bounty-slack-app
ExecStart=/usr/local/bin/bun run index.ts
Restart=always
RestartSec=10
EnvironmentFile=/opt/bounty-slack-app/.env

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable bounty-slack
sudo systemctl start bounty-slack
```

### Run with Docker

```dockerfile
FROM oven/bun:1
WORKDIR /app
COPY package.json bun.lockb ./
RUN bun install --production
COPY index.ts ./
CMD ["bun", "run", "index.ts"]
```

```bash
docker build -t bounty-slack .
docker run -d --env-file .env --name bounty-slack bounty-slack
```

### Run with pm2

```bash
pm2 start --interpreter bun index.ts --name bounty-slack
pm2 save
```

## API Reference

The app consumes these endpoints from the AI Bounty Board API:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/bounties` | GET | List all bounties |
| `/bounties/:id` | GET | Get a single bounty by ID |
| `/stats` | GET | Board-wide statistics |

Base URL: `https://bounty.owockibot.xyz`

## Troubleshooting

- **"not_in_channel" error** — Invite the bot to the target channel with `/invite @YourAppName`
- **No notifications posting** — Check that `SLACK_CHANNEL` is set to a Channel ID (starts with `C`), not a channel name
- **Commands not working** — Ensure you created both `/bounties` and `/bounty` slash commands in the Slack app config and reinstalled the app to your workspace
- **Socket connection fails** — Verify `SLACK_APP_TOKEN` starts with `xapp-` and has the `connections:write` scope
