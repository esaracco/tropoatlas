import React from "react"
import { Modal, Button, Container } from "react-bootstrap"
import { useTranslation } from "react-i18next"
import { useAppStore, useCollectionStore } from "@tropo/core"

// Component managing hardware LEDs and physical ruler state.
export const LedsModal = ({ show, onHide, ledsClient }) => {
  const { t } = useTranslation()
  const setFromRuler = useAppStore((s) => s.setFromRuler)
  const rulerActive = useAppStore((s) => s.rulerActive)
  const setRulerActive = useAppStore((s) => s.setRulerActive)
  const clearFilters = useCollectionStore((s) => s.clearFilters)
  const selected = useCollectionStore((s) => s.selected)

  // LEDs handlers
  const setRulerState = (state) => {
    if (state === rulerActive) return
    if (state && (selected.categories.length || selected.creators.length)) {
      setFromRuler(true)
      clearFilters()
    }
    setRulerActive(state)
  }

  const handleResetLeds = () => {
    if (
      !rulerActive &&
      (selected.categories.length || selected.creators.length)
    ) {
      clearFilters()
    } else if (rulerActive) {
      setRulerActive(false)
    } else {
      ledsClient.setRuler({ show: false }).catch(() => {})
    }
  }

  return (
    <Modal
      show={show}
      onHide={onHide}
      onExited={() => setRulerState(false)}
      scrollable
      size="lg"
    >
      <Modal.Header closeButton>
        <Modal.Title>{t("Leds control")}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <Container className="d-flex justify-content-center">
          <div className="d-grid gap-2">
            <Button
              variant="primary"
              onClick={() => setRulerState(!rulerActive)}
            >
              {rulerActive ? t("Turn off the ruler") : t("Turn on the ruler")}
            </Button>
            <Button variant="primary" onClick={handleResetLeds}>
              {t("Reset")}
            </Button>
          </div>
        </Container>
      </Modal.Body>
      <Modal.Footer>
        <Button onClick={onHide}>{t("Close")}</Button>
      </Modal.Footer>
    </Modal>
  )
}
