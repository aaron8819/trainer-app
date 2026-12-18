'use client';

import { useSearchParams } from 'next/navigation';
import { TrainingHomeFrame } from '@/components/trainer2/TrainingHomeFrame';
import { TrainingHomeLoading } from '@/components/trainer2/TrainingHomeLoading';

export default function Loading() {
  const view = useSearchParams().get('view');
  return <TrainingHomeFrame><TrainingHomeLoading today={!view} program={view === 'program'} /></TrainingHomeFrame>;
}
