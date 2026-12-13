/** Use WhatsApp's direct draft endpoint; the wa.me redirect can corrupt four-byte UTF-8.
 * The message stays intact and still requires the user to tap Send in WhatsApp.
 * Callers supply a validated international number (digits only), or omit it to choose a chat.
 */
export function whatsappDraftLink(text: string, phone?: string): string {
  return `https://api.whatsapp.com/send?${phone ? `phone=${encodeURIComponent(phone)}&` : ""}text=${encodeURIComponent(text)}`;
}
