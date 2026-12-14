import { studioEnabled } from './studio';
import type { ReactNode } from 'react';

export function TrainingHomeFrame({ children }: { children: ReactNode }) {
  if (studioEnabled) return <main className="mx-auto w-[94%] max-w-[580px] pt-4 min-[800px]:w-[92%] min-[800px]:max-w-[1070px] min-[800px]:pt-8">{children}</main>;
  return <main className="min-h-screen bg-[#f6f5f1] text-[#171a18]">
    <div className="mx-auto max-w-[1064px] space-y-5 px-[14px] py-5 min-[350px]:px-5 sm:px-7">
      <p className="text-2xl font-bold tracking-tight md:hidden">Trainer
        <span className="ml-1 align-top text-sm font-normal">{studioEnabled ? '3' : '2'}</span>
      </p>
      {children}
    </div>
  </main>;
}
