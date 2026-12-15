import {
  parseThreadLink,
  rewriteThreadLinks,
} from "@t3tools/client-runtime/state/bot-conversation";

export const BOT_THREAD_LINK_ORIGIN = "https://t3.invalid";

export function botThreadLinkTarget(href: string, knownEnvironmentIds: ReadonlyArray<string>) {
  const target = parseThreadLink(href, BOT_THREAD_LINK_ORIGIN);
  return target && knownEnvironmentIds.includes(target.environmentId) ? target : null;
}

export function botMarkdownThreadLinks(
  markdown: string,
  knownEnvironmentIds: ReadonlyArray<string>,
) {
  return rewriteThreadLinks(markdown, BOT_THREAD_LINK_ORIGIN).replace(
    /\[([^\]]+)\]\(((?:t3-thread:\/\/|https:\/\/t3\.invalid\/)[^\s)]+)\)/g,
    (link, label: string, href: string) =>
      botThreadLinkTarget(href, knownEnvironmentIds) ? link : label,
  );
}
