# Bots

A bot is a long-running agent that lives in one thread, its home thread, and wakes on its own schedules. **Bots** shows each bot as a single chat with your messages and the short reply the bot ends each turn with. Work the bot hands to other threads shows up as its workers.

## Add a bot

Each bot is a folder in the `bots` directory of your T3 home, for example `~/.t3/bots/librarian`. Set `T3CODE_BOTS_DIR` to use a different directory. The folder name is the bot's id.

Put a `bot.json` in the folder:

```json
{
  "name": "Librarian",
  "homeThreadId": "<id of the bot's thread>"
}
```

Add an optional `charter.md` describing the bot's job. Schedules that target the home thread belong to the bot automatically. Create them in **Settings → Scheduled Tasks**.

## Catch up

Open **Bots inbox** from the sidebar, search for **Inbox** in the command palette, or choose **View → Open Bots** on desktop. On mobile, use the filters at the top of **Chats**. The counts are conversations, so a bot with three open questions counts once.

- **Needs you** brings together questions and approvals from bots, your chats, and their workers. Answer an open item here, or tap the question on mobile. Open the conversation to review a permission request.
- **Updates** shows unread replies and failures. Open the conversation or use **Mark as read** to clear an update across devices.
- **Working** shows work still in progress.
- **Resolved** keeps answers and dropped items handy for 24 hours. Choose **Reopen** to bring one back.

Snoozing a question sets it aside until the wake time. A new question can bring the conversation back sooner. In the Inbox sidebar, search by bot, project, branch, group, open question, or latest bot reply. Use the arrow keys to move through matches and Enter to open one.

## Talk to a bot

Choose **Message a bot** in the Inbox or on mobile Home. Pick the recipient yourself, or start typing to get a suggestion. When your bots share one environment, your text-generation model can suggest a bot using the `job:` line in each bot's `charter.md`. Check the recipient before sending. Your message joins the bot’s queue and opens its chat.

You can switch views and come back to an unfinished message or answer. Drafts stay in memory on this device for up to 15 minutes after you leave the view. Reloading the app clears them.

Open a bot to send messages and images directly to its home thread. Activity from schedules and other threads collapses into a summary you can expand. Tap a worker to open its thread. **Stop** ends the bot's current turn.

**About** shows the bot's model, schedules, charter and workers, and opens the full home thread when you need every tool call.

## Open items

When an agent needs a decision from you, it can add an open item to its thread instead of burying the question in a reply. Open items appear in a panel beside the thread (open it from the panel launcher or **Show open items** in the command palette) and, on mobile, from the **open** count above the composer. Each item can offer suggested answers, mark a recommended one, and say what the agent will do if you stay silent. Bots notify you when they add one, and the Bots list shows each bot's count.

Tap an option or type a reply to answer. Your answer is sent to the agent as a message, so it picks the work back up. While the mobile app is running, including in the background, a new open item also shows a phone notification with up to three of its options as buttons; tapping one answers without opening the app. Items that arrive while the app is closed are notified the next time you open it. **Drop** closes an item and **Reopen** brings a resolved item back; the agent is told either way. A thread with an open item is never auto-settled.

## Pause a bot

**Pause bot** in About turns off every schedule the bot owns. **Resume bot** turns back on the ones that were on when you paused. You can still message a paused bot.

## Notifications

Bots always notify when they reply. Tapping a bot's notification opens its chat. With **Agent threads** off, only bots notify; all other threads stay quiet. Turn on **Agent threads** in **Settings → General** (web and desktop) or **Settings → Notifications** (mobile).

## Long-running context

A bot's home thread compacts its context automatically when its context passes 250,000 tokens or 80% of the model's context window, whichever is lower, so the bot keeps working in the same thread. The chat marks the point with **Context reset** and the size before and after.
