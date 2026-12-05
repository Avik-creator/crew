import { Archive, ArchiveRestore, Eraser, MailOpen, Pause, Pencil, Play, Trash } from "lucide-react"
import type { ReactNode } from "react"
import { toast } from "sonner"
import { useLocation } from "wouter"

import { confirmAction } from "@/components/ui/dialog"
import {
  ContextMenuItem,
  ContextMenuSeparator,
  MenuItem,
  MenuSeparator,
} from "@/components/ui/menu"

import { api } from "./api"
import { keys, queryClient } from "./queries"
import type { Bot, Thread } from "./types"
import { errorMessage } from "./utils"
import { useUI } from "./ui"

export type Action = { id: string; label: string; icon: ReactNode; run: () => void; danger?: boolean } | { id: string; separator: true }

const refresh = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.threads }),
    queryClient.invalidateQueries({ queryKey: keys.bots }),
    queryClient.invalidateQueries({ queryKey: keys.archived }),
  ])

// The row leaves the sidebar the moment it's asked to, not when the server answers
function dropThreads(ids: string[]) {
  queryClient.setQueryData<Thread[]>(keys.threads, (old) => old?.filter((t) => !ids.includes(t.id)))
}
function dropBot(id: string) {
  queryClient.setQueryData<Bot[]>(keys.bots, (old) => old?.filter((b) => b.id !== id))
}

async function attempt(work: () => Promise<unknown>) {
  try {
    await work()
  } catch (err) {
    toast.error(errorMessage(err))
  }
  await refresh()
}

// Deletes now and offers Undo while the server still keeps it (about a minute).
// The main assistant isn't kept: it can be brought back in Settings instead.
function deleteWithUndo(item: { bot: Pick<Bot, "id" | "name" | "role"> } | { thread: Pick<Thread, "id">; name: string }) {
  const path = "bot" in item ? `/bots/${item.bot.id}` : `/threads/${item.thread.id}`
  const name = "bot" in item ? item.bot.name : item.name
  void attempt(async () => {
    await api(path, { method: "DELETE" })
    if ("bot" in item && item.bot.role === "chief") return
    toast(`${name} deleted`, {
      duration: 8_000,
      action: { label: "Undo", onClick: () => void attempt(() => api(`${path}/undelete`, { method: "POST" })) },
    })
  })
}

