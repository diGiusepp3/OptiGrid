import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookOpen, FileText, Search } from 'lucide-react';

const markdownFiles = import.meta.glob('/docs/content/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const DOCUMENTS = [
  { file: 'PRODUCT_VISION.md', title: 'Productvisie', group: 'Product' },
  { file: 'CURRENT_CAPABILITIES.md', title: 'Huidige mogelijkheden', group: 'Product' },
  { file: 'PLANNING_INTELLIGENCE.md', title: 'Planningsintelligentie', group: 'Product' },
  { file: 'BUSINESS_VALUE.md', title: 'Bedrijfswaarde', group: 'Product' },
  { file: 'NOVA_CONNECT_INTEGRATION.md', title: 'Nova Connect-integratie', group: 'Integratie' },
  { file: 'INTEGRATION_ARCHITECTURE.md', title: 'Integratiearchitectuur', group: 'Integratie' },
  { file: 'BUSINESS_INTELLIGENCE_VISION.md', title: 'Visie: bedrijfsintelligentie', group: 'Toekomstvisie' },
  { file: 'SECURITY_AND_GOVERNANCE.md', title: 'Beveiliging en governance', group: 'Integratie' },
  { file: 'ROADMAP.md', title: 'Roadmap', group: 'Product' },
  { file: 'MANAGEMENT_DEMO.md', title: 'Managementdemo', group: 'Management' },
  { file: 'MANAGEMENT_FAQ.md', title: 'Management-FAQ', group: 'Management' },
  { file: 'OPEN_DECISIONS.md', title: 'Open beslissingen', group: 'Management' },
] as const;

let mermaidInitialized = false;

function MermaidBlock({ source }: { source: string }) {
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const id = `og-doc-diagram-${Math.random().toString(36).slice(2)}`;
    import('mermaid').then(({ default: mermaid }) => {
      if (!mermaidInitialized) {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'dark',
          fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        });
        mermaidInitialized = true;
      }
      return mermaid.render(id, source);
    }).then(({ svg: rendered }) => { if (active) setSvg(rendered); })
      .catch(() => { if (active) setError('Dit diagram kon niet worden weergegeven.'); });
    return () => { active = false; };
  }, [source]);

  if (error) return <pre className="og-doc-code"><code>{error}\n{source}</code></pre>;
  if (!svg) return <div className="og-doc-diagram-loading">Diagram laden…</div>;
  return <div className="og-doc-diagram" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function DocsView({ initialFile, onSelectFile }: { initialFile?: string; onSelectFile?: (file: string) => void }) {
  const [selectedFile, setSelectedFile] = useState<string>(initialFile || DOCUMENTS[0].file);
  const [query, setQuery] = useState('');
  const selected = DOCUMENTS.find((document) => document.file === selectedFile) || DOCUMENTS[0];
  const content = markdownFiles[`/docs/content/${selected.file}`];
  useEffect(() => {
    if (initialFile && DOCUMENTS.some((document) => document.file === initialFile)) setSelectedFile(initialFile);
  }, [initialFile]);
  const groups = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('nl-BE');
    const visible = DOCUMENTS.filter((document) =>
      !normalized || `${document.title} ${document.group} ${document.file}`.toLocaleLowerCase('nl-BE').includes(normalized),
    );
    return [...new Set(visible.map((document) => document.group))].map((group) => ({
      name: group,
      documents: visible.filter((document) => document.group === group),
    }));
  }, [query]);

  return (
    <section className="og-docs">
      <aside className="og-docs-nav">
        <div className="og-docs-nav-heading">
          <div className="og-docs-mark"><BookOpen className="h-5 w-5" /></div>
          <div>
            <h1>OptiGrid Docs</h1>
            <p>Product, techniek en visie</p>
          </div>
        </div>
        <label className="og-docs-search">
          <Search className="h-4 w-4" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek document…" />
        </label>
        <nav aria-label="Documenten">
          {groups.map((group) => (
            <div className="og-docs-group" key={group.name}>
              <h2>{group.name}</h2>
              {group.documents.map((document) => (
                <button
                  type="button"
                  key={document.file}
                  className={document.file === selected.file ? 'active' : ''}
                  onClick={() => { setSelectedFile(document.file); onSelectFile?.(document.file); }}
                >
                  <FileText className="h-4 w-4" />
                  <span>{document.title}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="og-docs-source-note">Bronbestanden: <code>docs/content/*.md</code></div>
      </aside>

      <article className="og-docs-article">
        <div className="og-docs-breadcrumb">OptiGrid <span>/</span> {selected.group} <span>/</span> {selected.title}</div>
        {content ? (
          <div className="og-prose">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                pre: ({ children }) => <>{children}</>,
                code: ({ className, children, ...props }) => {
                  const source = String(children).replace(/\n$/, '');
                  if (className?.includes('language-mermaid')) return <MermaidBlock source={source} />;
                  if (className) return <pre className="og-doc-code"><code {...props}>{children}</code></pre>;
                  return <code className="og-doc-inline-code" {...props}>{children}</code>;
                },
                a: ({ href, children, ...props }) => (
                  <a href={href} {...props} target={href?.startsWith('http') ? '_blank' : undefined} rel={href?.startsWith('http') ? 'noreferrer' : undefined}>{children}</a>
                ),
              }}
            >
              {content}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="og-docs-empty">
            <FileText className="h-8 w-8" />
            <h2>{selected.title}</h2>
            <p>Dit document is nog niet toegevoegd. Plaats <code>{selected.file}</code> in <code>docs/content/</code>; het verschijnt automatisch in deze omgeving.</p>
          </div>
        )}
      </article>
    </section>
  );
}
