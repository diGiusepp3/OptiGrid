import type { NavRoute } from '../components/Sidebar';

export type ParsedOptiGridLocation = { route: NavRoute; detailId?: string };

const ROUTE_PATHS: Record<NavRoute, string> = {
  dashboard: '/dashboard',
  workspace: '/workspace',
  'ai-planner': '/ai-planner',
  kalender: '/planning',
  opdrachten: '/opdrachten',
  'planning-workflow': '/kanban',
  uitzonderingen: '/uitzonderingen',
  'mission-control': '/mission-control',
  techniekers: '/techniekers',
  teams: '/teams',
  toestellen: '/toestellen',
  magazijnen: '/magazijnen',
  voertuigen: '/voertuigen',
  gereedschappen: '/gereedschappen',
  'technische-kennis': '/technische-kennis',
  'knowledge-network': '/knowledge-network',
  'optigrid-live': '/optigrid-live',
  'test-lab': '/test',
  'decision-explorer': '/decision-explorer',
  'ai-runtime': '/ai-runtime',
  'model-factory': '/model-factory',
  whatsapp: '/whatsapp',
  'dispatch-map': '/dispatch-map',
  'digital-twin': '/digital-twin',
  'ai-vragen': '/ai-vragen',
  'zelflerend-systeem': '/zelflerend-systeem',
  bedrijven: '/bedrijven',
  bedrijfsregels: '/bedrijfsregels',
  importcentrum: '/importcentrum',
  integraties: '/integraties',
  'ai-instellingen': '/ai-instellingen',
  activiteitenlog: '/activiteitenlog',
  onboarding: '/onboarding',
  docs: '/docs',
};

const PATH_ROUTES = new Map<string, NavRoute>(Object.entries(ROUTE_PATHS).map(([route, path]) => [path, route as NavRoute]));
PATH_ROUTES.set('/', 'dashboard');
PATH_ROUTES.set('/kalender', 'kalender');
PATH_ROUTES.set('/planning-workflow', 'planning-workflow');

export function parseOptiGridLocation(pathname: string): ParsedOptiGridLocation {
  const path = `/${pathname.split('/').filter(Boolean).join('/')}`;
  const fixed = PATH_ROUTES.get(path);
  if (fixed) return { route: fixed };

  const jobMatch = path.match(/^\/opdrachten\/([^/]+)$/);
  if (jobMatch) {
    try {
      return { route: 'opdrachten', detailId: decodeURIComponent(jobMatch[1]) };
    } catch {
      return { route: 'opdrachten' };
    }
  }
  const documentMatch = path.match(/^\/docs\/([^/]+)$/);
  if (documentMatch) {
    try { return { route: 'docs', detailId: decodeURIComponent(documentMatch[1]) }; }
    catch { return { route: 'docs' }; }
  }
  return { route: 'dashboard' };
}

export function pathForOptiGridRoute(route: NavRoute, detailId?: string | null): string {
  const base = ROUTE_PATHS[route];
  return (route === 'opdrachten' || route === 'docs') && detailId ? `${base}/${encodeURIComponent(detailId)}` : base;
}

export function workspaceWindowPath(path: string): string {
  const [pathname, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('workspaceWindow', '1');
  return `${pathname}?${params.toString()}`;
}
