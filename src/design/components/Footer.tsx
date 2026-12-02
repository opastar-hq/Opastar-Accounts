import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { Modal } from './Modal';
import { Button } from './Button';
import { contentEn } from '../../content/content.en';

type LegalKey = keyof typeof contentEn.footer.legalSummaries;

export function Footer() {
  const [activeLegal, setActiveLegal] = useState<LegalKey | null>(null);

  const summary = activeLegal ? contentEn.footer.legalSummaries[activeLegal] : null;

  return (
    <footer
      style={{ borderColor: 'var(--color-border-subtle)' }}
      className="w-full border-t py-8 px-4 sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <Logo size={24} showWordmark wordmarkSize={20} />
            <p
              style={{ color: 'var(--color-text-secondary)' }}
              className="text-[13px] leading-[1.4]"
            >
              {contentEn.brand.tagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {contentEn.footer.links.map((item) => {
              if (item.type === 'external') {
                return (
                  <a
                    key={item.key}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="opastar-transition text-[14px] hover:text-[var(--color-text)] hover:underline whitespace-nowrap shrink-0"
                  >
                    {item.label}
                  </a>
                );
              }

              if (item.type === 'route') {
                return (
                  <Link
                    key={item.key}
                    to={item.href}
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="opastar-transition text-[14px] hover:text-[var(--color-text)] hover:underline whitespace-nowrap shrink-0"
                  >
                    {item.label}
                  </Link>
                );
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveLegal(item.key as LegalKey)}
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="opastar-transition text-[14px] hover:text-[var(--color-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="flex flex-col-reverse items-center justify-between gap-4 border-t pt-5 sm:flex-row"
        >
          <p
            style={{ color: 'var(--color-text-secondary)' }}
            className="text-[12px] text-center sm:text-left"
          >
            {contentEn.brand.copyright}
          </p>
          <ThemeToggle showLabels />
        </div>
      </div>

      <Modal
        open={Boolean(summary)}
        onClose={() => setActiveLegal(null)}
        title={summary?.title ?? ''}
        footer={
          <Button variant="primary" size="sm" onClick={() => setActiveLegal(null)}>
            Close
          </Button>
        }
      >
        <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] leading-[1.6]">
          {summary?.body}
        </p>
      </Modal>
    </footer>
  );
}
