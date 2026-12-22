import { useLayoutEffect, useRef } from "react";

export default function AutoGrowTextarea({
  value,
  onChange,
  minRows = 2,
  maxHeight = 520,
  textareaRef,
  style,
  ...props
}) {
  const innerRef = useRef(null);

  function setNode(node) {
    innerRef.current = node;
    if (typeof textareaRef === "function") textareaRef(node);
    else if (textareaRef && typeof textareaRef === "object") textareaRef.current = node;
  }

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = el.scrollHeight;
    if (maxHeight && nextHeight > maxHeight) {
      el.style.height = `${maxHeight}px`;
      el.style.overflowY = "auto";
    } else {
      el.style.height = `${nextHeight}px`;
      el.style.overflowY = "hidden";
    }
  }, [value, minRows, maxHeight]);

  return (
    <textarea
      ref={setNode}
      rows={minRows}
      value={value}
      onChange={onChange}
      style={{ resize: "none", overflowY: "hidden", ...style }}
      {...props}
    />
  );
}
