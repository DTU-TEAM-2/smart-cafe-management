import { useId } from "react";

export default function NewsArchiveDialog({ dialogRef, title, busy, onConfirm, onClose, deleteAction = false, children }) {
  const headingId = useId();

  return <dialog className="news-dialog" ref={dialogRef} aria-labelledby={headingId}
    onCancel={event => { if (busy) event.preventDefault(); }} onClose={onClose} onKeyDown={event => {
      if (event.key !== "Tab") return;
      const buttons = [...event.currentTarget.querySelectorAll("button:not(:disabled)")];
      if (!buttons.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0].focus(); }
    }}>
    <h2 id={headingId}>{deleteAction ? "Xóa bài viết?" : "Lưu trữ tin tức?"}</h2>
    <p>“{title}” sẽ được ẩn với người đọc. {deleteAction ? "Bạn có thể khôi phục bài này sau." : "Bạn có thể khôi phục bằng cách chỉnh sửa tin đã lưu trữ."}</p>
    {children}
    <div className="news-actions">
      <button type="button" autoFocus className="news-button" disabled={busy} onClick={() => dialogRef.current.close()}>Giữ lại</button>
      <button type="button" className="news-button danger" disabled={busy} onClick={onConfirm}>
        {deleteAction ? (busy ? "Đang xóa…" : "Xác nhận xóa") : (busy ? "Đang lưu trữ…" : "Xác nhận lưu trữ")}
      </button>
    </div>
  </dialog>;
}
