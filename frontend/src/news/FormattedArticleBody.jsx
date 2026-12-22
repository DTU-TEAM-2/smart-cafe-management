function renderInline(text) {
  const parts = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else {
      parts.push(token);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export default function FormattedArticleBody({ content, className = "news-article-body" }) {
  const raw = String(content ?? "").replace(/\r\n/g, "\n");
  if (!raw.trim()) {
    return <div className={className} />;
  }

  const lines = raw.split("\n");
  const blocks = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^-{3,}$/.test(trimmed)) {
      blocks.push(<hr key={key++} className="news-rich-hr" />);
      i += 1;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      blocks.push(<h3 key={key++} className="news-rich-h3">{renderInline(trimmed.slice(4))}</h3>);
      i += 1;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      blocks.push(<h2 key={key++} className="news-rich-h2">{renderInline(trimmed.slice(3))}</h2>);
      i += 1;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote key={key++} className="news-rich-quote">
          {quoteLines.map((ql, idx) => (
            <span key={idx}>
              {renderInline(ql)}
              {idx < quoteLines.length - 1 ? <br /> : null}
            </span>
          ))}
        </blockquote>
      );
      continue;
    }

    if (/^[-•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="news-rich-list">
          {items.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ul>
      );
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^-{3,}$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("## ") &&
      !lines[i].trim().startsWith("### ") &&
      !lines[i].trim().startsWith("> ") &&
      !/^[-•]\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={key++} className="news-rich-p">
        {paraLines.map((pl, idx) => (
          <span key={idx}>
            {renderInline(pl)}
            {idx < paraLines.length - 1 ? <br /> : null}
          </span>
        ))}
      </p>
    );
  }

  return <div className={`${className} is-rich`}>{blocks}</div>;
}
