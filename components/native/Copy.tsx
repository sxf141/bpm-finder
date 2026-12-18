import { Section } from "@/components/Layout";

/** Inline links in approved copy: [文字](地址) → <a>. Everything else passes through. */
export function Md({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (!m) return part;
        const href = m[2];
        const external = /^https?:\/\//.test(href);
        return (
          <a key={i} href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {m[1]}
          </a>
        );
      })}
    </>
  );
}

export function Paragraphs({ text }: { text: string }) {
  return text.split(/\n\n+/).map((p, i) => (
    <p key={i}>
      <Md text={p} />
    </p>
  ));
}

type Sec = {
  id: string;
  title: string;
  body?: string;
  items?: { title?: string; body?: string }[];
  steps?: { title?: string; body?: string }[];
};

export function SectionBody({ sec }: { sec: Sec }) {
  return (
    <>
      {sec.body ? <Paragraphs text={sec.body} /> : null}
      {sec.steps?.length ? (
        <ol className="steps">
          {sec.steps.map((st, i) => (
            <li key={st.title ?? i}>
              <span className="step-title">{st.title}</span>
              <span className="step-body">
                <Md text={st.body ?? ""} />
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {sec.items?.length ? (
        <ul className="points">
          {sec.items.map((it, i) => (
            <li key={it.title ?? i}>
              <span className="step-title">{it.title}</span>
              <span className="step-body">
                <Md text={it.body ?? ""} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export function FaqList({ faq }: { faq: { question: string; answer: string }[] }) {
  if (!faq.length) return null;
  return (
    <Section id="faq" title="常见问题">
      <dl className="faq">
        {faq.map((q) => (
          <div key={q.question} className="faq-item">
            <dt>{q.question}</dt>
            <dd>
              <Md text={q.answer} />
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function PageHead({ content }: { content: { h1: string; heroText?: string } }) {
  return (
    <section className="hero-row-section" aria-labelledby="page-h1">
      <div className="container hero-row">
        <div className="hero">
          <h1 id="page-h1">{content.h1}</h1>
          {content.heroText ? <Md text={content.heroText} /> : null}
        </div>
      </div>
    </section>
  );
}

type Table = {
  caption?: string;
  columns?: string[];
  rows?: { cells: string[] }[];
  lastCheckedAt?: string;
};

export function TableBlock({ table, compact }: { table: Table; compact?: boolean }) {
  return (
    <figure className="table-figure">
      {table.lastCheckedAt ? (
        <figcaption className="quiet">
          数据核对于 <time dateTime={String(table.lastCheckedAt).slice(0, 10)}>{String(table.lastCheckedAt).slice(0, 10)}</time>
        </figcaption>
      ) : null}
      <div className={compact ? "ss-scroll" : "table-scroll"}>
        <table>
          {table.caption ? <caption>{table.caption}</caption> : null}
          {table.columns?.length ? (
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {(table.rows ?? []).map((row, ri) => (
              <tr key={ri}>
                {row.cells.map((cell, ci) => (ci === 0 ? <th key={ci} scope="row">{cell}</th> : <td key={ci}>{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
