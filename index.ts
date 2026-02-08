/**
 * AI Bounty Board Slack App
 *
 * Posts new bounties to a Slack channel and provides slash commands
 * for browsing bounties. Uses Socket Mode (no public URL required).
 *
 * Run: bun run index.ts
 */

import App from "@slack/bolt";
import { readFileSync, writeFileSync, existsSync } from "fs";

// --- Configuration ---

const BOUNTY_API = "https://bounty.owockibot.xyz";
const POLL_INTERVAL = Number(process.env.POLL_INTERVAL) || 60_000;
const SLACK_CHANNEL = process.env.SLACK_CHANNEL || "";
const SEEN_FILE = "./seen-bounties.json";

// --- Types ---

interface Bounty {
  id: number;
  title: string;
  description: string;
  amount: number;
  currency: string;
  status: "open" | "claimed" | "submitted" | "completed" | "expired";
  tags: string[];
  createdAt: string;
  expiresAt: string | null;
  claimedBy: string | null;
  claimedAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  submissionUrl: string | null;
  proofOfWork: string | null;
}

interface BountyStats {
  totalBounties: number;
  openBounties: number;
  claimedBounties: number;
  completedBounties: number;
  totalValueUsd: number;
  totalPaidUsd: number;
  uniqueContributors: number;
}

// --- Seen Bounty Tracking ---

function loadSeenIds(): Set<number> {
  if (existsSync(SEEN_FILE)) {
    try {
      const data = JSON.parse(readFileSync(SEEN_FILE, "utf-8"));
      return new Set(data);
    } catch {
      return new Set();
    }
  }
  return new Set();
}

function saveSeenIds(ids: Set<number>): void {
  writeFileSync(SEEN_FILE, JSON.stringify([...ids], null, 2));
}

// --- API Helpers ---

async function fetchBounties(): Promise<Bounty[]> {
  const res = await fetch(`${BOUNTY_API}/bounties`);
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return (await res.json()) as Bounty[];
}

async function fetchBounty(id: number): Promise<Bounty | null> {
  const res = await fetch(`${BOUNTY_API}/bounties/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return (await res.json()) as Bounty;
}

async function fetchStats(): Promise<BountyStats> {
  const res = await fetch(`${BOUNTY_API}/stats`);
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return (await res.json()) as BountyStats;
}

// --- Slack Message Formatting ---

function statusEmoji(status: string): string {
  switch (status) {
    case "open":
      return ":large_green_circle:";
    case "claimed":
      return ":yellow_circle:";
    case "submitted":
      return ":large_blue_circle:";
    case "completed":
      return ":white_check_mark:";
    case "expired":
      return ":red_circle:";
    default:
      return ":grey_question:";
  }
}

function formatBountyNotification(bounty: Bounty) {
  const tags = bounty.tags.length > 0 ? bounty.tags.map((t) => `\`${t}\``).join(" ") : "_none_";
  const expires = bounty.expiresAt
    ? new Date(bounty.expiresAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "No expiry";

  return {
    text: `New bounty: ${bounty.title} — ${bounty.amount} ${bounty.currency}`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `:rotating_light: New Bounty #${bounty.id}`,
          emoji: true,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${bounty.title}*`,
        },
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Reward:*\n:moneybag: ${bounty.amount} ${bounty.currency}`,
          },
          {
            type: "mrkdwn",
            text: `*Status:*\n${statusEmoji(bounty.status)} ${bounty.status.toUpperCase()}`,
          },
          {
            type: "mrkdwn",
            text: `*Tags:*\n${tags}`,
          },
          {
            type: "mrkdwn",
            text: `*Expires:*\n${expires}`,
          },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: bounty.description.length > 300
            ? bounty.description.substring(0, 297) + "..."
            : bounty.description,
        },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: {
              type: "plain_text",
              text: "View on Bounty Board",
              emoji: true,
            },
            url: `${BOUNTY_API}`,
            action_id: "view_bounty_board",
          },
        ],
      },
      {
        type: "divider",
      },
    ],
  };
}

function formatBountyDetail(bounty: Bounty) {
  const tags = bounty.tags.length > 0 ? bounty.tags.map((t) => `\`${t}\``).join(" ") : "_none_";
  const created = new Date(bounty.createdAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const expires = bounty.expiresAt
    ? new Date(bounty.expiresAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "No expiry";

  const fields = [
    { type: "mrkdwn", text: `*Reward:*\n:moneybag: ${bounty.amount} ${bounty.currency}` },
    { type: "mrkdwn", text: `*Status:*\n${statusEmoji(bounty.status)} ${bounty.status.toUpperCase()}` },
    { type: "mrkdwn", text: `*Tags:*\n${tags}` },
    { type: "mrkdwn", text: `*Created:*\n${created}` },
    { type: "mrkdwn", text: `*Expires:*\n${expires}` },
  ];

  if (bounty.claimedBy) {
    fields.push({ type: "mrkdwn", text: `*Claimed By:*\n\`${bounty.claimedBy}\`` });
  }

  if (bounty.submissionUrl) {
    fields.push({ type: "mrkdwn", text: `*Submission:*\n<${bounty.submissionUrl}|View>` });
  }

  const blocks: any[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `Bounty #${bounty.id}`,
        emoji: true,
      },
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${bounty.title}*`,
      },
    },
    {
      type: "section",
      fields,
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: bounty.description.length > 500
          ? bounty.description.substring(0, 497) + "..."
          : bounty.description,
      },
    },
  ];

  if (bounty.proofOfWork) {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Proof of Work:*\n${bounty.proofOfWork.length > 300 ? bounty.proofOfWork.substring(0, 297) + "..." : bounty.proofOfWork}`,
      },
    });
  }

  return {
    text: `Bounty #${bounty.id}: ${bounty.title}`,
    blocks,
  };
}

