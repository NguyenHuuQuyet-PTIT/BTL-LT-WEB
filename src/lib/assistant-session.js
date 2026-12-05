const sessionKey = (portal) => `mandan-chat-session:${portal}`;
export const CHAT_MESSAGE_LIMIT = 24;

export function assistantMemory(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 8192 ? value : null;
}

export function readAssistantSession(portal, scope) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey(portal)));
    if (saved?.scope === scope && Array.isArray(saved.messages)) {
      const messages = saved.messages.slice(-CHAT_MESSAGE_LIMIT);
      const discovery = Object.hasOwn(saved, "discovery")
        ? saved.discovery : messages.findLast((message) => message?.discovery)?.discovery;
      return { open: saved.open === true, messages, discovery: discovery ?? null,
        memory: portal === "management" ? assistantMemory(saved.memory) : null };
    }
  } catch { /* Chat works for the current page when session storage is unavailable. */ }
  return { open: false, messages: [], memory: null, discovery: null };
}

export function saveAssistantSession(portal, scope, open, messages, { memory, discovery }) {
  const transcript = messages.slice(-CHAT_MESSAGE_LIMIT).map(({ role, content, discovery, proposal, confirmed }) => ({
    role, content, discovery,
    ...(portal === "management" && proposal && { proposal, confirmed: confirmed === true }),
  }));
  const token = portal === "management" ? assistantMemory(memory) : null;
  try { sessionStorage.setItem(sessionKey(portal), JSON.stringify({ scope, open, messages: transcript, discovery, ...(token && { memory: token }) })); }
  catch { /* The live conversation remains usable if storage is full or unavailable. */ }
}

export function clearAssistantSession(portal) {
  try { sessionStorage.removeItem(sessionKey(portal)); } catch { /* No stored chat is accessible. */ }
}
