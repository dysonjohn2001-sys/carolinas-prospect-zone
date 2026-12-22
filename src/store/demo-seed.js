/* Example data for a first visit in demo mode. All of it is generic and safe to edit or delete. */
import { nowISO, todayStr } from '../core/dates.js';
import { P } from './services.js';

const DRILLS = {
  'ex-tee-tall': {
    name: 'Tee: stay tall through contact',
    category: 'hitting',
    focus: ['Head movement'],
    goal: 'Keep the head still and the chest up through contact',
    instructions:
      'Set the tee at belt height, even with the front foot. Take a normal stride and swing. Hold the finish for two seconds and check that the eyes are still on the tee.',
    kid: 'Watch the ball leave the tee. Freeze like a statue when you finish.',
    equip: ['Tee', 'Bat', 'Baseballs'],
    dose: '3 sets × 8 swings',
    sets: 3,
    reps: 8,
    cues: 'Eyes on the tee. Hold the finish.',
    mistakes: 'Head pulling off toward the field. Bending at the waist to reach the ball.',
  },
  'ex-front-toss': {
    name: 'Front toss: load on the arm swing',
    category: 'hitting',
    focus: ['Timing'],
    goal: 'Start the load early and on time',
    instructions:
      'A partner sits behind a screen 15 to 20 feet away and tosses underhand. The hitter starts the load as the tosser’s arm swings back.',
    kid: 'When the arm goes back, you go back. Slow early, fast late.',
    equip: ['Bat', 'Baseballs', 'Bucket'],
    dose: '3 sets × 10 swings',
    sets: 3,
    reps: 10,
    cues: 'Slow early, fast late.',
    mistakes: 'Loading after the ball is released. Rushing forward to meet the ball.',
    notes: 'Always toss from behind a screen.',
  },
  'ex-ready-hop': {
    name: 'Ready hop and field through',
    category: 'fielding',
    focus: [],
    goal: 'Be moving and low as the ball is hit',
    instructions:
      'Start 30 feet from a partner who rolls ground balls. Take a small hop as the ball leaves the hand, work through the ball, and field it out front with two hands.',
    kid: 'Hop, get low, and catch it out in front like an alligator closing its mouth.',
    equip: ['Glove', 'Baseballs'],
    dose: '2 sets × 10 ground balls',
    sets: 2,
    reps: 10,
    cues: 'Hop. Low. Out front.',
    mistakes: 'Standing flat-footed. Fielding the ball under the body.',
  },
  'ex-knee-throws': {
    name: 'One-knee throws',
    category: 'throwing',
    focus: [],
    goal: 'A clean arm path and a strong finish',
    instructions:
      'Kneel on the throwing-side knee, 20 to 25 feet from a partner. Turn the front shoulder to the target, throw, and finish with the throwing hand outside the front knee.',
    kid: 'Point your front shoulder, throw, and reach for your partner.',
    equip: ['Glove', 'Baseballs'],
    dose: '2 sets × 10 throws',
    sets: 2,
    reps: 10,
    cues: 'Shoulder to target. Finish across.',
    mistakes: 'Short-arming the throw. Falling off to the side.',
    notes: 'Warm up first. Stop if anything hurts.',
  },
};

export function seedData() {
  const at = nowISO();
  const stamp = { createdAt: at, updatedAt: at };
  const drills = Object.fromEntries(Object.entries(DRILLS).map(([id, d]) => [id, { notes: '', videoIds: [], ...d, example: true, ...stamp }]));
  const item = (id) => ({ id: 'i-' + id, drillId: id, name: DRILLS[id].name, sets: DRILLS[id].sets, reps: DRILLS[id].reps, done: false });

  return {
    [P('drills')]: drills,
    [P('workouts')]: {
      'ex-workout': {
        date: todayStr(),
        title: 'Example: swing and glove work',
        status: 'planned',
        duration: 30,
        cats: ['hitting', 'fielding'],
        items: ['ex-tee-tall', 'ex-front-toss', 'ex-ready-hop'].map(item),
        equip: ['Tee', 'Bat', 'Glove', 'Baseballs'],
        cues: 'Eyes on the tee. Hop, low, out front.',
        notes: 'Example workout. Edit or delete it freely.',
        videoIds: [],
        ...stamp,
      },
    },
    [P('goals')]: {
      'ex-goal': {
        title: 'Three planned sessions a week',
        type: 'sessions',
        perWeek: 3,
        def: 'Three sessions logged every week, Monday to Sunday.',
        active: true,
        obs: [],
        videoIds: [],
        ...stamp,
      },
    },
    [P('meta')]: { settings: { weeklyTarget: 3, updatedAt: at } },
  };
}
