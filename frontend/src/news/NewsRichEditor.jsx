import { useRef, useState } from "react";
import AutoGrowTextarea from "../components/AutoGrowTextarea.jsx";
import FormattedArticleBody from "./FormattedArticleBody.jsx";

export default function NewsRichEditor({
  id,
  value,
  onChange,
  disabled,
  required,
  invalid,
  describedBy,
  placeholder,
}) {
  const [preview, setPreview] = useState(false);
  const inputRef = useRef(null);

  function applyWrap(prefix, suffix, fallbackText) {
    if (disabled) return;
    const el = inputRef.current;
    const text = String(value ?? "");
    if (!el) {
      onChange(`${text}${prefix}${fallbackText}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const selected = text.slice(start, end) || fallbackText;
    const next = `${text.slice(0, start)}${prefix}${selected}${suffix}${text.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  }

  function applyLinePrefix(prefix, fallbackText) {
    if (disabled) return;
    const el = inputRef.current;
    const text = String(value ?? "");
    if (!el) {
      onChange(`${text ? `${text}\n` : ""}${prefix}${fallbackText}`);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const lineStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const block = text.slice(lineStart, end);
    const formatted = block
      ? block
          .split("\n")
          .map((line) => (line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`))
          .join("\n")
      : `${prefix}${fallbackText}`;
    const next = `${text.slice(0, lineStart)}${formatted}${text.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = lineStart + formatted.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function handleKeyDown(event) {
    if (!(event.ctrlKey || event.metaKey) || disabled) return;
    const key = event.key.toLowerCase();
    if (key === "b") {
      event.preventDefault();
      applyWrap("**", "**", "chữ đậm");
    } else if (key === "i") {
      event.preventDefault();
      applyWrap("*", "*", "chữ nghiêng");
    }
  }

  return (
    <div className={`news-rich-editor${invalid ? " is-invalid" : ""}`}>
      <div className="news-editor-toolbar" role="toolbar" aria-label="Công cụ định dạng văn bản">
        <div className="news-toolbar-group">
          <button
            type="button"
            className="news-tool-btn"
            disabled={disabled || preview}
            title="In đậm (Ctrl+B)"
            aria-label="In đậm"
            onClick={() => applyWrap("**", "**", "nội dung đậm")}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className="news-tool-btn"
            disabled={disabled || preview}
            title="In nghiêng (Ctrl+I)"
            aria-label="In nghiêng"
            onClick={() => applyWrap("*", "*", "nội dung nghiêng")}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            className="news-tool-btn"
            disabled={disabled || preview}
            title="Tiêu đề mục"
            aria-label="Tiêu đề mục"
            onClick={() => applyLinePrefix("## ", "Tiêu đề mục")}
          >
            H
          </button>
          <button
            type="button"
            className="news-tool-btn"
            disabled={disabled || preview}
            title="Danh sách gạch đầu dòng"
            aria-label="Danh sách"
            onClick={() => applyLinePrefix("- ", "Mục danh sách")}
          >
            •
          </button>
          <button
            type="button"
            className="news-tool-btn"
            disabled={disabled || preview}
            title="Trích dẫn"
            aria-label="Trích dẫn"
            onClick={() => applyLinePrefix("> ", "Câu trích dẫn")}
          >
            “
          </button>
        </div>

        <button
          type="button"
          className={`news-tool-preview${preview ? " is-active" : ""}`}
          disabled={disabled}
          aria-pressed={preview}
          onClick={() => setPreview((current) => !current)}
        >
          {preview ? "Soạn thảo" : "Xem trước"}
        </button>
      </div>

      {preview ? (
        <div className="news-rich-preview">
          {String(value ?? "").trim() ? (
            <FormattedArticleBody content={value} className="news-rich-preview-body" />
          ) : (
            <p className="news-rich-preview-empty">Chưa có nội dung để xem trước.</p>
          )}
        </div>
      ) : (
        <AutoGrowTextarea
          textareaRef={inputRef}
          id={id}
          className="news-body-input"
          minRows={3}
          maxHeight={540}
          disabled={disabled}
          required={required}
          value={value}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
        />
      )}
    </div>
  );
}
