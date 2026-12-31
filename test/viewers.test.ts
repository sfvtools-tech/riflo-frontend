import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyClipResume, buildPdf, clipErrorRecovery, firstLine, parseBlocks, parseNewsletter, slideFileName, textFileName, wordCount } from '../src/features/projects/viewers/export.ts';

test('buildPdf writes a parseable xref that points at every object', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0x00, 0x01, 0xff, 0xd9]);
  const bytes = buildPdf([{ jpeg, width: 1080, height: 1080 }, { jpeg, width: 1080, height: 1350 }]);
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.endsWith('%%EOF\n'));
  assert.match(text, /\/Count 2/);
  const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
  assert.ok(text.slice(xref).startsWith('xref\n0 9\n'));
  const offsets = text.slice(xref).split('\n').slice(3, 11).map(line => Number(line.slice(0, 10)));
  offsets.forEach((offset, index) => assert.ok(text.slice(offset).startsWith(`${index + 1} 0 obj`), `object ${index + 1}`));
  assert.match(text, /\/MediaBox \[0 0 1080 1350\]/);
});

test('parseNewsletter lifts subject and preview, and leaves plain drafts intact', () => {
  const parsed = parseNewsletter('Subject: Why we stopped\nPreview: One walkthrough\n\nHey everyone,\nBody');
  assert.deepEqual(parsed, { subject: 'Why we stopped', preview: 'One walkthrough', body: 'Hey everyone,\nBody' });
  assert.deepEqual(parseNewsletter('Hey everyone,\nBody'), { subject: null, preview: null, body: 'Hey everyone,\nBody' });
  assert.equal(parseNewsletter('**Subject line:** Hello').subject, 'Hello');
});

test('parseBlocks groups headings, lists, quotes and paragraphs', () => {
  assert.deepEqual(parseBlocks('# Title\nIntro line\ncontinues\n\n## Part\n- a\n- b\n1. c\n> quote'), [
    { kind: 'h1', text: 'Title' },
    { kind: 'p', text: 'Intro line continues' },
    { kind: 'h2', text: 'Part' },
    { kind: 'ul', items: ['a', 'b'] },
    { kind: 'ol', items: ['c'] },
    { kind: 'quote', text: 'quote' },
  ]);
  assert.deepEqual(parseBlocks('Hit reply.\n\n- Jatin').at(-1), { kind: 'p', text: '- Jatin' });
  assert.equal(firstLine('\n## **Hook** here\nmore'), 'Hook here');
  assert.equal(wordCount('  one two\nthree '), 3);
});

test('clip error recovery refreshes once per load and resumes at the saved time', () => {
  const state = { retried: false, resume: null };
  // First error where the browser reset currentTime to 0 keeps savedTime.
  assert.equal(clipErrorRecovery(state, { currentTime: 0, paused: false, ended: false }, 12.5), true);
  assert.deepEqual(state.resume, { time: 12.5, play: true });
  const reloaded = { duration: 30, currentTime: 0 };
  assert.deepEqual(applyClipResume(state, reloaded), { time: 12.5, play: true });
  assert.equal(reloaded.currentTime, 12.5);
  assert.equal(state.resume, null);
  // A second error on the same load does not loop another refresh.
  assert.equal(clipErrorRecovery(state, { currentTime: 18, paused: false, ended: false }, 18), false);
  assert.equal(state.resume, null);
  // Manual reset allows recovery again and clamps to duration.
  state.retried = false;
  assert.equal(clipErrorRecovery(state, { currentTime: 45, paused: true, ended: false }, 12.5), true);
  const clamped = { duration: 30, currentTime: 0 };
  assert.deepEqual(applyClipResume(state, clamped), { time: 30, play: false });
  assert.equal(clamped.currentTime, 30);
});

test('downloads use human file names', () => {
  assert.equal(textFileName('blogs'), 'article.txt');
  assert.equal(textFileName('linkedin_posts'), 'linkedin-post.txt');
  assert.equal(slideFileName(0, 'png'), 'carousel-slide-01.png');
  assert.equal(slideFileName(11, 'pdf'), 'carousel-slide-12.pdf');
});
