import { useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import { useOpenBots } from "./useOpenBots";
import { useBotsNeedsYouCount } from "./useEnvironmentBots";
import { SidebarUtilityItem } from "../sidebar/SidebarChrome";

export function BotsSidebarItem({
  closeMobileSidebar,
}: {
  readonly closeMobileSidebar: () => void;
}) {
  const openBots = useOpenBots();
  const gt = useGT();
  const count = useBotsNeedsYouCount();
  const label = gt`Bots inbox`;
  const handleClick = () => {
    closeMobileSidebar();
    void openBots();
  };

  return (
    <SidebarUtilityItem
      icon={<BotIcon />}
      label={count > 0 ? `${label} · ${count}` : label}
      count={count}
      onClick={handleClick}
    />
  );
}
