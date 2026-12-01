import pkg from "@/package.json";

const REPO = "https://github.com/weeeha/jobsmith";
const RELEASE_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$/;

type Source = Record<string, string | undefined>;

/**
 * Where the running code can be read (AGPL-3.0 section 13). An operator who
 * changes the code points SOURCE_URL at their own source. Otherwise the link
 * names the exact thing that runs: the Vercel commit, the release tag of a
 * release image, the image's commit, or the repository itself.
 */
export function sourceUrl(source: Source): string {
  if (source.SOURCE_URL) return source.SOURCE_URL;
  if (source.VERCEL && source.VERCEL_GIT_COMMIT_SHA) return `${REPO}/tree/${source.VERCEL_GIT_COMMIT_SHA}`;
  const version = source.JOBSMITH_VERSION;
  if (version && RELEASE_VERSION.test(version) && version !== "0.0.0-dev") return `${REPO}/tree/v${version}`;
  if (source.JOBSMITH_COMMIT) return `${REPO}/tree/${source.JOBSMITH_COMMIT}`;
  return REPO;
}

export function appVersion(source: Source): string {
  return source.JOBSMITH_VERSION || pkg.version;
}
