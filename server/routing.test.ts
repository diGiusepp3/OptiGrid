import assert from 'node:assert/strict';
import test from 'node:test';
import { parseOptiGridLocation, pathForOptiGridRoute, workspaceWindowPath } from '../src/lib/routing.ts';

test('canonical and legacy routes resolve to the existing pages', () => {
  assert.deepEqual(parseOptiGridLocation('/dashboard'), { route: 'dashboard' });
  assert.deepEqual(parseOptiGridLocation('/planning'), { route: 'kalender' });
  assert.deepEqual(parseOptiGridLocation('/kalender'), { route: 'kalender' });
  assert.deepEqual(parseOptiGridLocation('/kanban'), { route: 'planning-workflow' });
  assert.deepEqual(parseOptiGridLocation('/planning-workflow'), { route: 'planning-workflow' });
  assert.deepEqual(parseOptiGridLocation('/test'), { route: 'test-lab' });
  assert.deepEqual(parseOptiGridLocation('/docs/'), { route: 'docs' });
  assert.deepEqual(parseOptiGridLocation('/docs/ROADMAP.md'), { route: 'docs', detailId: 'ROADMAP.md' });
});

test('every application page has a stable canonical URL', () => {
  const routes = [
    'dashboard', 'workspace', 'ai-planner', 'kalender', 'opdrachten', 'planning-workflow',
    'uitzonderingen', 'mission-control', 'techniekers', 'teams', 'toestellen', 'magazijnen',
    'voertuigen', 'gereedschappen', 'technische-kennis', 'knowledge-network', 'optigrid-live',
    'test-lab', 'decision-explorer', 'ai-runtime', 'model-factory', 'whatsapp', 'dispatch-map', 'digital-twin',
    'ai-vragen', 'zelflerend-systeem', 'bedrijven', 'bedrijfsregels', 'importcentrum', 'integraties',
    'ai-instellingen', 'activiteitenlog', 'onboarding', 'docs',
  ] as const;
  for (const route of routes) {
    const path = pathForOptiGridRoute(route);
    assert.equal(parseOptiGridLocation(path).route, route, `${route} should round-trip through ${path}`);
  }
});

test('job detail links safely encode and restore job identifiers', () => {
  const url = pathForOptiGridRoute('opdrachten', 'job/with space');
  assert.equal(url, '/opdrachten/job%2Fwith%20space');
  assert.deepEqual(parseOptiGridLocation(url), { route: 'opdrachten', detailId: 'job/with space' });
  assert.deepEqual(parseOptiGridLocation(pathForOptiGridRoute('docs', 'ROADMAP.md')), { route: 'docs', detailId: 'ROADMAP.md' });
});

test('unknown paths fall back to dashboard and workspace windows retain route query parameters', () => {
  assert.deepEqual(parseOptiGridLocation('/not-a-page'), { route: 'dashboard' });
  assert.equal(workspaceWindowPath('/planning?view=week'), '/planning?view=week&workspaceWindow=1');
});
