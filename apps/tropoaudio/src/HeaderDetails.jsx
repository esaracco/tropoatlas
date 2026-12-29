import React from "react"
import { useTranslation } from "react-i18next"
import { formatMediaLabel } from "./utils/format"

// Render format (with quantity) and country details for audio releases
export const HeaderDetails = ({ item }) => {
  const { t } = useTranslation()
  const formatLabel = formatMediaLabel(item, t)
  if (!formatLabel && !item?.country) return null
  return (
    <div>
      <em>{[formatLabel, item.country].filter(Boolean).join(", ")}</em>
    </div>
  )
}

export default HeaderDetails
