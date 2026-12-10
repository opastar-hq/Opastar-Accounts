import React from 'react';
import { Header } from '../design/components/Header';
import { Skeleton } from '../design/components/Skeleton';

export function AccountLoadingShell() {
  return (
    <div
      style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
      className="min-h-screen flex flex-col relative"
      aria-busy="true"
      aria-label="Loading Opastar Account"
    >
      <Header variant="account" />
      <div className="mx-auto flex w-full max-w-[1080px] flex-1 gap-8 px-4 py-8 sm:px-6 sm:py-10">
        <aside className="hidden md:flex w-[240px] shrink-0 flex-col gap-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-10 w-full" />
          ))}
        </aside>
        <main className="min-w-0 flex-1 flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <Skeleton className="h-16 w-16 shrink-0" rounded="pill" />
            <div className="flex flex-col gap-2 flex-1">
              <Skeleton className="h-7 w-48 max-w-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-44 w-full" rounded="lg" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Skeleton className="h-24 w-full" rounded="lg" />
            <Skeleton className="h-24 w-full" rounded="lg" />
          </div>
        </main>
      </div>
    </div>
  );
}
