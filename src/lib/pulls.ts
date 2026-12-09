/** Shared by the app (previews.ts) and the Worker (worker/index.ts): no browser-only code here. */
export const REPO = 'wolkesson/uav-checklist'

/** One open pull request, as the Worker's /api/previews sends it. */
export interface PullSummary { number: number; title: string; branch: string; prUrl: string }
