export function formatDuration(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${ms / 1000} s`;
}

export function formatCount(value: number) {
  return value.toLocaleString("en-US");
}

export function formatPercent(fraction: number) {
  return `${(fraction * 100).toFixed(1)}%`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} kB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
