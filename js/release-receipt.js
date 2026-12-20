const release = Object.freeze({
  version: '1.8.0',
  releasedAt: '2026.12.20',
  // Publication stamps the validated commit after copying its tracked source.
  sourceCommit: null,
  sourceBaseline: '811c1d37be26c1ed94f380c152b151a9c2c2422b',
});

// Release builds show only the version line; the source commit stays available on hover.
const version = document.querySelector('[data-release-version]');
if (version) {
  const source = release.sourceCommit || release.sourceBaseline;
  const label = release.sourceCommit ? '소스 커밋' : '원본 기준 소스';
  version.title = `5E ${release.version} · ${label} ${source.slice(0, 8)}`;
  if (release.sourceCommit) version.dataset.sourceCommit = release.sourceCommit;
  else version.dataset.sourceBaseline = release.sourceBaseline;
}
