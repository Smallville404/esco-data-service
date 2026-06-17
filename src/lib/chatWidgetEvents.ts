export const OPEN_CHAT_EVENT = "pricewave:open-chat";

export function openChatWidget(contactId: string) {
  window.dispatchEvent(
    new CustomEvent(OPEN_CHAT_EVENT, { detail: { contactId } }),
  );
}

let widgetOpen = false;
let activeContactId: string | null = null;

export function setChatWidgetState(open: boolean, contactId: string | null) {
  widgetOpen = open;
  activeContactId = contactId;
}

/** Skip toast when the user is already viewing this conversation in the widget. */
export function shouldSkipChatPreview(senderId: string) {
  return widgetOpen && activeContactId === senderId;
}
