const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function partValue(parts, type) {
  return parts.find((part) => part.type === type)?.value || "";
}

function orderPdfDownloadFilename(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const month = MONTHS[Number(partValue(parts, "month")) - 1];
  const day = partValue(parts, "day");
  const year = partValue(parts, "year");
  const hour = partValue(parts, "hour").padStart(2, "0");
  const minute = partValue(parts, "minute").padStart(2, "0");

  return `${month}_ORDER_${day}-${partValue(parts, "month")}-${year}_${hour}${minute}.pdf`;
}

function filenameFromContentDisposition(header) {
  if (!header) return "";
  const utf = String(header).match(/filename\*=UTF-8''([^;]+)/i);
  if (utf) {
    try {
      return decodeURIComponent(utf[1]);
    } catch {
      return utf[1];
    }
  }
  const quoted = String(header).match(/filename="([^"]+)"/i);
  if (quoted) return quoted[1];
  const plain = String(header).match(/filename=([^;]+)/i);
  return plain ? plain[1].trim() : "";
}

module.exports = { orderPdfDownloadFilename, filenameFromContentDisposition };
