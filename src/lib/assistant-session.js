const sessionKey = (portal) => `mandan-chat-session:${portal}`;
export const CHAT_MESSAGE_LIMIT = 24;

export function readAssistantSession(portal, scope) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey(portal)));
    if (saved?.scope === scope && Array.isArray(saved.messages)) {
      return { open: saved.open === true, messages: saved.messages.slice(-CHAT_MESSAGE_LIMIT) };
    }
  } catch { /* Chat works for the current page when session storage is unavailable. */ }
  return { open: false, messages: [] };
}

export function saveAssistantSession(portal, scope, open, messages) {
  const transcript = messages.slice(-CHAT_MESSAGE_LIMIT).map(({ role, content, discovery }) => ({ role, content, discovery }));
  try { sessionStorage.setItem(sessionKey(portal), JSON.stringify({ scope, open, messages: transcript })); }
  catch { /* The live conversation remains usable if storage is full or unavailable. */ }
}

export function clearAssistantSession(portal) {
  try { sessionStorage.removeItem(sessionKey(portal)); } catch { /* No stored chat is accessible. */ }
}
