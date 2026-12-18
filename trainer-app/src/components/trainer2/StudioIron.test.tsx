import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { StudioIron } from './StudioIron';

it.each(['Lower A', 'Lower B', 'Lower A · Week 3', 'lower body', 'Leg day'])('shows a kettlebell for %s', workoutName => {
  expect(renderToStaticMarkup(<StudioIron workoutName={workoutName} />)).toContain('bellBody');
});

it.each(['Upper A', 'Upper B', 'Lower Back', 'Full Body', undefined])('keeps the dumbbell for %s', workoutName => {
  expect(renderToStaticMarkup(<StudioIron workoutName={workoutName} />)).toContain('url(#chrome)');
});
