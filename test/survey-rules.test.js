/** Which survey, from what was found and never from what they call it (lib/survey-rules.js, the owner, 31 Dec 2026). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSurvey } from '../lib/survey-rules.js';

const damp = (place, more = {}) => ({ kind: 'damp', status: 'found', what: 'High readings', place, ...more });
const home = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' ? v : { value: v }]));
const pick = (h, findings, more = {}) => chooseSurvey({ home: home(h), findings, ...more });
const short = (d) => (d.survey ? `${d.state} ${d.survey.service} ${d.survey.size} ${d.survey.extras.map((x) => x.key).join(',')}`.trim() : d.state);

test('it works both ways: one wall stays localised, and damp in several places does not', () => {
  assert.equal(short(pick({ bedrooms: 5 }, [damp('kitchen')])), 'survey damp localised');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('kitchen'), damp('hall')])), 'survey damp localised');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('kitchen'), damp('hall'), damp('bay')])), 'survey damp full-house');
  assert.equal(short(pick({ bedrooms: 3, buying: true }, [damp('kitchen'), damp('hall')])), 'survey damp full-house');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('Kitchen'), damp('kitchen '), damp('hall')])), 'survey damp localised', 'the same room twice is one place');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('kitchen'), damp('hall', { status: 'clear' }), damp('bay', { status: 'clear' })])), 'survey damp localised', 'checked and dry is not damp');
});

test('the size is the bedrooms, and an old house alone is not period', () => {
  const three = [damp('a'), damp('b'), damp('c')];
  assert.equal(pick({ bedrooms: 4 }, three).survey.size, 'large-property');
  assert.equal(pick({ bedrooms: 6 }, three).survey.size, 'premium');
  assert.equal(pick({ bedrooms: 3, built: '1870' }, three).survey.size, 'full-house');
  const listed = pick({ bedrooms: 2, listed: true }, three);
  assert.equal(short(listed), 'person timber premium'.replace('timber', 'damp'));
  assert.match(listed.person[0], /listed/);
});

test('bedrooms: asked for when missing, and when a study or a disagreement would change the price', () => {
  const three = [damp('a'), damp('b'), damp('c')];
  assert.deepEqual(pick({}, three).ask, ['How many bedrooms does it have?']);
  assert.equal(short(pick({ bedrooms: { value: 4, unsure: true } }, three)), 'ask damp large-property');
  assert.equal(short(pick({ bedrooms: { value: 5, unsure: true } }, three)), 'survey damp large-property', 'four or five is the same price');
  assert.match(pick({ bedrooms: { value: 4, clash: 3 } }, three).ask[0], /4 bedrooms or 3/);
  assert.equal(pick({ bedrooms: { value: 3, clash: 2 } }, three).state, 'survey');
});

test('timber comes from the evidence, not from the word in their email', () => {
  assert.equal(pick({ timber_asked: { value: true, source: 'email' } }, [damp('kitchen')]).survey.service, 'damp');
  assert.equal(pick({ timber_asked: { value: true, source: 'report' } }, [damp('kitchen')]).survey.service, 'timber');
  assert.equal(pick({}, [damp('kitchen'), { kind: 'air', status: 'found', what: 'Blocked vents' }]).survey.service, 'timber');
  assert.equal(pick({}, [damp('kitchen'), { kind: 'timber', status: 'clear', what: 'Joists sound', place: 'kitchen' }]).survey.service, 'damp');
});

test('each extra has its own reason, and a small opening is never offered by itself', () => {
  const hidden = { kind: 'timber', status: 'not_ruled_out', what: 'Hidden rot not ruled out', place: 'kitchen', hidden: true, page: 42 };
  const d = pick({ wooden_floor: true, cavity_walls: true }, [damp('kitchen', { low: true }), hidden, { kind: 'roof', status: 'found', what: 'Slipped tiles' }]);
  assert.deepEqual(d.survey.extras.map((x) => x.key), ['camera', 'cavity', 'drone']);
  assert.match(d.survey.extras[0].why, /page 42/);
  assert.deepEqual(pick({ wooden_floor: false }, [damp('kitchen', { low: true }), hidden]).survey.extras, []);
});

test('nothing is guessed: unread files wait, too little is asked for, and some things are a person\'s', () => {
  assert.equal(pick({ bedrooms: 3 }, [damp('a')], { waiting: ['report.pdf is not read yet'] }).state, 'wait');
  assert.match(pick({}, []).ask[0], /Which rooms/);
  assert.match(pick({}, [damp('kitchen')], { cannot: [{ name: 'old.pdf', why: 'it has a password' }] }).ask[0], /old\.pdf would not open/);
  assert.match(pick({ kind: 'block' }, [damp('kitchen')]).person[0], /block/);
  assert.match(pick({}, [damp('kitchen')], { elsewhere: [{ name: 'r.pdf', postcode: 'SE1 1AA' }] }).person[0], /SE1 1AA/);
  const u = pick({}, [{ kind: 'urgent', status: 'said', what: 'Part of the ceiling came down' }]);
  assert.equal(u.state, 'person'); assert.match(u.person[0], /Call them now/);
});

test('the SE5 buyer: "damp and timber specialist" is a large property survey with the underfloor camera', () => {
  const d = pick({ bedrooms: { value: 4, page: 14 }, buying: true, wooden_floor: true, built: '1870' }, [damp('utility room', { page: 40 }), damp('WC', { page: 40 }), damp('left party wall', { page: 40 }), damp('solid floor', { page: 42 }),
    { kind: 'air', status: 'found', what: 'Front vents part blocked', page: 42 }, { kind: 'timber', status: 'not_ruled_out', what: 'Hidden rot', place: 'lower ground floor', hidden: true, page: 42 }]);
  assert.equal(short(d), 'survey timber large-property camera');
});

test('a whole flat, a floor or "throughout" is never one place (the W5 flat priced at £215, 1 Jan 2027)', () => {
  for (const place of ['Flat 1 ground-level walls and floors', 'Ground floor', 'Ground-floor room not identified', 'Affected rooms not yet known', 'Basement', 'Internal walls', 'Bedrooms', 'Lower ground floor', 'The property', 'Downstairs']) {
    const d = pick({}, [damp(place)]);
    assert.equal(short(d), 'ask', place); assert.match(d.ask[0], /Which rooms is it in\?/, place);
  }
  assert.equal(short(pick({ bedrooms: 2 }, [damp('Ground floor')])), 'ask', 'knowing the bedrooms does not say which rooms');
  for (const place of ['Kitchen', 'Ground floor WC', 'Ground-floor rear bedroom', 'Flat 1 kitchen', 'Ground floor rear wall', 'Chimney breast', 'Throughout the kitchen', 'Wall between the kitchen and the hall', 'Front bay', 'Basement store room'])
    assert.equal(short(pick({}, [damp(place)])), 'survey damp localised', place);
});

test('found right through the home is the whole home: bedrooms are asked, then it is priced by them', () => {
  const all = { what: 'Widespread damp coming up through the floor', source: 'report', page: 35 };
  for (const f of [damp('Ground floor', all), damp('Throughout the ground floor', { source: 'report' }), damp('Whole flat')]) {
    assert.deepEqual(pick({}, [f]).ask, ['How many bedrooms does it have?']);
    assert.equal(pick({ bedrooms: 2 }, [f]).survey.size, 'full-house');
  }
  assert.equal(short(pick({ bedrooms: 2 }, [damp('Everywhere', { status: 'said', source: 'email' })])), 'ask', 'a customer saying everywhere is asked which rooms');
  assert.equal(short(pick({}, [damp('Kitchen', { what: 'Damp, not widespread' })])), 'survey damp localised');
  assert.equal(short(pick({}, [damp('Kitchen', { what: 'Extensive damp to the rear wall' })])), 'survey damp localised', 'extensive in one room is one room');
});

test('one room saved under several names is one place (the TW7 bedroom counted as four, 1 Jan 2027)', () => {
  const four = ['Main bedroom external wall', 'Main bedroom wall finish', 'Main bedroom below window', 'Main bedroom cupboard wall'].map((p) => damp(p));
  assert.equal(short(pick({}, four)), 'survey damp localised'); assert.equal(pick({}, four).basis.places.length, 1);
  assert.equal(short(pick({}, [...four, damp('Bedroom and bathroom')])), 'survey damp localised', 'the bedroom again, and the bathroom');
  assert.equal(short(pick({}, [damp('Kitchen party wall'), damp('Ground-floor kitchen'), damp('Kitchen sink and worktop')])), 'survey damp localised');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('Main bedroom'), damp('Second bedroom'), damp('Rear bedroom')])), 'survey damp full-house', 'three bedrooms are three');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('Kitchen, reception, both bedrooms and hallway')])), 'survey damp full-house');
  assert.equal(pick({ bedrooms: 3 }, [damp('Utility/WC'), damp('Left party wall')]).basis.places.length, 3);
});

test('several rooms saved as one place are counted as several', () => {
  assert.equal(short(pick({ bedrooms: 3 }, [damp('Kitchen, hall and lounge')])), 'survey damp full-house');
  assert.equal(short(pick({ bedrooms: 3, buying: true }, [damp('Kitchen and hall')])), 'survey damp full-house');
  assert.equal(short(pick({ bedrooms: 3 }, [damp('Kitchen and hall'), damp('Kitchen')])), 'survey damp localised');
});

test('a humid room or a broken fan is not a reason to check timbers; blocked floor vents are', () => {
  const air = (what, place) => ({ kind: 'air', status: 'found', what, place });
  for (const a of [air('Humidity 78 to 84 percent each morning with a dehumidifier', 'Main bedroom'), air('The extractor fan is not working', 'Bathroom'), air('Trickle vents closed', 'Window openings')]) assert.equal(pick({}, [damp('Main bedroom'), a]).survey.service, 'damp', a.what);
  for (const a of [air('Vents part blocked', 'Front wall'), air('Air bricks covered by paint', null), air('Poor airflow', 'Suspended floor void')]) assert.equal(pick({}, [damp('Kitchen'), a]).survey.service, 'timber', a.what);
});
