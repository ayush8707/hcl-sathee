// "Message on WhatsApp" links for absent students' families (free: opens
// WhatsApp on the phone/computer with the message typed in, ready to send).

/** "98290 10039" / "+91-9829010039" -> "919829010039"; null if not an Indian mobile. */
export const whatsappNumber = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  if (/^0[6-9]\d{9}$/.test(digits)) return `91${digits.slice(1)}`;
  return null;
};

export const absenceMessage = ({ name, missed = 1, centre = "" }) =>
  [
    `नमस्ते, ${name} ${missed > 1 ? `पिछले ${missed} कक्षा दिनों से` : "आज"} SATHEE केंद्र${centre ? ` (${centre})` : ""} नहीं आए हैं।`,
    "कृपया उन्हें नियमित रूप से भेजें। कोई समस्या हो तो हमें बताएं।",
    `Hello, ${name} has not come to the SATHEE Kendra ${missed > 1 ? `for the last ${missed} class days` : "today"}. Please send them regularly, and tell us if there is a problem.`,
  ].join("\n");

export const whatsappLink = (phone, message) => {
  const number = whatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
};
