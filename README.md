# tots

**An unofficial fork based on the T3 Code source code.** It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc., and there are no builds to download. For the real app, go to [t3.codes](https://t3.codes).

This fork adds **tots**: long-lived bots that each live in one T3 thread, remember what you taught them, hand work to other threads and ask you only when a decision is yours. They get their own page; the rest of T3 Code stays as it was. See [Bots](./docs/user/bots.md) for setup (the folder and file names still say `bots`).

Built on other people's work, all MIT licensed:

- [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools: the app itself.
- [vardior/t3code](https://github.com/vardior/t3code): the bots page, open items, schedules that check first, and nearly all of the code this fork adds.
- [T3 Tots](https://github.com/Deepusleepy/t3-tots) by Deepusleepy: the name "tots" and the idea of a bot that runs your T3 threads.
- [Captains](https://github.com/SoulSniper-V2/captains) by SoulSniper-V2: the idea of a lead bot that keeps its own notes.

T3 Code runs the coding agents on your machine and gives them one fast interface. Start a thread at your desk, then approve the next step from your phone.

It works with Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent. If an agent is set up on your computer, T3 Code can control it.

## Run it

Follow the [development guide](./docs/operations/00_development.md), then [add a bot](./docs/user/bots.md). Give it its own data folder with `--base-dir`: its database is newer than the T3 Code release it is based on, so an existing one can't go back.

## License

The source is under the [MIT License](./LICENSE). T3 Code's name and logos belong to T3 Tools, Inc.: see the [trademark policy](./TRADEMARK.md).
