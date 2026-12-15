import { useEffect, useState } from "react";
import { Folder, MessageSquare, SquarePen, ArrowUpRight } from "lucide-react";
import { listConversations, type ConversationSummary } from "../../services/conversations";
import type { ChatControls } from "./ChatHistory";
import "./commandWorkspace.css";

interface Props {
  projects: readonly { id: string; name: string }[];
  onProject: (id: string) => void;
  onAllProjects: () => void;
  chats?: ChatControls;
  disabled: boolean;
  onConversation: () => void;
}

export function CommandWorkspace({ projects, onProject, onAllProjects, chats, disabled, onConversation }: Props) {
  const [recent, setRecent] = useState<ConversationSummary[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sessionId = chats?.session.id;
  useEffect(() => {
    if (!sessionId) return;
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void listConversations(5).then(rows => {
        if (request !== revision) return;
        setRecent(rows);
        setUnavailable(false);
      }, () => {
        if (request !== revision) return;
        setRecent([]);
        setUnavailable(true);
      });
    };
    if (!disabled) refresh();
    window.addEventListener("olympus:chats-changed", refresh);
    return () => {
      ++revision;
      window.removeEventListener("olympus:chats-changed", refresh);
    };
  }, [sessionId, disabled]);

  function finish(reason: string | null | undefined) {
    if (reason === undefined) return;
    setNotice(reason);
    if (!reason) onConversation();
  }
  return <nav aria-label="Workspace" className="command-workspace deck-section">
    {chats && <div>
      <button className="workspace-new" disabled={disabled} onClick={() => finish(chats.onNew())}>
        <SquarePen size={15} />New chat
      </button>
      {notice && <p role="status">{notice}</p>}
      {unavailable && <p role="status">Recent chats unavailable</p>}
      {recent.length > 0 && <h3>Recent chats</h3>}
      {recent.map(({ id, title }) => <button key={id} title={title} aria-label={`Resume ${title}`}
        aria-current={id === sessionId || undefined} disabled={disabled}
        onClick={() => void chats.onOpen(id, title).then(finish)}>
        <MessageSquare size={14} /><span>{title}</span>
      </button>)}
    </div>}
    <div>
      <h3>Projects</h3>
      {projects.slice(0, 5).map(({ id, name }) => <button key={id} title={name} onClick={() => onProject(id)}>
        <Folder size={14} /><span>{name}</span>
      </button>)}
      <button className="workspace-all" onClick={onAllProjects}>All projects <ArrowUpRight size={13} /></button>
    </div>
  </nav>;
}
