/**
 * After a merge: is main now, file for file, what the pull request's checks already passed? Then they are not run a
 * second time (the owner, 31 Dec 2026). Prints true or false, and anything it cannot be sure of is false, which runs
 * everything again: another change merged in between, checks not finished, a change to the checks themselves, or
 * GitHub not answering.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CHECK = 'Schema and tests';
const ACTIONS = 15368; // GitHub Actions itself, so no other app's check of the same name counts.

export function alreadyPassed({ tree, headTree, runs, files }) {
  if (!tree || tree !== headTree) return false;
  if (!files || !files.length || files.some((f) => f.startsWith('.github/') || f.startsWith('scripts/ci/'))) return false;
  const mine = (runs || []).filter((r) => r.name === CHECK && r.app && r.app.id === ACTIONS);
  return mine.length > 0 && mine.every((r) => r.status === 'completed' && r.conclusion === 'success');
}

async function main() {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  const api = async (path) => {
    const res = await fetch(`https://api.github.com/repos/${repo}/${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  };
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  const pr = (await api(`commits/${sha}/pulls`)).find((p) => p.merge_commit_sha === sha && p.base.ref === 'main' && p.head.repo && p.head.repo.full_name === repo);
  if (!pr) return false;
  const [head, checks] = await Promise.all([api(`git/commits/${pr.head.sha}`), api(`commits/${pr.head.sha}/check-runs?per_page=100`)]);
  return alreadyPassed({ tree: git('rev-parse', 'HEAD^{tree}'), headTree: head.tree.sha, runs: checks.check_runs, files: git('diff', '--name-only', 'HEAD^', 'HEAD').split('\n').filter(Boolean) });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error('Running the checks again:', err.message); return false; }).then((yes) => console.log(yes ? 'true' : 'false'));
}
