import { Archive, MoreHorizontal } from "lucide-react"

import { AvatarStack, BotAvatar, GroupAvatar } from "@/components/bot-avatar"
import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger, Menu, MenuContent, MenuTrigger } from "@/components/ui/menu"
import { EmptyState, PageHeader } from "@/components/ui/misc"
import { useArchived, useBots } from "@/lib/queries"
import { ActionItems, archivedActions, restoreBot, restoreThread, type Action } from "@/lib/thread-actions"
import { ago } from "@/lib/utils"

// One archived bot or chat: restore is the main thing here, so it's a button;
// deleting for good stays one step away in the menu
function Row({ avatar, title, meta, actions, onRestore }: { avatar: React.ReactNode; title: string; meta: string; actions: Action[]; onRestore: () => void }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="flex items-center gap-3 px-3.5 py-3">
          {avatar}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium leading-5">{title}</p>
            <p className="truncate text-[12px] text-faint">{meta}</p>
          </div>
          <Button size="sm" onClick={onRestore}>
            Restore
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={`More for ${title}`}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <ActionItems actions={actions} via="menu" />
            </MenuContent>
          </Menu>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ActionItems actions={actions} via="context" />
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function ArchivedRoute() {
  const archived = useArchived()
  const bots = useBots()
  const known = new Map([...(bots.data ?? []), ...(archived.data?.bots ?? [])].map((b) => [b.id, b]))
  const archivedBots = archived.data?.bots ?? []
  const archivedBotIds = new Set(archivedBots.map((b) => b.id))
  // A bot's own chat comes back with the bot, so it isn't listed twice
  const chats = (archived.data?.threads ?? []).filter((t) => !(t.kind === "direct" && t.botIds.some((id) => archivedBotIds.has(id))))
  const empty = !archived.isPending && !archivedBots.length && !chats.length

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Archived" description="Archived bots stop working and leave the sidebar. Their chats and notes are kept until you restore or delete them." />
      <div className="mx-auto max-w-[44rem] space-y-6 px-8 py-5">
        {empty ? <EmptyState icon={<Archive />} title="Nothing archived" body="Right-click a bot or chat in the sidebar and choose Archive to put it away here." /> : null}
        {archivedBots.length ? (
          <section>
            <h2 className="mb-2 px-1 text-[12px] font-medium text-faint">Bots</h2>
            <div className="divide-y divide-line rounded-xl bg-card">
              {archivedBots.map((bot) => (
                <Row
                  key={bot.id}
                  avatar={<BotAvatar bot={bot} size="md" />}
                  title={bot.name}
                  meta={bot.job || "No job set"}
                  actions={archivedActions({ bot })}
                  onRestore={() => void restoreBot(bot)}
                />
              ))}
            </div>
          </section>
        ) : null}
        {chats.length ? (
          <section>
            <h2 className="mb-2 px-1 text-[12px] font-medium text-faint">Chats</h2>
            <div className="divide-y divide-line rounded-xl bg-card">
              {chats.map((t) => {
                const members = t.botIds.map((id) => known.get(id))
                const label = t.name ?? (members.map((b) => b?.name ?? "?").join(t.kind === "bot" ? " ↔ " : ", ") || "Chat")
                return (
                  <Row
                    key={t.id}
                    avatar={t.kind === "group" ? <GroupAvatar bots={members} size="md" /> : <AvatarStack bots={members} size="sm" />}
                    title={label}
                    meta={t.lastMessageAt ? `Last message ${ago(t.lastMessageAt)}` : "No messages"}
                    actions={archivedActions({ thread: t, label })}
                    onRestore={() => void restoreThread(t)}
                  />
                )
              })}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}
