import React, { useEffect, useRef } from "react"
import {
  useCollectionStore,
  getItem,
  getPluginTerminology,
  normalizeCategoryKey,
} from "@tropo/core"
import { useTranslation } from "react-i18next"
import { InputGroup } from "react-bootstrap"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faPen } from "@fortawesome/free-solid-svg-icons"

import Tagify from "@yaireo/tagify"

import "@yaireo/tagify/dist/tagify.css"
import "./styles/WorkCategoryButtons.css"

// COMPONENT WorkCategoryButtons
const WorkCategoryButtons = ({
  plugin,
  categories,
  closeModal,
  onCategoriesChange,
}) => {
  const terminology = getPluginTerminology(plugin)
  const setFilter = useCollectionStore((s) => s.setFilter)
  const allCategories = getItem("categories") || []
  const { t } = useTranslation()
  const tags = useRef(null)
  const closeModalRef = useRef(closeModal)
  closeModalRef.current = closeModal
  const onChangeRef = useRef(onCategoriesChange)
  onChangeRef.current = onCategoriesChange
  const customFields = getItem("customFieldsInfo") || {}

  // EFFECT
  useEffect(() => {
    if (!tags.current) {
      const whitelistByKey = new Map(
        allCategories.map((c) => [normalizeCategoryKey(c), c]),
      )
      let isInitialized = false
      tags.current = new Tagify(
        document.querySelector(".WorkCategoryButtons"),
        {
          whitelist: allCategories,
          // Snap user-entered tags to existing canonical categories
          transformTag: (tagData) => {
            if (!isInitialized || !tagData.value) return
            const canonical = whitelistByKey.get(
              normalizeCategoryKey(tagData.value),
            )
            if (canonical) {
              tagData.value = canonical
            } else {
              tagData.value =
                tagData.value.charAt(0).toUpperCase() + tagData.value.slice(1)
            }
          },
          callbacks: {
            click: (e) => {
              const raw = e.detail.data.value
              const canonical =
                whitelistByKey.get(normalizeCategoryKey(raw)) || raw
              setFilter("creators", [])
              setFilter("categories", [canonical])
              closeModalRef.current()
            },
            change: (e) => {
              if (!onChangeRef.current) return
              try {
                const parsed = e.detail.value ? JSON.parse(e.detail.value) : []
                const values = parsed
                  .map((item) => item.value?.trim())
                  .filter(Boolean)
                  .sort((a, b) => a.localeCompare(b))
                onChangeRef.current(values)
              } catch {
                // Ignore transient invalid JSON during tag editing
              }
            },
          },
        },
      )
      isInitialized = true
    }

    // Destroy Tagify instance on unmount
    return () => {
      if (tags.current) {
        tags.current.destroy()
        tags.current = null
      }
    }
  }, [])

  const sortedCategories = (categories || [])
    .slice()
    .sort((a, b) => a.localeCompare(b))
  const initialValues = sortedCategories.map((item) => ({ value: item }))

  // RENDER
  return (
    <InputGroup size="sm" className="category-input-group">
      {customFields.supportsCategories && (
        <InputGroup.Text className="category-icon-addon">
          <FontAwesomeIcon icon={faPen} />
        </InputGroup.Text>
      )}
      <input
        className="WorkCategoryButtons"
        readOnly={!customFields.supportsCategories}
        placeholder={t(terminology.newCategoryPlaceholder || "New category...")}
        defaultValue={JSON.stringify(initialValues)}
      />
    </InputGroup>
  )
}

export default WorkCategoryButtons
