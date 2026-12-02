import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react';
import { Logo } from '../../design/components/Logo';
import { ThemeToggle } from '../../design/components/ThemeToggle';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Footer } from '../../design/components/Footer';
import { ALL_LEGAL_POLICIES, LegalDocument } from '../../content/legalPolicies';

interface LegalDocumentPageProps {
  document: LegalDocument;
}

export function LegalDocumentPage({ document: policyDoc }: LegalDocumentPageProps) {
  const { meta, sections, closingNote } = policyDoc;
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setMobileTocOpen(false);
  }, [meta.path]);

  return (
    <div
      style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
      className="min-h-screen flex flex-col relative overflow-x-clip"
    >
      <div
        aria-hidden="true"
        style={{ background: 'var(--color-hero-glow)' }}
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
      />

      {/* Top Header */}
      <header
        style={{
          backgroundColor: 'var(--color-header-bg)',
          borderColor: 'var(--color-border-subtle)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className="sticky top-0 z-30 border-b"
      >
        <div className="mx-auto flex h-[60px] w-full max-w-[1080px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/signin"
              aria-label="Opastar Accounts Home"
              className="inline-flex items-center rounded-[10px] focus-visible:outline-2 shrink-0"
            >
              <Logo size={36} showWordmark wordmarkSize={19} />
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/signin"
              style={{ color: 'var(--color-link)' }}
              className="hidden sm:inline-flex items-center gap-1.5 text-[14px] font-semibold hover:underline whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1080px] flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {/* Policy Cross-Navigation */}
        <nav aria-label="Legal policies navigation" className="mb-6 flex flex-wrap items-center gap-2">
          {ALL_LEGAL_POLICIES.map((item) => {
            const isActive = item.id === meta.id;
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                style={{
                  backgroundColor: isActive ? 'var(--color-accent-tint)' : 'var(--color-surface)',
                  color: isActive ? 'var(--color-link)' : 'var(--color-text-secondary)',
                  borderColor: isActive ? 'var(--color-accent)' : 'var(--color-card-border)',
                }}
                className="opastar-transition inline-flex items-center rounded-full border px-3.5 py-1.5 text-[13px] font-semibold hover:text-[var(--color-text)]"
              >
                {item.policyName}
              </Link>
            );
          })}
        </nav>

        {/* Document Title & Metadata Header */}
        <div className="mb-8 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="accent">{meta.stage}</Badge>
            <Badge variant="neutral">Version {meta.version}</Badge>
          </div>

          <h1 className="type-h1 text-[32px] sm:text-[42px] leading-[1.15]">{meta.policyName}</h1>

          <p
            style={{ color: 'var(--color-text-secondary)' }}
            className="max-w-[72ch] text-[16px] sm:text-[17px] leading-[1.55]"
          >
            {meta.intro}
          </p>

          <dl
            style={{
              backgroundColor: 'var(--color-surface-2)',
              borderColor: 'var(--color-card-border)',
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-[16px] border p-4 text-[14px]"
          >
            <div>
              <dt style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] font-medium">
                Policy
              </dt>
              <dd className="font-semibold mt-0.5">{meta.policyName}</dd>
            </div>
            <div>
              <dt style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] font-medium">
                Version &amp; Status
              </dt>
              <dd className="font-semibold mt-0.5">
                {meta.version} – {meta.stage}
              </dd>
            </div>
            <div>
              <dt style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] font-medium">
                Effective Date
              </dt>
              <dd className="font-semibold mt-0.5">{meta.effectiveDate}</dd>
            </div>
            <div>
              <dt style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] font-medium">
                Last Updated
              </dt>
              <dd className="font-semibold mt-0.5">{meta.lastUpdated}</dd>
            </div>
          </dl>
        </div>

        {/* Mobile/Tablet Collapsible Table of Contents */}
        <div className="mb-6 lg:hidden">
          <Card variant="surface-2" padding="md">
            <button
              type="button"
              onClick={() => setMobileTocOpen((prev) => !prev)}
              aria-expanded={mobileTocOpen}
              className="flex w-full items-center justify-between gap-2 text-left text-[15px] font-semibold cursor-pointer"
            >
              <span>Table of contents ({sections.length} sections)</span>
              {mobileTocOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>
            {mobileTocOpen && (
              <nav aria-label="Table of contents" className="mt-3 border-t pt-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
                <ol className="flex flex-col gap-1.5">
                  {sections.map((section) => (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        onClick={() => setMobileTocOpen(false)}
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="block rounded-[8px] px-2 py-1 text-[14px] hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)]"
                      >
                        {section.heading}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
          </Card>
        </div>

        {/* Desktop Split Layout: Sticky TOC + Document Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="hidden lg:block lg:col-span-4">
            <div className="sticky top-[84px]">
              <Card variant="surface-2" padding="md">
                <p className="text-[13px] font-semibold mb-3" style={{ color: 'var(--color-text)' }}>
                  On this page
                </p>
                <nav aria-label="Table of contents" className="max-h-[calc(100vh-170px)] overflow-y-auto pr-1">
                  <ol className="flex flex-col gap-1">
                    {sections.map((section) => (
                      <li key={section.id}>
                        <a
                          href={`#${section.id}`}
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="opastar-transition block rounded-[8px] px-2.5 py-1.5 text-[13px] leading-[1.4] hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)]"
                        >
                          {section.heading}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              </Card>
            </div>
          </aside>

          <article className="lg:col-span-8 flex flex-col gap-6">
            <Card variant="surface" padding="lg">
              <div className="flex flex-col gap-8">
                {sections.map((section, idx) => (
                  <section
                    key={section.id}
                    id={section.id}
                    style={{
                      borderColor: idx > 0 ? 'var(--color-border-subtle)' : undefined,
                    }}
                    className={`scroll-mt-24 flex flex-col gap-3.5 ${idx > 0 ? 'border-t pt-7' : ''}`}
                  >
                    <h2 className="text-[20px] sm:text-[22px] font-semibold leading-[1.3] tracking-[-0.015em]">
                      {section.heading}
                    </h2>

                    {section.blocks.map((block, bIdx) => {
                      if (block.type === 'paragraph') {
                        return (
                          <p
                            key={bIdx}
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="text-[15px] sm:text-[16px] leading-[1.65]"
                          >
                            {block.text}
                          </p>
                        );
                      }

                      if (block.type === 'list') {
                        return (
                          <ul
                            key={bIdx}
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="list-disc pl-5 flex flex-col gap-2 text-[15px] sm:text-[16px] leading-[1.6]"
                          >
                            {block.items.map((item, iIdx) => (
                              <li key={iIdx}>{item}</li>
                            ))}
                          </ul>
                        );
                      }

                      if (block.type === 'details') {
                        return (
                          <dl
                            key={bIdx}
                            style={{
                              backgroundColor: 'var(--color-surface-2)',
                              borderColor: 'var(--color-card-border)',
                            }}
                            className="rounded-[14px] border p-4 flex flex-col gap-2.5 text-[14px] sm:text-[15px]"
                          >
                            {block.rows.map((row) => (
                              <div key={row.label} className="flex flex-col sm:flex-row sm:gap-3">
                                <dt
                                  style={{ color: 'var(--color-text-secondary)' }}
                                  className="sm:min-w-[190px] font-medium shrink-0"
                                >
                                  {row.label}:
                                </dt>
                                <dd className="font-semibold break-words">{row.value}</dd>
                              </div>
                            ))}
                          </dl>
                        );
                      }

                      return (
                        <div
                          key={bIdx}
                          style={{
                            backgroundColor: 'var(--color-accent-tint)',
                            borderColor: 'rgba(31, 155, 182, 0.28)',
                            color: 'var(--color-text)',
                          }}
                          className="rounded-[12px] border px-4 py-3 text-[14px] leading-[1.55]"
                        >
                          {block.text}
                        </div>
                      );
                    })}
                  </section>
                ))}

                {closingNote && (
                  <div
                    style={{ borderColor: 'var(--color-border-subtle)' }}
                    className="border-t pt-6 flex flex-col gap-1"
                  >
                    <p className="text-[15px] font-semibold">{closingNote.message}</p>
                    {closingNote.tagline && (
                      <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
                        {closingNote.tagline}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </Card>
          </article>
        </div>
      </main>

      <Footer />
    </div>
  );
}