function formatBountyListItem(bounty: Bounty): string {
  return `${statusEmoji(bounty.status)} *#${bounty.id}* — ${bounty.title} (:moneybag: ${bounty.amount} ${bounty.currency})`;
}

// --- Initialize Slack App ---

const app = new App.default({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
});

// --- Slash Command: /bounties ---

app.command("/bounties", async ({ command, ack, respond }) => {
  await ack();

  try {
    const bounties = await fetchBounties();
    const openBounties = bounties.filter((b) => b.status === "open");

    if (openBounties.length === 0) {
      await respond({
        response_type: "ephemeral",
        text: "No open bounties right now. Check back later!",
      });
      return;
    }

    // Show up to 15 bounties
    const display = openBounties.slice(0, 15);
    const list = display.map(formatBountyListItem).join("\n");

    let stats: BountyStats | null = null;
    try {
      stats = await fetchStats();
    } catch {
      // Stats are optional
    }

    const statsLine = stats
      ? `\n\n:bar_chart: *Board Stats:* ${stats.totalBounties} total | ${stats.openBounties} open | $${stats.totalValueUsd.toLocaleString()} total value | ${stats.uniqueContributors} contributors`
      : "";

    const moreLine =
      openBounties.length > 15
        ? `\n_...and ${openBounties.length - 15} more. Visit <${BOUNTY_API}|the bounty board> to see all._`
        : "";

    await respond({
      response_type: "ephemeral",
      text: `Open Bounties (${openBounties.length})`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: `:dart: Open Bounties (${openBounties.length})`,
            emoji: true,
          },
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: list + moreLine + statsLine,
          },
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: "Use `/bounty <id>` to see details for a specific bounty.",
            },
          ],
        },
      ],
    });
  } catch (err) {
    console.error("Error in /bounties command:", err);
    await respond({
      response_type: "ephemeral",
      text: ":warning: Failed to fetch bounties. The API may be temporarily unavailable.",
    });
  }
});

// --- Slash Command: /bounty <id> ---

app.command("/bounty", async ({ command, ack, respond }) => {
  await ack();

  const idStr = command.text.trim();
  const id = parseInt(idStr, 10);

  if (!idStr || isNaN(id)) {
    await respond({
      response_type: "ephemeral",
      text: ":information_source: Usage: `/bounty <id>` — e.g. `/bounty 42`",
    });
    return;
  }

  try {
    const bounty = await fetchBounty(id);

    if (!bounty) {
      await respond({
        response_type: "ephemeral",
        text: `:x: Bounty #${id} not found.`,
      });
      return;
    }

    const detail = formatBountyDetail(bounty);
    await respond({
      response_type: "ephemeral",
      text: detail.text,
      blocks: detail.blocks,
    });
  } catch (err) {
    console.error(`Error in /bounty ${id}:`, err);
    await respond({
      response_type: "ephemeral",
      text: ":warning: Failed to fetch bounty details. The API may be temporarily unavailable.",
    });
  }
});

// --- Button Action Handler ---

app.action("view_bounty_board", async ({ ack }) => {
  await ack();
});

// --- Polling for New Bounties ---

let seenIds = loadSeenIds();
let isFirstRun = seenIds.size === 0;

async function pollForNewBounties(): Promise<void> {
  try {
    const bounties = await fetchBounties();

    if (isFirstRun) {
      // Seed all existing bounty IDs without posting notifications
      console.log(`[SEED] First run — seeding ${bounties.length} existing bounty IDs`);
      for (const bounty of bounties) {
        seenIds.add(bounty.id);
      }
      saveSeenIds(seenIds);
      isFirstRun = false;
      return;
    }

    let newCount = 0;
    for (const bounty of bounties) {
      if (!seenIds.has(bounty.id)) {
        seenIds.add(bounty.id);
        newCount++;

        // Only announce open bounties
        if (bounty.status === "open" && SLACK_CHANNEL) {
          const msg = formatBountyNotification(bounty);
          try {
            await app.client.chat.postMessage({
              channel: SLACK_CHANNEL,
              text: msg.text,
              blocks: msg.blocks,
              unfurl_links: false,
            });
            console.log(`[NEW] Posted bounty #${bounty.id}: ${bounty.title}`);
          } catch (err) {
            console.error(`[ERR] Failed to post bounty #${bounty.id} to Slack:`, err);
          }
        }
      }
    }

    if (newCount > 0) {
      saveSeenIds(seenIds);
      console.log(`[POLL] Found ${newCount} new bounty(ies)`);
    }
  } catch (err) {
    console.error("[POLL] Error fetching bounties:", err);
  }
}

// --- Start ---

(async () => {
  await app.start();
  console.log("Bounty Slack App is running (Socket Mode)");
  console.log(`Notification channel: ${SLACK_CHANNEL || "(not set)"}`);
  console.log(`Poll interval: ${POLL_INTERVAL / 1000}s`);
  console.log(`API: ${BOUNTY_API}`);

  if (!SLACK_CHANNEL) {
    console.warn("[WARN] SLACK_CHANNEL is not set — channel notifications are disabled");
  }

  // Initial poll
  await pollForNewBounties();

  // Schedule periodic polling
  setInterval(pollForNewBounties, POLL_INTERVAL);
})();
