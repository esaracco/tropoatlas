// Translate known audio media formats with singular/plural forms
const translateFormatName = (format, isPlural, t) => {
  if (!format) return ""
  switch (format.toLowerCase()) {
    case "vinyl":
      return isPlural ? t("Vinyls") : t("Vinyl")
    case "cd":
      return isPlural ? t("CDs") : t("CD")
    case "cassette":
      return isPlural ? t("Cassettes") : t("Cassette")
    default:
      return format
  }
}

// Format media label with quantity when an album has multiple discs
export const formatMediaLabel = (item, t) => {
  if (!item?.format) return ""
  const qty = item.formatQty > 1 ? item.formatQty : 1
  const label = translateFormatName(item.format, qty > 1, t)
  return qty > 1 ? `${qty} × ${label}` : label
}

// Build compact badge text for collection grid cards
export const formatCardBadge = (item, multipleFormats, t) => {
  const qty = item?.formatQty > 1 ? item.formatQty : 1
  if (multipleFormats) {
    if (!item?.format) return null
    const label = translateFormatName(item.format, qty > 1, t)
    return qty > 1 ? `${qty}× ${label}` : label
  }
  return qty > 1 ? `${qty}×` : null
}