// What can be done to a chat, from its row's right-click menu or its header.
// One list, so both places always offer the same things in the same order.
export function useThreadActions(thread: Thread, bot?: Bot): Action[] {
  const ui = useUI()
  const [location, navigate] = useLocation()
  const leave = () => location === `/t/${thread.id}` && navigate("/")
  const chief = bot?.role === "chief"
  const name = bot?.name ?? thread.name ?? "this chat"

  const clear = () =>
    void confirmAction({
      title: "Clear this conversation?",
      body: "Every message in it is removed. Bots keep what they've saved to memory.",
      action: "Clear",
      danger: true,
    }).then((ok) => {
      if (!ok) return
      void attempt(async () => {
        await api(`/threads/${thread.id}/clear`, { method: "POST" })
        await queryClient.invalidateQueries({ queryKey: keys.messages(thread.id) })
      })
    })

  const archive = () => {
    leave()
    if (bot) {
      dropBot(bot.id)
      dropThreads([thread.id])
      void attempt(() => api(`/bots/${bot.id}/archive`, { method: "POST" }))
    } else {
      dropThreads([thread.id])
      void attempt(() => api(`/threads/${thread.id}`, { method: "PATCH", body: { archived: true } }))
    }
    toast(`${name} archived`, {
      description: bot ? "It stops working until you bring it back." : undefined,
      action: { label: "Undo", onClick: () => void (bot ? restoreBot(bot) : restoreThread(thread)) },
    })
  }

  const remove = () =>
    void confirmAction(
      bot
        ? chief
          ? { title: `Remove ${bot.name}?`, body: "Its chat goes too. You can bring it back in Settings.", action: "Remove", danger: true }
          : { title: `Delete ${bot.name}?`, body: "Its chat, notes and schedules are deleted. Archive it instead to keep them.", action: "Delete", danger: true }
        : { title: `Delete ${name}?`, body: "Every message in it is deleted.", action: "Delete", danger: true },
    ).then((ok) => {
      if (!ok) return
      leave()
      if (bot) dropBot(bot.id)
      dropThreads([thread.id])
      deleteWithUndo(bot ? { bot } : { thread, name })
    })

  const actions: Action[] = []
  if (bot) {
    actions.push({ id: "edit", label: chief ? `Edit ${bot.name}` : "Edit bot", icon: <Pencil />, run: () => ui.editBot(bot) })
    const paused = bot.status === "paused"
    actions.push({
      id: "pause",
      label: paused ? "Resume" : "Pause",
      icon: paused ? <Play /> : <Pause />,
      run: () => void attempt(() => api(`/bots/${bot.id}`, { method: "PATCH", body: { status: paused ? "active" : "paused" } })),
    })
  } else if (thread.kind === "group") {
    actions.push({ id: "edit", label: "Edit group", icon: <Pencil />, run: () => ui.editGroup(thread) })
  }
  if (!thread.unread && thread.lastMessagePreview)
    actions.push({
      id: "unread",
      label: "Mark as unread",
      icon: <MailOpen />,
      run: () => {
        leave()
        void attempt(() => api(`/threads/${thread.id}/unread`, { method: "POST" }))
      },
    })
  actions.push({ id: "clear", label: "Clear conversation…", icon: <Eraser />, run: clear })
  actions.push({ id: "sep", separator: true })
  if (!chief) actions.push({ id: "archive", label: bot ? "Archive bot" : "Archive", icon: <Archive />, run: archive })
  actions.push({
    id: "delete",
    label: chief ? "Remove assistant…" : bot ? "Delete bot…" : thread.kind === "group" ? "Delete group…" : "Delete conversation…",
    icon: <Trash />,
    run: remove,
    danger: true,
  })
  return actions
}

export function restoreBot(bot: Pick<Bot, "id" | "name">) {
  return attempt(() => api(`/bots/${bot.id}/restore`, { method: "POST" }))
}

export function restoreThread(thread: Pick<Thread, "id">) {
  return attempt(() => api(`/threads/${thread.id}`, { method: "PATCH", body: { archived: false } }))
}

// What an archived bot or chat offers: bring it back, or let it go for good
export function archivedActions(item: { bot: Bot } | { thread: Thread; label: string }): Action[] {
  const isBot = "bot" in item
  const name = isBot ? item.bot.name : item.label
  return [
    {
      id: "restore",
      label: "Restore",
      icon: <ArchiveRestore />,
      run: () => void (isBot ? restoreBot(item.bot) : restoreThread(item.thread)),
    },
    { id: "sep", separator: true },
    {
      id: "delete",
      label: "Delete…",
      icon: <Trash />,
      danger: true,
      run: () =>
        void confirmAction({ title: `Delete ${name}?`, body: isBot ? "Its chat, notes and schedules are deleted." : "Every message in it is deleted.", action: "Delete", danger: true }).then(
          (ok) => ok && deleteWithUndo(isBot ? { bot: item.bot } : { thread: item.thread, name }),
        ),
    },
  ]
}

// The same actions as dropdown items or right-click items
export function ActionItems({ actions, via }: { actions: Action[]; via: "menu" | "context" }) {
  const Item = via === "menu" ? MenuItem : ContextMenuItem
  const Sep = via === "menu" ? MenuSeparator : ContextMenuSeparator
  return actions.map((a) =>
    "separator" in a ? (
      <Sep key={a.id} />
    ) : (
      <Item key={a.id} danger={a.danger} onSelect={a.run}>
        {a.icon} {a.label}
      </Item>
    ),
  )
}
