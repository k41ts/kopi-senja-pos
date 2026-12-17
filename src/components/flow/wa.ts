/** Link WhatsApp: "0812..." → wa.me/62812... dengan pesan terisi. */
export function waLink(phone: string, text: string) {
  const d = phone.replace(/\D/g, "").replace(/^0/, "62");
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
