export function formatDuration(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${ms / 1000} s`;
}
