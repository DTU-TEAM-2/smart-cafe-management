import { useId, useLayoutEffect, useRef } from "react";

export default function CustomerDialog({
  children, onDismiss, dismissOnBackdrop = false, busy = false, radius = 20, fallbackFocusRef,
}) {
  const id = useId();
  const dialogRef = useRef(null);
  const dismissRef = useRef(null);
  const backdropPointerDownRef = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    dismissRef.current?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.matches(":disabled")) {
        trigger.focus({ preventScroll: true });
      } else {
        fallbackFocusRef?.current?.focus({ preventScroll: true });
      }
    };
  }, [fallbackFocusRef]);

  function handleKeyDown(event) {
    if (event.key !== "Tab") return;
    const buttons = dialogRef.current.querySelectorAll("button:not(:disabled)");
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const active = document.activeElement;
    if ((event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  return (
    <dialog className="c-result-dialog" ref={dialogRef} aria-labelledby={id + "-title"}
      aria-describedby={id + "-detail"} aria-busy={busy || undefined}
      onCancel={event => { event.preventDefault(); if (!busy) onDismiss?.(); }}
      onKeyDown={handleKeyDown}>
      <div
        className="c-modal-overlay"
        onPointerDown={(event) => {
          backdropPointerDownRef.current = event.target === event.currentTarget;
        }}
        onClick={(event) => {
          const startedOnBackdrop = backdropPointerDownRef.current;
          backdropPointerDownRef.current = false;
          if (dismissOnBackdrop && !busy && startedOnBackdrop && event.target === event.currentTarget) {
            onDismiss?.();
          }
        }}
      >
        <div className="c-modal-dialog" style={{ "--c-modal-radius": `${radius}px` }}>
          {children({ id, dismissRef })}
        </div>
      </div>
    </dialog>
  );
}
