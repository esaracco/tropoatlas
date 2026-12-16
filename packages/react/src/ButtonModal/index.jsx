import React from "react"
import { Modal, Button } from "react-bootstrap"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faTimes } from "@fortawesome/free-solid-svg-icons"

import Checkbox from "../Checkbox"
import SortControl from "../SortControl"

import "./ButtonModal.css"

// COMPONENT ButtonModal
const ButtonModal = ({
  stype,
  label,
  type,
  content,
  onHide,
  show,
  selected,
  activeFilters = [],
  closeLabel = "Close",
  onChangeSelection,
  normalizeFn,
  sort,
  onSortChange,
}) => {
  const isCheckbox = type === "checkbox"

  // RENDER
  return (
    <Modal
      show={show}
      onHide={onHide}
      scrollable
      centered={!isCheckbox}
      size={isCheckbox ? "lg" : "sm"}
      className={`ButtonModal${isCheckbox ? " is-checkbox" : " is-sort"}`}
      fullscreen={isCheckbox ? "sm-down" : undefined}
    >
      <Modal.Header closeButton>
        <Modal.Title>{label}</Modal.Title>
      </Modal.Header>
      {isCheckbox && activeFilters.length > 0 && (
        <div className="button-modal-active-bar">
          {activeFilters.map((filter) => (
            <button
              key={filter.id}
              type="button"
              className="button-modal-reset-chip"
              onClick={filter.onReset}
            >
              <span>{filter.label}</span>
              <FontAwesomeIcon
                icon={faTimes}
                className="button-modal-reset-icon"
              />
            </button>
          ))}
        </div>
      )}
      <Modal.Body>
        {isCheckbox && (
          <Checkbox
            items={content}
            selected={selected ? selected[stype] : []}
            onChangeSelection={onChangeSelection}
            normalizeFn={normalizeFn}
          />
        )}
        {type === "radio" && (
          <SortControl
            items={content}
            sort={sort}
            onSortChange={onSortChange}
          />
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onHide}>
          {closeLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  )
}

export default ButtonModal
