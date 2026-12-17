export function coursePracticeUrl(id: string): string {
  const params = new URLSearchParams({ mode: 'rings', course: id })
  return `/practice?${params}`
}
